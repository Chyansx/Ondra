#!/usr/bin/env node
/**
 * 显式准备与 vendor/dsh 版本匹配的官方 dsh 源（供 assemble_runtime --dry-run 用）。
 *
 * 这是**准备步骤**，不是 dry-run 的一部分：dry-run 承诺「不写入产物、不尝试
 * npm 补装」，所以装包必须由人/脚本显式触发。缓存落在系统临时目录，不写仓库。
 *
 * 用法：node tool/prepare_dsh_source.mjs [--force]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const prov = JSON.parse(
  fs.readFileSync(path.join(REPO, 'vendor', 'dsh', 'PROVENANCE.json'), 'utf8'),
);
const version = prov.upstream_version;
if (typeof version !== 'string' || !/^\d/.test(version)) {
  console.error(`FAIL vendor/dsh/PROVENANCE.json 的 upstream_version 无效：${version}`);
  process.exit(1);
}
const root = path.join(os.tmpdir(), `ondra-dsh-src-${version}`);
const pkg = path.join(root, 'node_modules', '@deepseek-ai', 'dsh');
if (fs.existsSync(path.join(pkg, 'package.json')) && !process.argv.includes('--force')) {
  console.log(`OK 已就绪：${pkg}`);
  console.log(pkg);
  process.exit(0);
}
fs.mkdirSync(root, { recursive: true });
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = spawnSync(npm, [
  'install', '--prefix', root, '--no-audit', '--no-fund', '--ignore-scripts',
  `@deepseek-ai/dsh@${version}`,
], { stdio: 'inherit' });
if (run.status !== 0) {
  console.error(`FAIL npm install @deepseek-ai/dsh@${version} 失败`);
  process.exit(run.status || 1);
}
console.log(`OK 官方 dsh@${version} 已准备：${pkg}`);
console.log(pkg);
