#!/usr/bin/env node
/**
 * dsh 插件门禁（手册第十章：空谷核心 dsh 插件）。
 *
 * 结构判据而非文本 includes：
 *   - 从仓根 pubspec.yaml 解析版本前三段，校验 package.json.version 与 CHANGELOG 顶节一致；
 *   - 插件名 / 包名 / 资产名恒为 dsh-ondra，发布资产只允许 dsh-ondra-<version>.tgz；
 *   - 无 @ondra 私依赖、无私有权 patch/plugin-profile 引用、无硬编码 API key；
 *   - package.json 的 dsh.bundle.patch 指向存在文件，patch YAML 结构里 insert 有且仅有一条
 *     id/name 均为 dsh-ondra 的条目且 config 合法；
 *   - locale zh/en 可解析、关键键齐全且键集合一致；
 *   - 包内人格副本与仓根 shared/persona/ondra-persona.json 字节一致；
 *   - 运行时冒烟（临时目录 + mock cordis ctx）：section/context/provide 注册、effect 清理、
 *     无 systemPrompt 时 fail-closed；
 *   - 结构负向探针：在临时目录/内存构造版本错配、错误 tag、私依赖、patch id 重复等错误样本，
 *     校验函数必须返回 FAIL（证明门禁能红）；不创建真实 git tag。
 *
 * 用法：node tool/check_dsh_plugin.mjs
 */
import { execFileSync } from 'node:child_process';
import {
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN_DIR = join(ROOT, 'dsh-plugin');
const PERSONA_SOURCE = join(ROOT, 'shared', 'persona', 'ondra-persona.json');
const EXPECTED_NAME = 'dsh-ondra';
const TARGET_DSH = '0.2.2-rc.5';
const SERVICE_KEY = 'ondra-dsh-core';

const REQUIRED_FILES = [
    'package.json',
    'lib/index.js',
    'lib/memory.js',
    'lib/client.js',
    'cordis.patch.yml',
    'install.sh',
    'locale/zh.json',
    'locale/en.json',
    'shared/persona.json',
    'README.md',
    'CHANGELOG.md',
];

const REQUIRED_LOCALE_KEYS = [
    ['meta', 'title'],
    ['meta', 'description'],
    ['memory', 'header'],
    ['memory', 'saved'],
    ['command', 'help'],
    ['status', 'ready'],
    ['status', 'disabled'],
];

const REQUIRED_PATCH_CONFIG_KEYS = ['personaPath', 'memoryPath', 'maxFacts'];

const SECRET_PATTERNS = [
    /\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}\b/,
    /\b(?:api[_-]?key|apikey|secret|token|password)\s*[:=]\s*['"][A-Za-z0-9_\-./+]{12,}['"]/i,
    /\bBearer\s+[A-Za-z0-9._-]{16,}\b/,
    /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

// ── 小工具 ────────────────────────────────────────────────────────────

function readText(path) {
    try {
        return readFileSync(path, 'utf8');
    } catch {
        return null;
    }
}

function readJson(path) {
    const text = readText(path);
    if (text === null) return { error: '文件不存在' };
    try {
        return { value: JSON.parse(text) };
    } catch (err) {
        return { error: `JSON 解析失败：${err?.message ?? err}` };
    }
}

function walkFiles(dir, out = []) {
    if (!existsSync(dir)) return out;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walkFiles(full, out);
        else if (entry.isFile()) out.push(full);
    }
    return out;
}

function flattenKeys(object, prefix = '', out = []) {
    if (!object || typeof object !== 'object' || Array.isArray(object)) return out;
    for (const [key, value] of Object.entries(object)) {
        const path = prefix ? `${prefix}.${key}` : key;
        if (value && typeof value === 'object' && !Array.isArray(value)) flattenKeys(value, path, out);
        else out.push(path);
    }
    return out;
}

function getPath(object, path) {
    return path.reduce((cursor, key) => (cursor && typeof cursor === 'object' ? cursor[key] : undefined), object);
}

function normalizeFileEntry(entry) {
    return String(entry).replace(/\/+$/, '');
}

function parseVersion3(value) {
    const match = String(value ?? '').match(/^(\d+)\.(\d+)\.(\d+)/);
    return match ? `${match[1]}.${match[2]}.${match[3]}` : null;
}

function exportTarget(exportsField, key) {
    if (!exportsField || typeof exportsField !== 'object') return null;
    const entry = exportsField[key];
    if (typeof entry === 'string') return entry;
    if (entry && typeof entry === 'object') return entry.import ?? entry.default ?? entry.node ?? null;
    return null;
}

export function assetFileNameFor(version) {
    return `${EXPECTED_NAME}-${version}.tgz`;
}

// ── cordis.patch.yml 结构解析（受控 YAML 子集，拒绝其它结构） ──────────

function parseScalar(raw) {
    const value = raw.trim();
    if (value === '') return '';
    if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) {
        return value.slice(1, -1);
    }
    if (value === 'null' || value === '~') return null;
    if (value === 'true') return true;
    if (value === 'false') return false;
    if (/^-?\d+$/.test(value)) return Number(value);
    if (/^-?\d+\.\d+$/.test(value)) return Number(value);
    return value;
}

export function parsePatchYaml(text) {
    const errors = [];
    const inserts = [];
    const lines = String(text).split(/\r?\n/);
    let inInsert = false;
    let current = null;
    let inConfig = false;
    let configIndent = -1;

    for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        const trimmed = raw.trim();
        if (trimmed === '' || trimmed.startsWith('#')) continue;
        const indent = raw.length - raw.trimStart().length;

        if (!inInsert) {
            if (indent !== 0 || !/^-\s+insert:\s*$/.test(trimmed)) {
                errors.push(`第 ${i + 1} 行：顶层只允许 \`- insert:\`，实际为 ${JSON.stringify(trimmed)}`);
                continue;
            }
            inInsert = true;
            continue;
        }

        // 新的顶层段：只允许再次 `- insert:`（后续由条目数判失败）
        if (indent === 0 && /^-\s+/.test(trimmed)) {
            if (!/^-\s+insert:\s*$/.test(trimmed)) {
                errors.push(`第 ${i + 1} 行：顶层只允许 insert 段，实际为 ${JSON.stringify(trimmed)}`);
            }
            current = null;
            inConfig = false;
            configIndent = -1;
            continue;
        }

        if (inConfig && indent <= configIndent) inConfig = false;

        // insert 条目起点：`- id: ...`
        if (!inConfig && /^-\s+/.test(trimmed)) {
            const match = trimmed.match(/^-\s+([A-Za-z0-9_-]+):\s*(.*)$/);
            if (!match) {
                errors.push(`第 ${i + 1} 行：无法解析 insert 条目 ${JSON.stringify(trimmed)}`);
                continue;
            }
            current = { id: undefined, name: undefined, config: {} };
            inserts.push(current);
            current[match[1]] = parseScalar(match[2]);
            continue;
        }

        if (!current) {
            errors.push(`第 ${i + 1} 行：字段不属于任何 insert 条目：${JSON.stringify(trimmed)}`);
            continue;
        }

        const match = trimmed.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
        if (!match) {
            errors.push(`第 ${i + 1} 行：无法解析字段 ${JSON.stringify(trimmed)}`);
            continue;
        }
        const key = match[1];
        const rawValue = match[2];

        if (key === 'config') {
            if (rawValue.trim() !== '') {
                errors.push(`第 ${i + 1} 行：config 必须是嵌套映射`);
                continue;
            }
            current.config = {};
            inConfig = true;
            configIndent = indent;
            continue;
        }
        if (inConfig) current.config[key] = parseScalar(rawValue);
        else current[key] = parseScalar(rawValue);
    }

    if (!inInsert) errors.push('缺少 `- insert:` 段');
    return { inserts, errors };
}

// ── 结构校验（纯文件读取，可对临时副本运行） ──────────────────────────

export function validatePlugin(rootDir, options = {}) {
    const oks = [];
    const fails = [];
    const assert = (condition, okText, failText) => {
        if (condition) oks.push(okText);
        else fails.push(failText);
    };
    const pluginDir = join(rootDir, 'dsh-plugin');
    const tags = Array.isArray(options.tags) ? options.tags : [];

    // 0) 必要文件
    for (const rel of REQUIRED_FILES) {
        assert(existsSync(join(pluginDir, rel)), `存在 dsh-plugin/${rel}`, `缺少 dsh-plugin/${rel}`);
    }

    // 1) 版本：pubspec.yaml 前三段 = package.json.version = CHANGELOG 顶节
    const pubspecText = readText(join(rootDir, 'pubspec.yaml'));
    let pubspecVersion = null;
    if (pubspecText !== null) {
        const match = pubspecText.match(/^version:\s*['"]?(\d+\.\d+\.\d+)(?:[+-][0-9A-Za-z.-]+)?['"]?\s*$/m);
        pubspecVersion = match ? match[1] : null;
    }
    assert(pubspecVersion !== null, `pubspec.yaml 解析出版本前三段 ${pubspecVersion}`, 'pubspec.yaml 缺失或无法解析 version 前三段');

    const pkgResult = readJson(join(pluginDir, 'package.json'));
    const pkg = pkgResult.value && typeof pkgResult.value === 'object' && !Array.isArray(pkgResult.value)
        ? pkgResult.value
        : null;
    assert(pkg !== null, 'package.json 可解析为对象', `package.json 不可用：${pkgResult.error ?? '非对象'}`);

    const pkgVersion = pkg ? parseVersion3(pkg.version) : null;
    assert(
        pkg !== null && typeof pkg.version === 'string' && pkg.version === pubspecVersion,
        `package.json.version (${pkg?.version}) 与 pubspec 前三段一致`,
        `package.json.version (${pkg?.version ?? '缺失'}) 不等于 pubspec 前三段 (${pubspecVersion ?? '未知'})`,
    );

    const changelogText = readText(join(pluginDir, 'CHANGELOG.md'));
    let changelogVersion = null;
    if (changelogText !== null) {
        const heading = changelogText.split(/\r?\n/).find((line) => /^##\s+/.test(line));
        const match = heading?.match(/^##\s+(\d+\.\d+\.\d+)(?:\s*[（(].*[）)])?\s*$/);
        changelogVersion = match ? match[1] : null;
    }
    assert(
        changelogVersion !== null && changelogVersion === pubspecVersion,
        `CHANGELOG 顶节版本 ${changelogVersion} 与版本真源一致`,
        `CHANGELOG 顶节版本 (${changelogVersion}) 不等于 pubspec 前三段 (${pubspecVersion})`,
    );

    // 2) package.json 结构 / 官方契约 / 无私有依赖
    if (pkg) {
        assert(pkg.name === EXPECTED_NAME && !String(pkg.name).startsWith('@'), `包名为 ${EXPECTED_NAME}（无 scope）`, `包名不合规：${pkg.name}`);
        assert(pkg.type === 'module', 'package.json type=module', `package.json type=${pkg.type}`);
        assert(pkg.main === './lib/index.js', 'main 指向 ./lib/index.js', `main=${pkg.main}`);
        assert(exportTarget(pkg.exports, '.') === './lib/index.js', 'exports["."] 指向 ./lib/index.js', `exports["."] 不合规：${JSON.stringify(pkg.exports?.['.'])}`);
        assert(exportTarget(pkg.exports, './client') === './lib/client.js', 'exports["./client"] 指向 ./lib/client.js', `exports["./client"] 不合规：${JSON.stringify(pkg.exports?.['./client'])}`);
        assert(typeof pkg.exports?.['./locale/*.json'] === 'string', 'exports 暴露 ./locale/*.json', 'exports 缺少 ./locale/*.json');
        assert(typeof pkg.exports?.['./shared/persona.json'] === 'string', 'exports 暴露 ./shared/persona.json', 'exports 缺少 ./shared/persona.json');

        const fileEntries = (Array.isArray(pkg.files) ? pkg.files : []).map(normalizeFileEntry);
        for (const need of ['lib', 'locale', 'shared', 'cordis.patch.yml', 'install.sh', 'README.md', 'CHANGELOG.md']) {
            assert(fileEntries.includes(need), `files 包含 ${need}`, `files 缺少 ${need}`);
        }

        assert(pkg.dsh?.bundle?.patch === './cordis.patch.yml', 'dsh.bundle.patch 指向 ./cordis.patch.yml', `dsh.bundle.patch=${pkg.dsh?.bundle?.patch}`);
        assert(pkg.dsh?.client?.platform === 'web', 'dsh.client.platform=web', `dsh.client=${JSON.stringify(pkg.dsh?.client)}`);
        assert(pkg.dsh?.compatibility?.dshReleases?.[TARGET_DSH] === 'compatible', `dsh.compatibility 标记 ${TARGET_DSH} compatible`, `dsh.compatibility 未标记 ${TARGET_DSH}`);
        assert(typeof pkg.engines?.node === 'string' && pkg.engines.node.length > 0, `engines.node=${pkg.engines?.node}`, 'engines.node 缺失');
        assert(typeof pkg.scripts?.test === 'string' && pkg.scripts.test.length > 0, 'scripts.test 已声明', 'scripts.test 缺失');

        const peers = Object.entries(pkg.peerDependencies ?? {});
        assert(
            peers.length === 1 && peers[0][0] === '@deepseek-ai/cordis' && peers[0][1] === '>=4.1.0',
            'peerDependencies 仅官方 @deepseek-ai/cordis >=4.1.0',
            `peerDependencies 不合规：${JSON.stringify(pkg.peerDependencies)}`,
        );

        const runtimeDeps = Object.keys(pkg.dependencies ?? {});
        assert(runtimeDeps.length === 0, '无运行期第三方依赖（仅 Node 标准库 + cordis peer）', `dependencies 应为空：${runtimeDeps.join(',')}`);
        const devDeps = Object.keys(pkg.devDependencies ?? {});
        assert(devDeps.length === 0, '无外部 devDependencies', `devDependencies 应为空：${devDeps.join(',')}`);

        let privateDep = false;
        for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
            for (const [dep, range] of Object.entries(pkg[field] ?? {})) {
                if (dep.startsWith('@ondra/') || String(range).includes('@ondra/')) privateDep = true;
            }
        }
        assert(!privateDep, '无 @ondra 私有依赖', '发现 @ondra 私有依赖');

        // dsh.bundle.patch 目标必须存在且位于插件目录内
        const patchTarget = pkg.dsh?.bundle?.patch;
        const patchTargetFile = typeof patchTarget === 'string' && patchTarget.startsWith('./')
            ? join(pluginDir, patchTarget)
            : null;
        assert(
            patchTargetFile !== null && !patchTarget.includes('..') && existsSync(patchTargetFile),
            `dsh.bundle.patch 目标存在：${patchTarget}`,
            `dsh.bundle.patch 目标不存在或越界：${patchTarget}`,
        );
    }

    // 3) cordis.patch.yml 结构
    const patchText = readText(join(pluginDir, 'cordis.patch.yml'));
    if (patchText === null) {
        fails.push('缺少 cordis.patch.yml');
    } else {
        const parsed = parsePatchYaml(patchText);
        for (const error of parsed.errors) fails.push(`cordis.patch.yml 结构错误：${error}`);
        assert(parsed.errors.length === 0, 'cordis.patch.yml 具备合法 YAML 子集结构', 'cordis.patch.yml 结构不可解析');
        assert(parsed.inserts.length === 1, 'insert 数组有且仅有一条插件条目', `insert 条目数=${parsed.inserts.length}（必须为 1）`);
        const entry = parsed.inserts[0];
        if (entry) {
            assert(entry.id === EXPECTED_NAME && entry.name === EXPECTED_NAME, 'patch 条目 id/name 均为 dsh-ondra', `patch id/name 不合规：id=${entry.id} name=${entry.name}`);
            assert(entry.config && typeof entry.config === 'object' && !Array.isArray(entry.config), 'patch config 为映射', 'patch config 不是映射');
            if (entry.config && typeof entry.config === 'object') {
                for (const key of Object.keys(entry.config)) {
                    assert(REQUIRED_PATCH_CONFIG_KEYS.includes(key), `patch config 字段 ${key} 合法`, `patch config 出现未知字段 ${key}`);
                    assert(!/key|secret|token|password/i.test(key), `patch config 字段 ${key} 不含密钥语义`, `patch config 字段 ${key} 疑似密钥字段`);
                }
                for (const key of REQUIRED_PATCH_CONFIG_KEYS) {
                    assert(key in entry.config, `patch config 含 ${key}`, `patch config 缺少 ${key}`);
                }
                assert(typeof entry.config.personaPath === 'string', 'patch config.personaPath 为字符串', `patch config.personaPath=${JSON.stringify(entry.config.personaPath)}`);
                assert(typeof entry.config.memoryPath === 'string', 'patch config.memoryPath 为字符串', `patch config.memoryPath=${JSON.stringify(entry.config.memoryPath)}`);
                assert(
                    Number.isInteger(entry.config.maxFacts) && entry.config.maxFacts >= 1 && entry.config.maxFacts <= 64,
                    'patch config.maxFacts 为 1–64 整数',
                    `patch config.maxFacts=${JSON.stringify(entry.config.maxFacts)}`,
                );
            }
        }
        assert(!/plugin-profile\/|cordis-plugin-ondra/.test(patchText), 'cordis.patch.yml 无私有 patch 引用', 'cordis.patch.yml 引用了私有 patch / plugin-profile');
    }

    // 4) 人格副本与共享源字节一致
    let personaBytesMatch = false;
    try {
        personaBytesMatch = existsSync(PERSONA_SOURCE)
            && existsSync(join(pluginDir, 'shared/persona.json'))
            && readFileSync(PERSONA_SOURCE).equals(readFileSync(join(pluginDir, 'shared/persona.json')));
    } catch {
        personaBytesMatch = false;
    }
    assert(personaBytesMatch, '包内人格副本与 shared/persona/ondra-persona.json 字节一致', '包内人格副本与共享人格源不一致或缺失');
    if (existsSync(join(pluginDir, 'shared/persona.json'))) {
        const personaResult = readJson(join(pluginDir, 'shared/persona.json'));
        const persona = personaResult.value;
        assert(
            persona && typeof persona.prompt === 'string' && persona.prompt.trim() !== ''
                && typeof persona.name === 'string' && persona.name.trim() !== '',
            '人格副本含非空 name/prompt',
            '人格副本缺少 name/prompt',
        );
        const contract = persona?.memoryContract ?? {};
        assert(
            typeof contract.serviceKey === 'string'
                && Array.isArray(contract.fields)
                && ['id', 'category', 'text', 'salience', 'status'].every((field) => contract.fields.includes(field)),
            '人格 memoryContract 字段齐全（id/category/text/salience/status）',
            `memoryContract 不合规：${JSON.stringify(contract)}`,
        );
    }

    // 5) locale zh/en
    const localeDicts = {};
    for (const lang of ['zh', 'en']) {
        const result = readJson(join(pluginDir, `locale/${lang}.json`));
        const dict = result.value && typeof result.value === 'object' && !Array.isArray(result.value) ? result.value : null;
        assert(dict !== null, `locale/${lang}.json 可解析为对象`, `locale/${lang}.json 不可用：${result.error ?? '非对象'}`);
        localeDicts[lang] = dict ?? {};
        for (const keyPath of REQUIRED_LOCALE_KEYS) {
            const value = getPath(dict ?? {}, keyPath);
            assert(
                typeof value === 'string' && value.trim() !== '',
                `locale/${lang}.json 含非空键 ${keyPath.join('.')}`,
                `locale/${lang}.json 缺少关键键 ${keyPath.join('.')}`,
            );
        }
    }
    const zhKeys = flattenKeys(localeDicts.zh).sort().join(',');
    const enKeys = flattenKeys(localeDicts.en).sort().join(',');
    assert(zhKeys !== '' && zhKeys === enKeys, 'zh/en locale 键集合一致', `zh/en locale 键集合不一致：zh=[${zhKeys}] en=[${enKeys}]`);

    // 6) lib 源码静态检查
    const pluginTextFiles = walkFiles(pluginDir).filter((file) => /\.(js|json|yml|yaml|sh|md)$/.test(file));
    const libFiles = walkFiles(join(pluginDir, 'lib')).filter((file) => file.endsWith('.js'));
    assert(libFiles.length >= 3, `lib 下有 ${libFiles.length} 个 JS 文件`, 'lib 下 JS 文件不足 3 个');

    let privateRefInLib = false;
    let dotOndraInLib = false;
    for (const file of libFiles) {
        const text = readText(file) ?? '';
        if (text.includes('@ondra/') || /cordis-plugin-ondra|plugin-profile\//.test(text)) privateRefInLib = true;
        if (/\.ondra(?:[/\\'"`]|$)/.test(text)) dotOndraInLib = true;
    }
    assert(!privateRefInLib, 'lib 无 @ondra 私有导入 / 私有 patch 引用', 'lib 出现 @ondra 私有导入或私有 patch 引用');
    assert(!dotOndraInLib, 'lib 不读取 ~/.ondra 演示数据', 'lib 出现 .ondra 路径引用');

    // 7) 无硬编码 API key / 密钥
    const secretHits = [];
    for (const file of pluginTextFiles) {
        const text = readText(file) ?? '';
        for (const pattern of SECRET_PATTERNS) {
            const hit = text.match(pattern);
            if (hit) secretHits.push(`${relative(pluginDir, file)}: ${hit[0].slice(0, 20)}…`);
        }
    }
    assert(secretHits.length === 0, '无硬编码 API key / 密钥', `疑似硬编码密钥：${secretHits.join('; ')}`);

    // 8) 安装脚本结构
    const installText = readText(join(pluginDir, 'install.sh')) ?? '';
    assert(installText.includes('DSH_PROFILE:-desktop'), 'install.sh 默认 profile 取 ${DSH_PROFILE:-desktop}', 'install.sh 缺少 DSH_PROFILE:-desktop 默认');
    assert(/dsh plugin --profile "\$PROFILE" add/.test(installText), 'install.sh 等价于 dsh plugin --profile "$PROFILE" add <本目录>', 'install.sh 未调用 dsh plugin --profile add');
    assert(
        installText.includes('app.asar') && installText.includes('dsh-desktop-host') && installText.includes('ELECTRON_RUN_AS_NODE'),
        'install.sh 给出随包 node + app.asar CLI 提示',
        'install.sh 缺少随包 node + app.asar CLI 提示',
    );
    assert(/exit\s+1/.test(installText), 'install.sh 找不到 dsh 时非零退出（不静默失败）', 'install.sh 缺少非零退出路径');

    // 9) 发布资产命名规则
    const version = pubspecVersion ?? pkgVersion;
    const expectedAsset = version ? assetFileNameFor(version) : null;
    const tgzRefs = new Set();
    const badAssets = [];
    for (const file of pluginTextFiles) {
        const text = readText(file) ?? '';
        for (const match of text.matchAll(/[A-Za-z0-9@._/-]*\.tgz\b/g)) {
            const base = match[0].split('/').pop();
            tgzRefs.add(base);
            if (base !== expectedAsset) badAssets.push(`${relative(pluginDir, file)} → ${base}`);
        }
    }
    assert(badAssets.length === 0, `仅出现合规发布资产名 ${expectedAsset ?? 'dsh-ondra-<version>.tgz'}`, `出现不合规发布资产名：${badAssets.join('; ')}`);
    assert(expectedAsset !== null && tgzRefs.has(expectedAsset), `文档声明发布资产 ${expectedAsset}`, `文档未声明发布资产 ${expectedAsset}`);

    // 10) dsh 相关 tag / 资产标签命名（纯内存传入，不创建真实 tag）
    const allowedTag = version ? `${EXPECTED_NAME}-${version}` : null;
    const badTags = [];
    for (const rawTag of tags) {
        const tag = String(rawTag ?? '').trim();
        if (!tag) continue;
        // 仓库历史版本 tag（1.0.0 …）与 dsh 插件资产无关，放行
        if (/^\d+\.\d+\.\d+$/.test(tag)) continue;
        if (/^dsh[-_]/i.test(tag) && tag !== allowedTag) badTags.push(tag);
    }
    assert(badTags.length === 0, `dsh 相关 tag 命名合规（只允许 ${allowedTag}）`, `不合规 dsh tag：${badTags.join(', ')}`);

    // 11) 市场索引：格式 1，条目名/版本/来源/元数据与包一致。
    const marketPath = join(pluginDir, 'market', 'index.json');
    let market = null;
    try {
        market = JSON.parse(readText(marketPath) ?? '');
    } catch (err) {
        fails.push(`市场索引不可解析：${err?.message ?? err}`);
    }
    if (market) {
        assert(market.format === 1, '市场索引 format=1', `市场索引 format=${JSON.stringify(market.format)}`);
        assert(market.title && typeof market.title === 'object', '市场索引含 title', '市场索引缺 title');
        assert(market.metadata && typeof market.metadata === 'object', '市场索引含 metadata', '市场索引缺 metadata');
        const entries = Array.isArray(market.plugins) ? market.plugins : [];
        assert(entries.length === 1 && entries[0].name === EXPECTED_NAME, '市场索引仅含 dsh-ondra 条目', `市场索引 plugins=${JSON.stringify(entries.map((item) => item?.name))}`);
        const entry = entries.find((item) => item.name === EXPECTED_NAME);
        if (entry) {
            const versions = Array.isArray(entry.versions) ? entry.versions : [];
            assert(versions.length > 0 && versions[0].version === version, `市场索引默认版本=${version}（与 pubspec 一致）`, `市场索引默认版本=${JSON.stringify(versions[0]?.version)}，应为 ${version}`);
            const source = versions[0]?.source;
            assert(
                source && (source.type === 'git' || source.type === 'npm'),
                '市场索引 source.type 为 git/npm',
                `市场索引 source=${JSON.stringify(source)}`,
            );
            if (source?.type === 'git') {
                assert(/^[0-9a-f]{40}$/.test(source.commit ?? ''), '市场索引 git source 含 40 位 commit SHA', `市场索引 commit=${JSON.stringify(source.commit)}`);
                assert(source.url === 'https://github.com/ntars/Ondra' && source.path === 'dsh-plugin', '市场索引 git source 指向 Ondra/dsh-plugin', `市场索引 source=${JSON.stringify(source)}`);
            }
            assert(Number.isInteger(versions[0]?.publishTimestamp) && versions[0].publishTimestamp > 0, '市场索引含正整数 publishTimestamp', `市场索引 publishTimestamp=${JSON.stringify(versions[0]?.publishTimestamp)}`);
            const meta = entry.metadata ?? {};
            assert(meta.category && market.metadata?.categories?.[meta.category], '市场索引 category 已声明', `市场索引 category=${JSON.stringify(meta.category)}`);
            for (const label of Array.isArray(meta.labels) ? meta.labels : []) {
                assert(Boolean(market.metadata?.labels?.[label]), `市场索引 label ${label} 已声明`, `市场索引 label 未声明：${label}`);
            }
            for (const key of Object.keys(meta.sortKeys ?? {})) {
                assert(Boolean(market.metadata?.sortKeys?.[key]), `市场索引 sortKey ${key} 已声明`, `市场索引 sortKey 未声明：${key}`);
            }
        }
    }

    return {
        ok: fails.length === 0,
        oks,
        fails,
        version,
        assetName: expectedAsset,
    };
}

// ── 运行时冒烟：临时目录 + mock cordis ctx（不污染 ~/.dsh） ────────────

function makeMockCtx(logSink) {
    const registered = {
        sections: [],
        contexts: [],
        provided: new Map(),
        disposers: [],
    };
    const logger = {
        info() {},
        debug() {},
        error() {},
        warn: (...args) => logSink.push(args.join(' ')),
    };
    const ctx = {
        logger,
        systemPrompt: {
            section(def) {
                registered.sections.push(def);
                return () => {
                    const index = registered.sections.indexOf(def);
                    if (index >= 0) registered.sections.splice(index, 1);
                };
            },
            context(def) {
                registered.contexts.push(def);
                return () => {
                    const index = registered.contexts.indexOf(def);
                    if (index >= 0) registered.contexts.splice(index, 1);
                };
            },
        },
        provide(key, value) {
            registered.provided.set(key, value);
            return () => {
                registered.provided.delete(key);
            };
        },
        effect(fn) {
            const dispose = fn();
            if (typeof dispose === 'function') registered.disposers.push(dispose);
        },
    };
    return { ctx, registered };
}

async function runRuntimeChecks() {
    const oks = [];
    const fails = [];
    const assert = (condition, okText, failText) => {
        if (condition) oks.push(okText);
        else fails.push(failText);
    };

    let mod = null;
    try {
        mod = await import(`${pathToFileURL(join(PLUGIN_DIR, 'lib/index.js')).href}?gate=${Date.now()}`);
        assert(true, 'lib/index.js 可作为 ESM 导入', '');
    } catch (err) {
        fails.push(`lib/index.js 导入失败：${err?.message ?? err}`);
        return { oks, fails };
    }
    assert(mod.name === EXPECTED_NAME, `lib/index.js export name=${EXPECTED_NAME}`, `export name=${JSON.stringify(mod.name)}`);
    assert(
        Array.isArray(mod.inject) && mod.inject.includes('systemPrompt'),
        'lib/index.js 声明 inject=[systemPrompt]（官方 dsh 加载必需）',
        `inject=${JSON.stringify(mod.inject)} 未声明 systemPrompt`,
    );
    assert(typeof mod.apply === 'function', 'lib/index.js export apply(ctx, config)', 'lib/index.js 未导出 apply 函数');
    assert(mod.SERVICE_KEY === SERVICE_KEY, `SERVICE_KEY=${SERVICE_KEY}`, `SERVICE_KEY=${JSON.stringify(mod.SERVICE_KEY)}`);

    const tempDir = mkdtempSync(join(tmpdir(), 'ondra-dsh-gate-runtime-'));
    try {
        // 1) MemoryStore 临时路径 roundtrip
        const memoryFile = join(tempDir, 'memory.json');
        const { MemoryStore } = await import(`${pathToFileURL(join(PLUGIN_DIR, 'lib/memory.js')).href}?gate=${Date.now()}`);
        const store = new MemoryStore({ path: memoryFile, maxFacts: 3 });
        const saved = store.remember('主人喜欢乌龙茶', { category: 'preference', salience: 0.8 });
        assert(
            Boolean(saved) && /^mem-/.test(saved.id) && saved.category === 'preference'
                && saved.status === 'active' && typeof saved.created_at === 'string'
                && ['id', 'category', 'text', 'salience', 'status', 'created_at'].every((key) => key in saved),
            'MemoryStore.remember 产出 memoryContract 形状字段',
            `remember 结果异常：${JSON.stringify(saved)}`,
        );
        assert(existsSync(memoryFile), '记忆原子落盘到临时 JSON 文件', '记忆文件未落盘');
        const recalled = store.recall('乌龙茶');
        assert(recalled.length === 1 && recalled[0].text === '主人喜欢乌龙茶', 'MemoryStore.recall 按关键词命中', `recall=${JSON.stringify(recalled)}`);
        const reread = new MemoryStore({ path: memoryFile, maxFacts: 3 });
        assert(reread.recall('').length === 1, '重新实例化后记忆持久化可读', '重新实例化后记忆丢失');
        assert(store.remember('主人喜欢乌龙茶', { category: 'preference' }).id === saved.id, '重复 remember 同文本幂等去重', '重复 remember 未去重');
        assert(store.forget(saved.id) === true && store.activeCount() === 0 && store.recall('乌龙茶').length === 0, 'forget 归档后不再进入 recall', 'forget 未生效');

        // 2) mock cordis ctx：section/context/provide 注册 + effect 清理
        const warns = [];
        const { ctx, registered } = makeMockCtx(warns);
        const runtimeMemory = join(tempDir, 'runtime-memory.json');
        const api = mod.apply(ctx, { memoryPath: runtimeMemory, maxFacts: 3 });

        const personaSource = JSON.parse(readFileSync(PERSONA_SOURCE, 'utf8'));
        assert(
            registered.sections.length === 1 && registered.sections[0].name === 'dsh-ondra-persona',
            'apply 注册 systemPrompt.section dsh-ondra-persona',
            `sections=${JSON.stringify(registered.sections.map((item) => item.name))}`,
        );
        const section = registered.sections[0];
        assert(section?.text === personaSource.prompt, '人格 section 文本等于共享人格源 prompt', '人格 section 文本与共享人格源不一致');
        assert(
            Number.isFinite(section?.order) && section?.interpolate === false,
            '人格 section order 为合法数字且 interpolate=false',
            `section order=${JSON.stringify(section?.order)} interpolate=${JSON.stringify(section?.interpolate)}`,
        );
        assert(
            registered.contexts.length === 1 && registered.contexts[0].name === 'dsh-ondra-memory',
            'apply 注册 systemPrompt.context dsh-ondra-memory',
            `contexts=${JSON.stringify(registered.contexts.map((item) => item.name))}`,
        );
        const contextDef = registered.contexts[0];
        assert(
            typeof contextDef?.text === 'function' && Number.isFinite(contextDef?.order) && contextDef.order !== section?.order,
            '记忆 context text 为函数且 order 为合法数字（与人格段不同）',
            `context 定义不合规：${JSON.stringify({ order: contextDef?.order, hasText: typeof contextDef?.text })}`,
        );
        assert(registered.provided.get(SERVICE_KEY) === api, `ctx.provide(${SERVICE_KEY}) 暴露服务对象`, '未提供 ondra-dsh-core 服务');
        assert(
            api.persona?.prompt === personaSource.prompt && api.persona?.name === personaSource.name,
            '服务 persona 字段来自共享人格源',
            '服务 persona 字段异常',
        );

        api.remember('主人住在杭州', { category: 'profile' });
        const contextText = contextDef.text({ text: '我住在哪里？' });
        assert(
            typeof contextText === 'string' && contextText.includes('杭州') && !contextText.includes('mem-'),
            'context 文本注入相关 active 记忆且不泄露内部 id',
            `context 文本=${JSON.stringify(contextText)}`,
        );
        assert(api.recall('杭州').some((fact) => fact.text === '主人住在杭州'), 'ondra-dsh-core.recall 可检索到刚保存的记忆', 'recall 未命中');

        contextDef.text({ text: '记住：主人喜欢乌龙茶' });
        assert(api.recall('乌龙茶').some((fact) => fact.text === '主人喜欢乌龙茶'), '用户显式「记住：…」文本触发保存', '显式记忆指令未保存');

        for (let i = 0; i < 6; i += 1) api.remember(`边界事实 ${i}`);
        assert(api.recall('', { limit: 3 }).length === 3, 'maxFacts 限制召回条数', `recall limit=3 返回 ${api.recall('', { limit: 3 }).length} 条`);
        const contextCapped = contextDef.text({ text: '边界事实' });
        const injectedLines = String(contextCapped).split('\n').filter((line) => line.startsWith('- ['));
        assert(injectedLines.length <= 3, `systemPrompt.context 注入不超过 maxFacts 条（实际 ${injectedLines.length}）`, `systemPrompt.context 注入了 ${injectedLines.length} 条，超过 maxFacts=3`);

        for (const dispose of registered.disposers) {
            try { dispose(); } catch (err) { fails.push(`effect 清理抛错：${err?.message ?? err}`); }
        }
        assert(
            registered.sections.length === 0 && registered.contexts.length === 0 && !registered.provided.has(SERVICE_KEY),
            '卸载时 effect 撤回 section/context/provide',
            `清理后残留：sections=${registered.sections.length} contexts=${registered.contexts.length} provided=${registered.provided.size}`,
        );

        // 3) 无 systemPrompt 服务 fail-closed
        const noSpWarns = [];
        let threw = null;
        let disabledApi = null;
        try {
            disabledApi = mod.apply(
                { logger: { info() {}, debug() {}, error() {}, warn: (...args) => noSpWarns.push(args.join(' ')) } },
                { memoryPath: join(tempDir, 'no-sp-memory.json') },
            );
        } catch (err) {
            threw = err;
        }
        assert(threw === null, '无 systemPrompt 服务时不抛致命错', `无 systemPrompt 时抛错：${threw?.message}`);
        assert(
            disabledApi?.status?.().disabled === true && disabledApi?.status?.().reason === 'system-prompt-unavailable',
            '无 systemPrompt 时返回 disabled 状态',
            `status=${JSON.stringify(disabledApi?.status?.())}`,
        );
        assert(
            noSpWarns.length > 0 && noSpWarns.some((line) => line.includes('systemPrompt')),
            '无 systemPrompt 时 logger.warn 记录',
            `warns=${JSON.stringify(noSpWarns)}`,
        );

        // 4) personaPath 配置优先
        const customPersonaFile = join(tempDir, 'custom-persona.json');
        writeFileSync(customPersonaFile, JSON.stringify({
            schema: 1,
            name: '自定义人格',
            prompt: '自定义提示词 {保持不变}',
        }), 'utf8');
        const customWarns = [];
        const custom = makeMockCtx(customWarns);
        mod.apply(custom.ctx, { personaPath: customPersonaFile, memoryPath: join(tempDir, 'custom-memory.json') });
        assert(
            custom.registered.sections.length === 1 && custom.registered.sections[0].text === '自定义提示词 {保持不变}',
            'personaPath 配置优先于默认共享人格源',
            `自定义 persona 注入文本=${JSON.stringify(custom.registered.sections[0]?.text)}`,
        );
    } finally {
        rmSync(tempDir, { recursive: true, force: true });
    }

    return { oks, fails };
}

// ── 结构负向探针：错误样本必须让 validatePlugin 返回 FAIL ─────────────

function copyDirRecursive(src, dst) {
    mkdirSync(dst, { recursive: true });
    for (const entry of readdirSync(src, { withFileTypes: true })) {
        const from = join(src, entry.name);
        const to = join(dst, entry.name);
        if (entry.isDirectory()) copyDirRecursive(from, to);
        else if (entry.isFile()) copyFileSync(from, to);
    }
}

function makeValidFixture() {
    const dir = mkdtempSync(join(tmpdir(), 'ondra-dsh-gate-fixture-'));
    copyFileSync(join(ROOT, 'pubspec.yaml'), join(dir, 'pubspec.yaml'));
    mkdirSync(join(dir, 'shared', 'persona'), { recursive: true });
    copyFileSync(PERSONA_SOURCE, join(dir, 'shared', 'persona', 'ondra-persona.json'));
    copyDirRecursive(PLUGIN_DIR, join(dir, 'dsh-plugin'));
    return dir;
}

function editJson(file, mutate) {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    mutate(data);
    writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function runNegativeProbes() {
    const probes = [];
    const record = (name, ok, detail) => probes.push({ name, ok, detail });

    // 阳性对照：未篡改的临时副本必须通过
    {
        const dir = makeValidFixture();
        try {
            const result = validatePlugin(dir, { tags: [] });
            record('阳性对照：未篡改的临时副本', result.ok, result.ok ? '通过' : `失败：${result.fails[0]}`);
        } catch (err) {
            record('阳性对照：未篡改的临时副本', false, `探针异常：${err?.message ?? err}`);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    }

    const probe = (name, mutate) => {
        const dir = makeValidFixture();
        try {
            const overrides = mutate(dir) ?? {};
            const result = validatePlugin(dir, overrides);
            record(name, !result.ok, result.ok ? '门禁未拒绝错误样本' : `门禁拒绝：${result.fails[0]}`);
        } catch (err) {
            record(name, false, `探针执行异常：${err?.message ?? err}`);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    };

    probe('package.json 版本改成 1.0.99', (dir) => {
        editJson(join(dir, 'dsh-plugin', 'package.json'), (pkg) => { pkg.version = '1.0.99'; });
    });

    probe('新增 dsh-plugin-1.0.6 tag 占位', () => ({ tags: ['dsh-plugin-1.0.6'] }));

    probe('私依赖 @ondra/xxx', (dir) => {
        editJson(join(dir, 'dsh-plugin', 'package.json'), (pkg) => { pkg.dependencies = { '@ondra/xxx': '1.0.0' }; });
    });

    probe('patch insert id 重复', (dir) => {
        const file = join(dir, 'dsh-plugin', 'cordis.patch.yml');
        const text = readFileSync(file, 'utf8');
        const marker = '    - id: dsh-ondra';
        const duplicate = '    - id: dsh-ondra\n      name: dsh-ondra\n      config:\n        maxFacts: 8\n';
        writeFileSync(file, text.replace(marker, `${duplicate}${marker}`), 'utf8');
    });

    probe('package.json 指向不存在的 patch', (dir) => {
        editJson(join(dir, 'dsh-plugin', 'package.json'), (pkg) => { pkg.dsh.bundle.patch = './missing.patch.yml'; });
    });

    probe('patch config 出现密钥字段', (dir) => {
        const file = join(dir, 'dsh-plugin', 'cordis.patch.yml');
        const text = readFileSync(file, 'utf8');
        writeFileSync(file, text.replace('maxFacts: 8', `maxFacts: 8\n        apiKey: '${'sk-' + 'aaaaaaaaaaaaaaaaaaaaaaaa'}'`), 'utf8');
    });

    probe('人格副本与共享源字节不一致', (dir) => {
        const file = join(dir, 'dsh-plugin', 'shared', 'persona.json');
        writeFileSync(file, `${readFileSync(file, 'utf8')} `, 'utf8');
    });

    probe('locale/en.json 缺关键键', (dir) => {
        editJson(join(dir, 'dsh-plugin', 'locale', 'en.json'), (dict) => { delete dict.memory.header; });
    });

    probe('文档出现 dsh-plugin-1.0.6.tgz 资产名', (dir) => {
        const file = join(dir, 'dsh-plugin', 'README.md');
        writeFileSync(file, `${readFileSync(file, 'utf8')}\n错误资产：dsh-plugin-1.0.6.tgz\n`, 'utf8');
    });

    /** 额外确认错误样本的失败原因命中预期，而不是探针本身异常。 */
    const reasonChecks = [
        ['版本错配原因命中', 'package.json 版本改成 1.0.99', (dir) => {
            editJson(join(dir, 'dsh-plugin', 'package.json'), (pkg) => { pkg.version = '1.0.99'; });
        }, /version|版本/],
        ['tag 命名原因命中', 'tag 占位', (dir) => {
            writeFileSync(join(dir, 'dsh-plugin', '.tag-probe'), 'dsh-plugin-1.0.6', 'utf8');
            return { tags: ['dsh-plugin-1.0.6'] };
        }, /tag|标签/],
    ];
    for (const [label, , mutate, pattern] of reasonChecks) {
        const dir = makeValidFixture();
        try {
            const overrides = mutate(dir) ?? {};
            const result = validatePlugin(dir, overrides);
            const hit = result.fails.some((line) => pattern.test(line));
            record(`负向失败原因可识别：${label}`, !result.ok && hit, result.ok ? '门禁未拒绝' : `失败原因=${result.fails[0]}`);
        } catch (err) {
            record(`负向失败原因可识别：${label}`, false, `探针异常：${err?.message ?? err}`);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    }

    return probes;
}

function readGitTags() {
    try {
        const out = execFileSync('git', ['tag', '--list'], {
            cwd: ROOT,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        });
        return out.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    } catch {
        return [];
    }
}

// ── 主流程 ────────────────────────────────────────────────────────────

const rootResult = validatePlugin(ROOT, { tags: readGitTags() });
const runtimeResult = await runRuntimeChecks();
const probes = runNegativeProbes();

const oks = [...rootResult.oks, ...runtimeResult.oks];
const fails = [...rootResult.fails, ...runtimeResult.fails];

for (const probe of probes) {
    if (probe.name.startsWith('阳性对照') || probe.name.startsWith('负向失败原因可识别')) {
        if (probe.ok) oks.push(`结构${probe.name}：符合预期（${probe.detail}）`);
        else fails.push(`结构${probe.name}：不符合预期（${probe.detail}）`);
    } else if (probe.ok) {
        oks.push(`结构负向探针「${probe.name}」返回 FAIL（${probe.detail}）`);
    } else {
        fails.push(`结构负向探针「${probe.name}」未被门禁拒绝：${probe.detail}`);
    }
}

// 合法 tag 形式必须放行（只做内存校验，不创建真实 tag）
{
    const version = rootResult.version;
    const allowed = validatePlugin(ROOT, { tags: ['1.0.5', `dsh-ondra-${version}`] });
    if (allowed.ok) oks.push(`结构正向对照：历史 tag 与 dsh-ondra-${version} 放行`);
    else fails.push(`结构正向对照：合规 tag 形式被误拒：${allowed.fails[0]}`);
}

if (fails.length > 0) {
    console.error(`FAIL dsh 插件门禁：${fails.length} 项不合规 / ${oks.length} 项通过`);
    for (const line of fails) console.error(`  - ${line}`);
    process.exit(1);
}

console.log(`OK dsh 插件门禁通过（${oks.length} 项断言）`);
for (const line of oks) console.log(`  · ${line}`);
process.exit(0);
