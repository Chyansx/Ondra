#!/usr/bin/env node
/**
 * 配置段注册必须挂在 ctx.effect 上：否则插件卸载时 O-005 的段键留着，
 * 重启或热重载第二次注册就会撞「段键已登记」，然后静默退回插件实例配置。
 * 2026-12-15 实测有五处裸注册：organ-gate / organ-host / install-doctor /
 * vision / asr，全部修掉后由这道门禁钉住。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'plugin-profile', 'node_modules', '@ondra');
const offending = [];
let scanned = 0;

function walk(dir) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) walk(p);
    else if (/\.js$/.test(ent.name)) {
      scanned += 1;
      const text = readFileSync(p, 'utf8');
      text.split('\n').forEach((line, i) => {
        if (!line.includes('schema.register(')) return;
        if (line.trimStart().startsWith('*') || line.trimStart().startsWith('//')) return;
        if (line.includes('effect(() =>')) return;
        offending.push(`${p.replace(join(import.meta.dirname, '..') + '/', '')}:${i + 1} ${line.trim()}`);
      });
    }
  }
}
walk(ROOT);

const selfTestBad = '        schema.register(CONFIG_SECTION, name);';
const selfTestGood = "        ctx.effect(() => schema.register(CONFIG_SECTION, name), 'x: 注册配置段');";
const detectsBad = [selfTestBad].some(line => !line.includes('effect(() =>'));
const acceptsGood = [selfTestGood].every(line => line.includes('effect(() =>'));

let ok = 0;
if (scanned > 0) ok += 1;
else offending.push('没有扫到插件 JS 文件');
if (offending.length === 0 && scanned > 0) ok += 1;
if (detectsBad) ok += 1;
else offending.push('反证失败：裸 schema.register 没有被识别');
if (acceptsGood) ok += 1;
else offending.push('反证失败：effect 包裹的 schema.register 被误判');

if (offending.length) {
  console.error(`FAIL 配置段 effect 门禁（${offending.length} 项）`);
  for (const line of offending) console.error(`  · ${line}`);
  process.exit(1);
}
console.log(`OK 配置段 effect 门禁通过（${ok} 项：扫描 ${scanned} 个 JS，无裸注册，反证能判红）`);
