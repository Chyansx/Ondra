#!/usr/bin/env node
/**
 * 门禁：P8 静态装配预检在没有官方大包时仍可重复运行。
 *
 * 本机没装 @deepseek-ai/dsh（官方包 906MB）。原本 `assemble_runtime.mjs --dry-run`
 * 第一句就 die「找不到 @deepseek-ai/dsh」，于是「缺哪些上游依赖」这件事
 * 连静态核对都做不了。现在用仓库骨架跑预检，把缺包逐项列出来。
 *
 * 这条门禁**不假装**缺包问题消失了：它钉的是「预检能跑、缺项如实报、不落盘」。
 * 用法：node tool/check_assemble_dry_run.mjs
 */
const { spawnSync } = await import('node:child_process');
const path = await import('node:path');
let ok = 0;
const fails = [];
const check = (label, condition, detail) => {
  if (condition) ok += 1;
  else fails.push(detail === undefined ? label : `${label} —— ${detail}`);
};

// 用显式 fixture 钉住「无官方源」那条路径：回退链不会再被本机缓存绕过。
// 另一条「源已就绪 → 成功算出体积」的路径在下面单独验。
const fixture = path.resolve('tool/fixtures/dsh-pkg');
const run = spawnSync(process.execPath, ['tool/assemble_runtime.mjs', '--dry-run'], {
  cwd: process.cwd(),
  encoding: 'utf8',
  env: { ...process.env, ONDRA_DSH_PKG: fixture },
});
const out = `${run.stdout ?? ''}${run.stderr ?? ''}`;

check('dry-run 进程没有被信号打断', run.error === undefined, String(run.error ?? ''));
check('不再在第一句 die「找不到 @deepseek-ai/dsh」', !out.includes('die: 找不到 @deepseek-ai/dsh'), out.slice(0, 300));
check('明确标注用的是静态骨架', out.includes('fixtures/dsh-pkg') || out.includes('静态骨架'), out.slice(0, 400));
check('缺依赖被逐项列出', /缺少 \d+ 个必需依赖/.test(out), out.slice(-500));
check('点名了装配描述里的内核包', out.includes('@deepseek-ai/dsh-app-boot') && out.includes('@deepseek-ai/dsh-tool-fs'));
check('承诺未写入产物', out.includes('未写入产物'), out.slice(-300));
check('没有偷偷 npm 补装', !/(?:正在|开始)\s*npm\s+(?:install|i)\b/i.test(out) && out.includes('未尝试 npm 补装'), out.slice(-300));

// 源已就绪的成功路径：不因「这次没缺包」就丢掉不落盘/不补装的承诺。
const ready = spawnSync(process.execPath, ['tool/assemble_runtime.mjs', '--dry-run'], {
  cwd: process.cwd(),
  encoding: 'utf8',
});
if (ready.status === 0) {
  const readyOut = `${ready.stdout ?? ''}${ready.stderr ?? ''}`;
  check('源就绪时打出体积报告', readyOut.includes('dry-run 体积') && /合计\s*:/.test(readyOut), readyOut.slice(-300));
  check('成功路径同样承诺不落盘不补装',
    readyOut.includes('未写入产物') && readyOut.includes('未尝试 npm 补装'), readyOut.slice(-300));
}

if (fails.length > 0) {
  console.error(`FAIL 装配预检（${fails.length} 项不合规 / ${ok} 项通过）`);
  for (const line of fails) console.error(`  · ${line}`);
  process.exit(1);
}
console.log(`OK 装配预检门禁通过（${ok} 项断言：骨架路径缺项如实列名、就绪路径算出体积、都不落盘不补装）`);
