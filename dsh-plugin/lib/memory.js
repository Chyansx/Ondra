/**
 * dsh-ondra 最小本地记忆。
 *
 * 只使用 Node 标准库；不依赖向量库、不读 ~/.ondra 演示数据。
 * 存储为本地 JSON 数组，字段遵循 shared/persona/ondra-persona.json 的
 * memoryContract：id / category / text / salience / status / created_at。
 */
import {
    existsSync,
    mkdirSync,
    readFileSync,
    renameSync,
    writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';

export const DEFAULT_MAX_FACTS = 8;
export const MAX_STORED_FACTS = 512;
export const MAX_TEXT_LENGTH = 500;
export const DEFAULT_ACTIVE_STATUS = 'active';
export const DEFAULT_CATEGORY = 'fact';

/** 展开 `~` / `~/...`，相对路径按当前工作目录解析。 */
export function expandPath(input) {
    if (typeof input !== 'string') return '';
    const raw = input.trim();
    if (raw === '') return '';
    if (raw === '~') return homedir();
    if (raw.startsWith('~/') || raw.startsWith('~\\')) {
        return join(homedir(), raw.slice(2));
    }
    return isAbsolute(raw) ? raw : resolve(raw);
}

/**
 * 记忆文件路径解析优先级：
 * config.memoryPath（非空）→ env.ONDRA_MEMORY_PATH（非空）→ ~/.dsh/ondra-memory.json。
 */
export function resolveMemoryPath(config = {}, env = process.env) {
    const fromConfig = typeof config?.memoryPath === 'string' ? config.memoryPath.trim() : '';
    const fromEnv = typeof env?.ONDRA_MEMORY_PATH === 'string' ? env.ONDRA_MEMORY_PATH.trim() : '';
    const chosen = fromConfig || fromEnv || join(homedir(), '.dsh', 'ondra-memory.json');
    return expandPath(chosen);
}

/** 把任意输入收敛为 1..64 的整数。 */
export function clampMaxFacts(value, fallback = DEFAULT_MAX_FACTS) {
    const base = Number.isFinite(Number(fallback)) ? Math.trunc(Number(fallback)) : DEFAULT_MAX_FACTS;
    const n = Number.isFinite(Number(value)) ? Math.trunc(Number(value)) : base;
    return Math.min(64, Math.max(1, n));
}

/** 中英文关键词切分：拉丁词 + 中文二元组（单字保留）。 */
export function tokenize(text) {
    const source = String(text ?? '').toLowerCase();
    const tokens = new Set();
    for (const word of source.match(/[a-z0-9_]+/g) ?? []) {
        if (word.length >= 2) tokens.add(word);
    }
    for (const run of source.match(/[\u3400-\u9fff]+/g) ?? []) {
        if (run.length === 1) {
            tokens.add(run);
        } else {
            for (let i = 0; i < run.length - 1; i++) tokens.add(run.slice(i, i + 2));
        }
    }
    return [...tokens];
}

function normalizeSalience(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0.6;
    return Math.min(1, Math.max(0, n));
}

function normalizeTimestamp(value) {
    if (typeof value === 'string' && Number.isFinite(Date.parse(value))) return value;
    return new Date().toISOString();
}

function scoreFact(fact, queryTokens, nowMs, queryIsEmpty) {
    const salience = normalizeSalience(fact.salience);
    const created = Date.parse(fact.created_at);
    const ageDays = Number.isFinite(created) ? Math.max(0, (nowMs - created) / 86_400_000) : 0;
    const recency = Math.exp(-ageDays / 30);
    let overlap = 0;
    if (!queryIsEmpty && queryTokens.length > 0) {
        const factTokens = new Set(tokenize(`${fact.category} ${fact.text}`));
        let hits = 0;
        for (const token of queryTokens) {
            if (factTokens.has(token)) hits += 1;
        }
        overlap = hits / queryTokens.length;
    }
    return overlap * 0.6 + salience * 0.25 + recency * 0.15;
}

export class MemoryStore {
    /**
     * @param {{ path: string, maxFacts?: number, activeStatus?: string, logger?: object }} options
     */
    constructor(options = {}) {
        this.path = expandPath(options.path);
        if (!this.path) throw new Error('MemoryStore 需要 path');
        this.maxFacts = clampMaxFacts(options.maxFacts, DEFAULT_MAX_FACTS);
        this.activeStatus = typeof options.activeStatus === 'string' && options.activeStatus
            ? options.activeStatus
            : DEFAULT_ACTIVE_STATUS;
        this.logger = options.logger ?? console;
        this.facts = this._load();
    }

    _warn(message) {
        if (typeof this.logger?.warn === 'function') this.logger.warn(message);
    }

    _load() {
        try {
            if (!existsSync(this.path)) return [];
            const parsed = JSON.parse(readFileSync(this.path, 'utf8'));
            const list = Array.isArray(parsed)
                ? parsed
                : (Array.isArray(parsed?.facts) ? parsed.facts : []);
            return list
                .filter((fact) => fact && typeof fact === 'object' && typeof fact.text === 'string' && fact.text.trim() !== '')
                .map((fact) => this._normalize(fact));
        } catch (err) {
            this._warn(`[dsh-ondra] 记忆文件读取失败，按空记忆启动：${this.path}（${err?.message ?? err}）`);
            return [];
        }
    }

    _normalize(fact) {
        const text = String(fact.text).trim().slice(0, MAX_TEXT_LENGTH);
        return {
            id: typeof fact.id === 'string' && fact.id ? fact.id : `mem-${randomUUID().slice(0, 8)}`,
            category: typeof fact.category === 'string' && fact.category ? fact.category : DEFAULT_CATEGORY,
            text,
            salience: normalizeSalience(fact.salience),
            status: typeof fact.status === 'string' && fact.status ? fact.status : this.activeStatus,
            created_at: normalizeTimestamp(fact.created_at),
        };
    }

    _persist() {
        try {
            mkdirSync(dirname(this.path), { recursive: true });
            const tmp = `${this.path}.${process.pid}.${Date.now()}.tmp`;
            writeFileSync(tmp, `${JSON.stringify(this.facts, null, 2)}\n`, 'utf8');
            renameSync(tmp, this.path);
            return true;
        } catch (err) {
            this._warn(`[dsh-ondra] 记忆文件写入失败：${this.path}（${err?.message ?? err}）`);
            return false;
        }
    }

    /** 记住一条事实；同文本且 active 时幂等返回已有条目。 */
    remember(text, options = {}) {
        const trimmed = String(text ?? '').trim().slice(0, MAX_TEXT_LENGTH);
        if (!trimmed) return null;
        const existing = this.facts.find((fact) => fact.status === this.activeStatus && fact.text === trimmed);
        if (existing) return { ...existing };

        const fact = {
            id: `mem-${randomUUID().slice(0, 8)}`,
            category: typeof options.category === 'string' && options.category.trim()
                ? options.category.trim().slice(0, 40)
                : DEFAULT_CATEGORY,
            text: trimmed,
            salience: normalizeSalience(options.salience ?? 0.6),
            status: typeof options.status === 'string' && options.status ? options.status : this.activeStatus,
            created_at: new Date().toISOString(),
        };
        this.facts.push(fact);

        if (this.facts.length > MAX_STORED_FACTS) {
            const now = Date.now();
            const empty = tokenize('');
            const ranked = this.facts
                .map((item, index) => ({
                    item,
                    index,
                    score: item.status === this.activeStatus ? scoreFact(item, empty, now, true) : -1,
                }))
                .sort((a, b) => b.score - a.score || b.index - a.index);
            const keep = new Set(ranked.slice(0, MAX_STORED_FACTS).map((entry) => entry.index));
            this.facts = this.facts.filter((_, index) => keep.has(index));
        }

        this._persist();
        return { ...fact };
    }

    /** 按关键词重叠 + 显著度 + 最近活跃排序，返回最多 limit 条 active 记忆。 */
    recall(query = '', options = {}) {
        const limit = clampMaxFacts(options.limit ?? this.maxFacts, this.maxFacts);
        const tokens = tokenize(query);
        const queryIsEmpty = tokens.length === 0;
        const now = Date.now();
        return this.facts
            .filter((fact) => fact.status === this.activeStatus)
            .map((fact) => ({ fact, score: scoreFact(fact, tokens, now, queryIsEmpty) }))
            .sort((a, b) => b.score - a.score || Date.parse(b.fact.created_at) - Date.parse(a.fact.created_at))
            .slice(0, limit)
            .map((entry) => ({ ...entry.fact }));
    }

    /** 按 id 或完整文本遗忘：状态改为 archived 而非硬删，便于排查。 */
    forget(idOrText) {
        const key = String(idOrText ?? '').trim();
        if (!key) return false;
        const fact = this.facts.find((item) => item.id === key || item.text === key);
        if (!fact) return false;
        fact.status = 'archived';
        this._persist();
        return true;
    }

    activeCount() {
        return this.facts.filter((fact) => fact.status === this.activeStatus).length;
    }

    list() {
        return this.facts.map((fact) => ({ ...fact }));
    }
}
