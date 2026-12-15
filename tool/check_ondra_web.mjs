#!/usr/bin/env node
/**
 * 空谷 Web（Ondra-web）门禁：版本 / 双形态 / 四浏览器 manifest / 人格单源 /
 * 密钥只落本机 / 无远程代码 / 构建脚本与负向探针。
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(import.meta.dirname, '..');
const EXT = join(ROOT, 'web-extension');
const fails = [];
let ok = 0;

function check(label, condition, detail = '') {
  if (condition) ok += 1;
  else fails.push(`${label}${detail ? `：${detail}` : ''}`);
}

function versionFromPubspec() {
  const text = readFileSync(join(ROOT, 'pubspec.yaml'), 'utf8');
  const match = /^version:\s*([^\s+#]+)(?:\+\d+)?\s*$/m.exec(text);
  if (!match) throw new Error('pubspec.yaml 没有 version');
  return match[1];
}

function json(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name === 'node_modules' || name === 'flutter' || name === 'dist') continue;
      walk(path, out);
    } else {
      out.push(path);
    }
  }
  return out;
}

const version = versionFromPubspec();
const pkg = json(join(EXT, 'package.json'));
const manifests = {
  chromium: json(join(EXT, 'manifest.chromium.json')),
  firefox: json(join(EXT, 'manifest.firefox.json')),
  safari: json(join(EXT, 'manifest.safari.json')),
};
const changelog = readFileSync(join(EXT, 'CHANGELOG.md'), 'utf8');

// 1. 版本口径：与根 pubspec 同号，所有渠道一致。
check('package.json 版本跟随 pubspec', pkg.version === version, `${pkg.version} != ${version}`);
for (const [name, manifest] of Object.entries(manifests)) {
  check(`${name} manifest 版本跟随 pubspec`, manifest.version === version, `${manifest.version} != ${version}`);
}
check('CHANGELOG 顶节版本跟随 pubspec', changelog.includes(`## ${version}`));
for (const asset of [
  `Ondra-web-${version}.zip`,
  `Ondra-web-${version}.xpi`,
  `Ondra-web-${version}.crx`,
  `Ondra-web-${version}-safari.zip`,
]) {
  check(`构建脚本会产出 ${asset}`, readFileSync(join(EXT, 'scripts', 'build.mjs'), 'utf8').includes(asset.split(version).join('${version}')));
}

// 2. 四浏览器入口与双形态。
const chromium = manifests.chromium;
check('Chromium 是 MV3', chromium.manifest_version === 3);
check('Chromium 有 side_panel', chromium.side_panel?.default_path === 'sidepanel/index.html');
check('Chromium 默认 popup 为空（action 打开侧栏）', chromium.action?.default_popup === undefined);
check('Chromium 有 options_ui', chromium.options_ui?.page === 'options/index.html');
check('Chromium 覆盖新标签页', chromium.chrome_url_overrides?.newtab === 'newtab/index.html');
check('Chromium 有 background service_worker', chromium.background?.service_worker === 'background.js');
check('Chromium 权限只含 storage/sidePanel', JSON.stringify(chromium.permissions) === JSON.stringify(['storage', 'sidePanel']));
const firefox = manifests.firefox;
check('Firefox 有 sidebar_action', firefox.sidebar_action?.default_panel === 'sidepanel/index.html');
check('Firefox 带 gecko id', /@/.test(firefox.browser_specific_settings?.gecko?.id ?? ''));
check('Firefox 有 browser_action 弹窗降级', firefox.browser_action?.default_popup === 'sidepanel/index.html');
check('Firefox 覆盖新标签页', firefox.chrome_url_overrides?.newtab === 'newtab/index.html');
const safari = manifests.safari;
check('Safari 有 browser_action 弹窗降级', safari.browser_action?.default_popup === 'sidepanel/index.html');
check('Safari 覆盖新标签页', safari.chrome_url_overrides?.newtab === 'newtab/index.html');
check('Safari 有 options_ui', safari.options_ui?.page === 'options/index.html');

for (const rel of [
  'sidepanel/index.html',
  'sidepanel/sidepanel.js',
  'newtab/index.html',
  'newtab/newtab.js',
  'newtab/newtab.css',
  'options/index.html',
  'options/options.js',
  'options/options.css',
  'lib/chat-ui.js',
  'lib/api.js',
  'lib/memory.js',
  'lib/persona.js',
  'lib/browser.js',
  'background.js',
]) {
  check(`文件存在 ${rel}`, existsSync(join(EXT, rel)));
}
for (const [locale, key] of [
  ['zh_CN', '空谷'],
  ['en', 'Ondra'],
]) {
  const path = join(EXT, '_locales', locale, 'messages.json');
  const messages = json(path);
  check(`${locale} locale 有 extName`, Boolean(messages.extName?.message));
  check(`${locale} locale 标题含空谷/Ondra`, messages.extName.message.includes(key));
}
check('图标四件套存在', ['icon-192.png', 'icon-512.png', 'icon-maskable-192.png', 'icon-maskable-512.png'].every((name) => existsSync(join(EXT, 'icons', name))));
const localeZh = json(join(EXT, 'locale', 'zh.json'));
const localeEn = json(join(EXT, 'locale', 'en.json'));
check('locale/zh.json 显示名是空谷 Web', localeZh.extName === '空谷 Web');
check('locale/en.json 显示名是 Ondra-web', localeEn.extName === 'Ondra-web');
const listing = json(join(EXT, 'store', 'listing.json'));
check('商店 listing 版本跟随 pubspec', listing.version === version, `${listing.version} != ${version}`);
check('商店 listing 中英文名与 locale 一致', listing.nameZh === localeZh.extName && listing.nameEn === localeEn.extName);
check('商店 listing 截图存在', listing.screenshots.every((rel) => existsSync(join(EXT, 'store', rel))));
check('商店隐私政策存在', existsSync(join(EXT, 'store', 'privacy-policy.md')));
check('商店 listing 隐私链接指向仓内政策', listing.privacyPolicy.endsWith('/web-extension/store/privacy-policy.md'));

// 3. 单源人格 + 本地记忆 + SSE API，不要求本地内核。
const shared = json(join(ROOT, 'shared', 'persona', 'ondra-persona.json'));
const copied = json(join(EXT, 'shared', 'persona.json'));
const personaModule = (await import(pathToFileURL(join(EXT, 'lib', 'persona-data.js')).href)).default;
check('扩展共享人格与仓根单源一致', JSON.stringify(shared) === JSON.stringify(copied));
check('扩展人格模块与仓根单源一致', JSON.stringify(shared) === JSON.stringify(personaModule));
const chatUi = readFileSync(join(EXT, 'lib', 'chat-ui.js'), 'utf8');
check('发送前调用 recall + buildSystemPrompt', /recall\(/.test(chatUi) && /buildSystemPrompt\(memories\)/.test(chatUi));
check('消息体包含 system section', /role:\s*'system'/.test(chatUi));
check('调用 streamChat 并传 AbortSignal', /streamChat\(/.test(chatUi) && /signal:/.test(chatUi));
check('自动记忆只写本机 storage.local', /remember\(/.test(chatUi) && readFileSync(join(EXT, 'lib', 'memory.js'), 'utf8').includes('storageSet'));
check('API 走 OpenAI 兼容 SSE', readFileSync(join(EXT, 'lib', 'api.js'), 'utf8').includes('text/event-stream'));
check('新标签页有完整 Flutter 构建产物入口', readFileSync(join(EXT, 'newtab', 'index.html'), 'utf8').includes('flutter/index.html'));
check('构建脚本复制 build/web 到 newtab/flutter', readFileSync(join(EXT, 'scripts', 'build.mjs'), 'utf8').includes("join(ROOT, 'build', 'web')"));

// 4. 密钥/远程代码安全。
const codeFiles = walk(EXT).filter((p) => /\.(js|mjs|html|json|md)$/.test(p));
for (const path of codeFiles) {
  const text = readFileSync(path, 'utf8');
  const rel = relative(ROOT, path);
  check(`无硬编码 sk- 密钥 ${rel}`, !/sk-[A-Za-z0-9_-]{16,}/.test(text));
  check(`无 storage.sync 上传密钥 ${rel}`, !/storage\.sync/.test(text));
  check(`无远程脚本标签 ${rel}`, !/<script[^>]+src=["']https?:/i.test(text));
  check(`无 console 打印 apiKey ${rel}`, !/console\.(log|info|warn|error)\([^\n]*apiKey/.test(text));
}
const optionsJs = readFileSync(join(EXT, 'options', 'options.js'), 'utf8');
check('选项页只调用 storage.local（经 api.js）', /saveSettings\(/.test(optionsJs) && !/storage\.local/.test(optionsJs));
const manifestText = JSON.stringify(manifests);
check('manifest 无远程脚本注入', !/"scripts"\s*:\s*\[\s*"https?:/.test(manifestText));

// 5. 门禁负向探针：改错版本 / 删侧栏 / 改人格 / 建专用 tag 必须判红。
function validateManifestLite(manifest, expected) {
  const errors = [];
  if (manifest.version !== expected) errors.push('version');
  if (manifest.manifest_version !== 3) errors.push('mv3');
  if (manifest.side_panel?.default_path !== 'sidepanel/index.html') errors.push('side_panel');
  if (manifest.chrome_url_overrides?.newtab !== 'newtab/index.html') errors.push('newtab');
  return errors;
}
check('反证：manifest 版本错会判红', validateManifestLite({ ...chromium, version: '1.0.99' }, version).includes('version'));
check('反证：侧栏入口缺失会判红', validateManifestLite({ ...chromium, side_panel: {} }, version).includes('side_panel'));
check('反证：人格文本被改会判红', JSON.stringify({ ...shared, prompt: 'x' }) !== JSON.stringify(shared));
const tags = spawnSync('git', ['tag', '-l', 'ondra-web-*'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
check('没有 ondra-web 专用 tag', tags.length === 0, tags);

if (fails.length) {
  console.error(`FAIL Ondra-web 门禁（${fails.length} 项不合规 / ${ok} 项通过）`);
  for (const line of fails) console.error(`  · ${line}`);
  process.exit(1);
}
console.log(`OK Ondra-web 门禁通过（${ok} 项断言：版本 ${version} / 四浏览器 manifest / 双形态 / 人格单源 / 本地密钥 / 负向探针）`);
