#!/usr/bin/env node
/**
 * 必需依赖可见性门禁：只给「配置 schema」这类缺了就会静默坏掉的依赖加硬 inject。
 *
 * 背景（2026-12-13）：cordis 的 `ctx.get(name)` 默认 strict，排除仍在 LOADING 的
 * provider fiber。于是「provider 在装配表里排在前面」并不足以让兄弟插件在 apply
 * 期读到它：只有 `inject` 建立的父子关系才会让 provider 先 ACTIVE。此前 67 个
 * 插件都在 apply 期同步取 `ondra-config-schema` 却没声明 inject，配置被静默丢掉，
 * 真实启动 stderr 会打印 `tts-gate 装载期配置：schema 缺席`。
 *
 * 但**不能**把所有 `ctx.get()` 都升级成硬 inject：大多数服务是可选降级点。曾经
 * 一次性补了 234 条边，把 `ondra-emotion-express -> ondra-emotion`、
 * `ondra-memory-vector -> ondra-store-json` 这种「缺席也能跑」的软依赖变成硬等待，
 * 结果 20 个插件永远 pending，主动开口与消息投递全部超时。门禁因此只强制
 * `REQUIRED` 白名单里的依赖；其余取值保持软取，缺席时由插件自己降级。
 *
 * 本门禁只取每个包的 **主入口**（package.json.main）做 apply 体分析；`magpie/user-api`
 * 这类子路径插件不算进父包，避免把运行时回调误判为 apply 期依赖。对主入口里的
 * `() => ctx.get(...)` / `key => ctx.get(...)` 取值函数也先剔除：它们是运行期软取，
 * 不需要硬 inject。 provider 行若被 disabled，则跳过（插件本来就不该被硬依赖）。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const PROFILE = join(ROOT, 'plugin-profile');
const PATCH = join(PROFILE, 'cordis.patch.yml');
const PLUGINS = join(PROFILE, 'node_modules', '@ondra');

let ok = 0;
const fails = [];
const check = (label, condition, detail) => {
  if (condition) {
    ok += 1;
    return;
  }
  fails.push(detail === undefined ? label : `${label} —— ${detail}`);
};

const patch = readFileSync(PATCH, 'utf8');
const rowMatches = [...patch.matchAll(/^\s*- id:\s*(\S+)\s*\n\s*name:\s*'([^']+)'/gm)];
const nextStart = patch.indexOf('\n    - id: ', rowMatches[0].index + 1);
const firstEnd = nextStart < 0 ? patch.length : nextStart;
let prevEnd = firstEnd;
const rows = rowMatches.map((m, i) => {
  const rowStart = m.index;
  const rowEnd = i === rowMatches.length - 1 ? patch.length : prevEnd;
  if (i < rowMatches.length - 1) {
    const nxt = patch.indexOf('\n    - id: ', rowMatches[i + 1].index + 1);
    prevEnd = nxt < 0 ? patch.length : nxt;
  }
  const block = patch.slice(rowStart, rowEnd);
  return {
    id: m[1],
    pkg: m[2],
    disabled: /^\s*disabled:\s*true\s*$/m.test(block),
    inject: new Set([...block.matchAll(/^\s{8}- ([^\s#]+)/gm)].map(x => x[1])),
  };
});
check('装配表解析出插件行', rows.length >= 100, `实际 ${rows.length} 行`);

function jsFiles(dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...jsFiles(p));
    else if (/\.(?:js|mjs)$/.test(ent.name)) out.push(p);
  }
  return out;
}

function applyBody(text) {
  const m = /export (?:async )?function apply\s*\(/.exec(text);
  if (!m) return '';
  const start = text.indexOf('{', m.index + m[0].length);
  if (start < 0) return '';
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return text.slice(start);
}

const KEY = `[A-Za-z0-9_'"-]+`;
const getRe = new RegExp(`\\bctx\\??\\.get\\??\\(\\s*(${KEY})\\s*\\)`, 'g');
const provideRe = new RegExp(`\\bprovide\\(\\s*(${KEY})\\s*,`, 'g');
const arrowGetRe = new RegExp(`(?:\\([^)]*\\)|[A-Za-z0-9_]+)\\s*=>\\s*ctx\\??\\.get\\??\\(\\s*${KEY}\\s*\\)`, 'g');
const constRe = /(?:export\s+)?const\s+([A-Z0-9_]+)\s*=\s*['"]([^'"]+)['"]/g;

const REQUIRED = new Set(['ondra-config-schema']);
const gets = new Map();
const provides = new Map();
for (const ent of readdirSync(PLUGINS, { withFileTypes: true })) {
  if (!ent.isDirectory()) continue;
  const dir = join(PLUGINS, ent.name);
  const files = jsFiles(dir);
  const all = files.map(f => readFileSync(f, 'utf8')).join('\n');
  const constants = new Map([...all.matchAll(constRe)].map(m => [m[1], m[2]]));
  const resolve = token => {
    const raw = token.replace(/^['"]|['"]$/g, '');
    return constants.get(raw) ?? raw;
  };
  const pkg = `@ondra/${ent.name}`;
  provides.set(pkg, new Set([...all.matchAll(provideRe)].map(m => resolve(m[1]))));

  const pkgJsonPath = join(dir, 'package.json');
  let mainRel = 'lib/index.js';
  try {
    const parsed = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
    if (typeof parsed.main === 'string') mainRel = parsed.main;
  } catch { /* 缺 package.json 时退回默认入口 */ }
  const mainPath = join(dir, mainRel);
  let mainText = '';
  try {
    mainText = statSync(mainPath).isFile() ? readFileSync(mainPath, 'utf8') : '';
  } catch { /* 主入口缺失只让该项自然为 0 边 */ }
  const body = applyBody(mainText).replace(arrowGetRe, '');
  gets.set(pkg, new Set([...body.matchAll(getRe)].map(m => resolve(m[1]))));
}

const keyToRow = new Map();
for (const row of rows) {
  for (const key of provides.get(row.pkg) ?? []) {
    if (!keyToRow.has(key)) keyToRow.set(key, row);
  }
}

const gaps = [];
for (const row of rows) {
  for (const key of gets.get(row.pkg) ?? []) {
    if (!REQUIRED.has(key)) continue;
    const provider = keyToRow.get(key);
    if (!provider || provider.id === row.id || provider.disabled) continue;
    if (row.inject.has(provider.id)) continue;
    gaps.push(`${row.id} 取必需服务 ${key}，但 provider ${provider.id} 未在 inject 中`);
  }
}
check('apply 期必需服务均已声明 inject', gaps.length === 0,
  gaps.length === 0 ? undefined : `\n  ${gaps.slice(0, 12).join('\n  ')}${gaps.length > 12 ? `\n  …另 ${gaps.length - 12} 项` : ''}`);

// 硬 inject 只能指向装配表里真实存在且未禁用的行；否则消费方会永久 pending。
const badTargets = [];
for (const row of rows) {
  for (const target of row.inject) {
    const provider = rows.find(r => r.id === target);
    if (!provider) badTargets.push(`${row.id} inject 了不存在的 provider ${target}`);
    else if (provider.disabled && !row.disabled) {
      badTargets.push(`${row.id} 仍在运行，却 inject 了已禁用的 ${target}`);
    }
  }
}
check('inject 目标均存在且未禁用', badTargets.length === 0,
  badTargets.length === 0 ? undefined : `\n  ${badTargets.slice(0, 12).join('\n  ')}`);

// 顺手钉住依赖图无环：inject 一多最容易把原本可降级的链变成装载死循环。
const ids = new Set(rows.map(r => r.id));
const graph = new Map(rows.map(r => [r.id, [...r.inject].filter(x => ids.has(x))]));
const color = new Map();
const cycles = [];
function dfs(node, stack) {
  color.set(node, 1);
  stack.push(node);
  for (const next of graph.get(node) ?? []) {
    if (color.get(next) === 1) cycles.push([...stack.slice(stack.indexOf(next)), next].join(' → '));
    else if (!color.has(next)) dfs(next, stack);
  }
  stack.pop();
  color.set(node, 2);
}
for (const id of ids) if (!color.has(id)) dfs(id, []);
check('inject 依赖图无环', cycles.length === 0, cycles.slice(0, 3).join(' / '));

if (fails.length > 0) {
  console.error(`FAIL 必需依赖可见性门禁（${fails.length} 项不合规 / ${ok} 项通过）`);
  for (const line of fails) console.error(`  · ${line}`);
  process.exit(1);
}
console.log(`OK 必需依赖可见性门禁通过（${ok} 项断言：必需服务已声明 inject，inject 目标有效，依赖图无环）`);
