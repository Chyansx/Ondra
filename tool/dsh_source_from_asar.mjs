#!/usr/bin/env node
/**
 * 从本机 Electron app.asar 抽取官方 @deepseek-ai/dsh 源，供装配预检使用。
 *
 * 背景：干净机器没有 `npm i -g @deepseek-ai/dsh`，`assemble_runtime.mjs --dry-run`
 * 只能回退静态骨架，版本对不上就报红（§17.10 红项 R-2）。宿主应用的 app.asar
 * 里带着完整的官方 dsh 安装（本机实测 0.2.2-rc.5，含全部 node_modules），
 * 这是本机已有的合法源，不需要联网。
 *
 * 用法：
 *   node tool/dsh_source_from_asar.mjs [--full]
 *   ONDRA_DSH_ASAR=/path/to/app.asar node tool/dsh_source_from_asar.mjs
 *
 * 输出：抽取后的目录（dsh 包根，直接可当 ONDRA_DSH_PKG 用）。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_ASAR = '/Applications/DeepSeek Harness.app/Contents/Resources/app.asar';
const ASAR = process.env.ONDRA_DSH_ASAR || DEFAULT_ASAR;
const OUT = process.env.ONDRA_DSH_PKG_OUT || path.join(os.tmpdir(), 'ondra-dsh-from-asar');
// 完整安装：包本体 + 它依赖的 337 个上游包（app.asar 里装在同级 dsh/node_modules）。
const FULL = process.argv.includes('--full');

function die(msg) {
  console.error(`FAIL ${msg}`);
  process.exit(1);
}

function headerOf(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(16);
    if (fs.readSync(fd, head, 0, 16, 0) !== 16) die(`asar header 太短：${file}`);
    // asar pickle: [pickleSize][headerSize][jsonSize][json...]
    const jsonSize = head.readUInt32LE(12);
    if (jsonSize <= 0 || jsonSize > 64 * 1024 * 1024) die(`asar header 长度异常：${jsonSize}`);
    const json = Buffer.alloc(jsonSize);
    fs.readSync(fd, json, 0, jsonSize, 16);
    return { fd, dataStart: 16 + jsonSize, tree: JSON.parse(json.toString('utf8')) };
  } catch (error) {
    fs.closeSync(fd);
    die(`解析 asar header：${error instanceof Error ? error.message : String(error)}`);
  }
}

const { fd, dataStart, tree } = headerOf(ASAR);
// 目标节点：app.asar 内的 dsh/node_modules/@deepseek-ai/dsh（官方包）。
let node = tree?.files?.dsh;
if (!node) die(`asar 内没有 dsh 安装：${ASAR}`);
const pkgNode = node.files?.node_modules?.files?.['@deepseek-ai']?.files?.dsh;
if (!pkgNode) die(`asar 内没有 dsh/node_modules/@deepseek-ai/dsh：${ASAR}`);

const pkgFile = pkgNode.files?.['package.json'];
if (!pkgFile?.offset) die('asar 内 dsh 包缺 package.json');
const pkgBuf = Buffer.alloc(pkgFile.size);
fs.readSync(fd, pkgBuf, 0, pkgFile.size, dataStart + Number(pkgFile.offset));
const pkg = JSON.parse(pkgBuf.toString('utf8'));

let extracted = 0;
let bytes = 0;
const UNPACKED = `${ASAR}.unpacked`;
function walk(dir, files, rel = '') {
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, entry] of Object.entries(files || {})) {
    const target = path.join(dir, name);
    const relPath = rel === '' ? name : `${rel}/${name}`;
    // 原生模块与带 `.node`/可执行位的文件在 asar 里只有条目，实体在
    // app.asar.unpacked 下。不复制它们，依赖预检会把这些包误报成「缺包」。
    if (entry.unpacked) {
      const src = path.join(UNPACKED, relPath);
      if (fs.existsSync(src)) {
        fs.cpSync(src, target, { recursive: true, force: true });
        extracted += 1;
        continue;
      }
    }
    if (entry.link !== undefined) {
      // asar 软链：目标相对 asar 根（例如 ../lib/...），落到抽取根目录。
      const linkTarget = path.resolve(path.dirname(dir), entry.link);
      fs.symlinkSync(path.relative(path.dirname(target), linkTarget), target);
      continue;
    }
    if (entry.files) {
      walk(target, entry.files, relPath);
      continue;
    }
    if (entry.offset === undefined) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const out = fs.openSync(target, 'w');
    try {
      const buf = Buffer.alloc(entry.size);
      fs.readSync(fd, buf, 0, entry.size, dataStart + Number(entry.offset));
      fs.writeSync(out, buf, 0, entry.size);
    } finally {
      fs.closeSync(out);
    }
    extracted += 1;
    bytes += entry.size;
  }
}
try {
  // rel 从 asar 根的路径算起（asar 内是 dsh/...），unpacked 实体路径才能对上。
  walk(OUT, node.files, 'dsh');
} finally {
  fs.closeSync(fd);
}
const result = FULL
  ? path.join(OUT, 'node_modules', '@deepseek-ai', 'dsh')
  : OUT;
console.log(`OK 从 asar 抽取官方 dsh：${pkg.version} → ${result}（${extracted} 文件 / ${(bytes / 1024 / 1024).toFixed(1)} MB）`);
console.log(result);
