/**
 * dsh-ondra — 空谷（Ondra）核心 DeepSeek Harness 插件。
 *
 * 目标宿主：DeepSeek Harness 0.2.2-rc.5（官方 cordis >=4.1.0）。
 * 只做核心对话：
 *   1. 读取 shared/persona/ondra-persona.json，用 ctx.systemPrompt.section 注入人格；
 *   2. 最小本地 JSON 记忆，用 ctx.systemPrompt.context 注入最多 maxFacts 条 active 记忆；
 *   3. 提供可编程服务 ondra-dsh-core（recall / remember / forget / persona / status）。
 * 不依赖任何 @ondra 私有包或私有 cordis patch；运行期只用 Node 标准库。
 * 宿主未提供 systemPrompt 服务时 fail-closed：logger.warn + disabled 状态，不抛致命错。
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    DEFAULT_ACTIVE_STATUS,
    DEFAULT_MAX_FACTS,
    MemoryStore,
    clampMaxFacts,
    expandPath,
    resolveMemoryPath,
} from './memory.js';

export const name = 'dsh-ondra';
/** Cordis 会等宿主 systemPrompt 服务就绪后再执行 apply；不会因缺服务抛致命错。 */
export const inject = ['systemPrompt'];
export const SERVICE_KEY = 'ondra-dsh-core';
export const PERSONA_SECTION_NAME = 'dsh-ondra-persona';
export const MEMORY_CONTEXT_NAME = 'dsh-ondra-memory';
export const PERSONA_SECTION_ORDER = 50;
export const MEMORY_CONTEXT_ORDER = 60;
export const TARGET_DSH_RELEASE = '0.2.2-rc.5';
export const DEFAULT_LOCALE = 'zh';

const BUNDLED_PERSONA_FILE = fileURLToPath(new URL('../shared/persona.json', import.meta.url));
const NESTED_BUNDLED_PERSONA_FILE = fileURLToPath(new URL('../shared/persona/ondra-persona.json', import.meta.url));
const REPO_PERSONA_FILE = fileURLToPath(new URL('../../shared/persona/ondra-persona.json', import.meta.url));
const LOCALE_FILES = {
    zh: fileURLToPath(new URL('../locale/zh.json', import.meta.url)),
    en: fileURLToPath(new URL('../locale/en.json', import.meta.url)),
};

function trimmedString(value) {
    return typeof value === 'string' ? value.trim() : '';
}

/** 人格候选路径：config → env → 仓根共享源 → 包内同源副本。 */
export function resolvePersonaCandidates(config = {}, env = process.env) {
    const candidates = [];
    const fromConfig = trimmedString(config?.personaPath);
    if (fromConfig) candidates.push(expandPath(fromConfig));
    const fromEnv = trimmedString(env?.ONDRA_PERSONA_PATH);
    if (fromEnv) candidates.push(expandPath(fromEnv));
    candidates.push(REPO_PERSONA_FILE, BUNDLED_PERSONA_FILE, NESTED_BUNDLED_PERSONA_FILE);
    return [...new Set(candidates)];
}

function validatePersona(parsed) {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (typeof parsed.prompt !== 'string' || parsed.prompt.trim() === '') return null;
    if (typeof parsed.name !== 'string' || parsed.name.trim() === '') return null;
    return parsed;
}

export function readPersona(config = {}, env = process.env, logger = console) {
    for (const path of resolvePersonaCandidates(config, env)) {
        if (!existsSync(path)) continue;
        try {
            const persona = validatePersona(JSON.parse(readFileSync(path, 'utf8')));
            if (persona) return { persona, path };
            logger.warn?.(`[dsh-ondra] 人格文件缺少 prompt/name，跳过：${path}`);
        } catch (err) {
            logger.warn?.(`[dsh-ondra] 人格文件不可读，跳过：${path}（${err?.message ?? err}）`);
        }
    }
    return { persona: null, path: null };
}

function resolveLocaleKey(config = {}, env = process.env) {
    const raw = (trimmedString(config?.locale) || trimmedString(env?.ONDRA_LOCALE) || DEFAULT_LOCALE).toLowerCase();
    return raw.startsWith('en') ? 'en' : 'zh';
}

function readLocale(key) {
    try {
        const dict = JSON.parse(readFileSync(LOCALE_FILES[key] ?? LOCALE_FILES.zh, 'utf8'));
        return dict && typeof dict === 'object' ? dict : {};
    } catch {
        return {};
    }
}

function stringFromContent(content) {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
        return content
            .map((part) => {
                if (typeof part === 'string') return part;
                if (part && typeof part === 'object' && typeof part.text === 'string') return part.text;
                return '';
            })
            .join('\n');
    }
    return '';
}

/** 从 systemPrompt.context 回调入参里尽最大努力抽取用户文本（兼容字符串 / 消息数组 / scope）。 */
export function extractUserText(input) {
    if (typeof input === 'string') return input;
    if (!input || typeof input !== 'object') return '';
    for (const key of ['text', 'query', 'input', 'content', 'prompt', 'message']) {
        const value = input[key];
        if (typeof value === 'string' && value.trim()) return value;
        const fromContent = stringFromContent(value);
        if (fromContent.trim()) return fromContent;
    }
    for (const key of ['messages', 'history', 'turns']) {
        const list = input[key];
        if (Array.isArray(list)) {
            for (let i = list.length - 1; i >= 0; i--) {
                const message = list[i];
                if (!message || typeof message !== 'object') continue;
                const role = String(message.role ?? message.type ?? '').toLowerCase();
                if (role && !['user', 'human'].includes(role)) continue;
                const text = stringFromContent(message.content) || extractUserText(message);
                if (text.trim()) return text;
            }
        }
    }
    if (input.scope && typeof input.scope === 'object') return extractUserText(input.scope);
    return '';
}

const REMEMBER_PATTERNS = [
    /^(?:请|帮我)?记住[：:]\s*(.+)$/s,
    /^(?:请|帮我)?记住[，,\s]\s*(.+)$/s,
    /^remember(?:\s+that)?\s*[:：]\s*(.+)$/is,
];

/** 识别显式记忆指令，返回要保存的文本；普通对话返回空串。 */
export function extractRememberText(text) {
    const source = String(text ?? '').trim();
    if (!source) return '';
    for (const pattern of REMEMBER_PATTERNS) {
        const match = source.match(pattern);
        if (match && match[1] && match[1].trim()) return match[1].trim();
    }
    return '';
}

function toDisposer(result) {
    if (typeof result === 'function') return result;
    if (result && typeof result.dispose === 'function') return () => result.dispose();
    if (result && typeof result.then === 'function') {
        return () => {
            void result
                .then((resolved) => toDisposer(resolved)())
                .catch(() => {});
        };
    }
    return () => {};
}

function defaultLocaleMemory(localeKey) {
    return localeKey === 'en'
        ? {
            header: 'Relevant long-term memories (up to 8; use only when relevant, do not recite them one by one):',
            saved: 'Saved.',
            forgotten: 'Forgotten.',
            notFound: 'No matching memory found.',
        }
        : {
            header: '以下是与你长期相关的记忆（仅在相关时自然引用，不要逐条复述，也不要编造未列出的事实）：',
            saved: '已记下。',
            forgotten: '已忘记。',
            notFound: '没有找到对应记忆。',
        };
}

/**
 * Cordis 插件入口。
 * @param {object} ctx Cordis 上下文（需要 ctx.systemPrompt 才能启用人格/记忆注入）
 * @param {object} config { personaPath?, memoryPath?, maxFacts?, locale?, category? }
 * @returns {object} ondra-dsh-core 服务对象（同时通过 ctx.provide 暴露）
 */
export function apply(ctx, config = {}) {
    const logger = ctx?.logger ?? console;
    const env = process.env;
    const cfg = config && typeof config === 'object' ? config : {};
    const localeKey = resolveLocaleKey(cfg, env);
    const dict = readLocale(localeKey);
    const memoryLabels = { ...defaultLocaleMemory(localeKey), ...(dict.memory ?? {}) };

    const { persona, path: personaPath } = readPersona(cfg, env, logger);
    const memoryPath = resolveMemoryPath(cfg, env);
    const maxFacts = clampMaxFacts(cfg.maxFacts, persona?.memoryContract?.maxFacts ?? DEFAULT_MAX_FACTS);
    const activeStatus = trimmedString(persona?.memoryContract?.activeStatus) || DEFAULT_ACTIVE_STATUS;
    const store = new MemoryStore({ path: memoryPath, maxFacts, activeStatus, logger });

    const systemPrompt = typeof ctx?.get === 'function' ? ctx.get('systemPrompt') : ctx?.systemPrompt;
    const hasSystemPrompt = Boolean(
        systemPrompt
        && typeof systemPrompt.section === 'function'
        && typeof systemPrompt.context === 'function',
    );
    const state = {
        disabled: !hasSystemPrompt,
        reason: hasSystemPrompt
            ? (persona ? '' : 'persona-unavailable')
            : 'system-prompt-unavailable',
        personaAvailable: Boolean(persona),
        locale: localeKey,
    };

    const formatMemory = (facts) => {
        if (!Array.isArray(facts) || facts.length === 0) return '';
        const header = typeof memoryLabels.header === 'string' && memoryLabels.header.trim()
            ? memoryLabels.header
            : defaultLocaleMemory(localeKey).header;
        return [
            header,
            ...facts.map((fact) => `- [${fact.category}] ${fact.text}`),
        ].join('\n');
    };

    const buildContextText = (input) => {
        if (!hasSystemPrompt && !persona) return '';
        const userText = extractUserText(input);
        const rememberText = extractRememberText(userText);
        if (rememberText) {
            try {
                store.remember(rememberText, { category: trimmedString(cfg.category) || 'user-note' });
            } catch (err) {
                logger.warn?.(`[dsh-ondra] 记忆保存失败：${err?.message ?? err}`);
            }
        }
        try {
            return formatMemory(store.recall(userText, { limit: maxFacts }));
        } catch (err) {
            logger.warn?.(`[dsh-ondra] 记忆检索失败：${err?.message ?? err}`);
            return '';
        }
    };

    const api = {
        name,
        locale: localeKey,
        persona: persona
            ? {
                name: persona.name,
                slogan: typeof persona.slogan === 'string' ? persona.slogan : '',
                prompt: persona.prompt,
                memoryContract: persona.memoryContract ?? null,
                path: personaPath,
            }
            : null,
        status: () => ({
            ...state,
            memoryPath,
            maxFacts,
            activeFacts: store.activeCount(),
            personaName: persona?.name ?? null,
            personaPath,
        }),
        recall: (query = '', options = {}) => store.recall(query, { limit: options.limit ?? maxFacts }),
        remember: (text, options = {}) => store.remember(text, { category: trimmedString(cfg.category) || undefined, ...options }),
        forget: (idOrText) => store.forget(idOrText),
        list: () => store.list(),
        contextFor: (input) => buildContextText(input),
        labels: { ...memoryLabels, help: dict.command?.help ?? '/ondra recall <keyword> | /ondra remember <text> | /ondra status' },
    };

    if (!hasSystemPrompt) {
        logger.warn?.(
            `[dsh-ondra] 宿主未提供 systemPrompt 服务（需要 ${TARGET_DSH_RELEASE} 契约），`
            + '插件已 fail-closed：不注入人格与记忆，不抛致命错。',
        );
    } else if (!persona) {
        logger.warn?.('[dsh-ondra] 未找到可用人格源（shared/persona/ondra-persona.json 与包内 shared/persona.json 均不可读），人格注入关闭。');
    } else {
        logger.info?.(`[dsh-ondra] loaded ${TARGET_DSH_RELEASE}: persona=${persona.name} locale=${localeKey} maxFacts=${maxFacts}`);
    }

    // 注册 systemPrompt 资源：全部包在 ctx.effect 里，插件卸载时自动撤回。
    if (hasSystemPrompt) {
        const registerSystemPrompt = () => {
            let disposePersona = () => {};
            let disposeMemory = () => {};
            try {
                if (persona) {
                    disposePersona = toDisposer(systemPrompt.section({
                        name: PERSONA_SECTION_NAME,
                        order: PERSONA_SECTION_ORDER,
                        text: persona.prompt,
                        // 人格文本含 {{...}} 占位符：关闭插值，避免宿主 renderPrompt 对未注册变量抛错。
                        interpolate: false,
                    }));
                }
                disposeMemory = toDisposer(systemPrompt.context({
                    name: MEMORY_CONTEXT_NAME,
                    order: MEMORY_CONTEXT_ORDER,
                    text: (input) => buildContextText(input),
                    interpolate: false,
                }));
            } catch (err) {
                logger.warn?.(`[dsh-ondra] systemPrompt 注册失败，本次按未注入运行：${err?.message ?? err}`);
            }
            return () => {
                try { disposeMemory(); } catch (err) { logger.warn?.(`[dsh-ondra] 卸载记忆段失败：${err?.message ?? err}`); }
                try { disposePersona(); } catch (err) { logger.warn?.(`[dsh-ondra] 卸载人格段失败：${err?.message ?? err}`); }
            };
        };

        if (typeof ctx.effect === 'function') {
            ctx.effect(registerSystemPrompt, 'dsh-ondra: 注册人格与记忆 systemPrompt 段');
        } else {
            registerSystemPrompt();
        }
    }

    // 暴露可编程 API：ctx.provide('ondra-dsh-core', ...)，同样带 effect 清理。
    if (typeof ctx?.provide === 'function') {
        if (typeof ctx.effect === 'function') {
            ctx.effect(() => ctx.provide(SERVICE_KEY, api), 'dsh-ondra: 提供 ondra-dsh-core 服务');
        } else {
            try {
                ctx.provide(SERVICE_KEY, api);
            } catch (err) {
                logger.warn?.(`[dsh-ondra] 注册 ondra-dsh-core 服务失败：${err?.message ?? err}`);
            }
        }
    }

    return api;
}
