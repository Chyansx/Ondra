#!/usr/bin/env node
/**
 * 构建 Ondra-web 浏览器扩展：
 * 1. 版本从根 pubspec.yaml 派生，写进三份 manifest / package.json / CHANGELOG 顶节；
 * 2. shared/persona/ondra-persona.json 同步进扩展，避免人格两套口径；
 * 3. 可选调用 Flutter 构建 web 产物，作为新标签页的「完整空谷界面」；
 * 4. 产出 Chromium zip + crx、Firefox xpi、Safari zip。
 *
 * 只用 Node 标准库与系统 zip / Chrome / xcrun，不引 npm 依赖。
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const EXT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(EXT, '..');
const DIST = join(EXT, 'dist');
const args = new Set(process.argv.slice(2));
const wantFlutter = args.has('--flutter');
const wantPackage = args.has('--package');

function run(command, argv, options = {}) {
  const result = spawnSync(command, argv, { stdio: options.quiet ? 'pipe' : 'inherit', encoding: 'utf8', ...options });
  if (result.status !== 0) {
    throw new Error(`${command} ${argv.join(' ')} 失败（exit ${result.status}）${result.stderr ? `\n${result.stderr}` : ''}`);
  }
  return result.stdout ?? '';
}

function versionFromPubspec() {
  const pubspec = readFileSync(join(ROOT, 'pubspec.yaml'), 'utf8');
  const match = /^version:\s*([^\s+#]+)(?:\+(\d+))?\s*$/m.exec(pubspec);
  if (!match) throw new Error('pubspec.yaml 缺少 version');
  return { version: match[1], build: match[2] ?? '' };
}

function writeVersion(version) {
  for (const manifest of ['manifest.chromium.json', 'manifest.firefox.json', 'manifest.safari.json']) {
    const path = join(EXT, manifest);
    const json = JSON.parse(readFileSync(path, 'utf8'));
    json.version = version;
    writeFileSync(path, `${JSON.stringify(json, null, 2)}\n`);
  }
  const pkgPath = join(EXT, 'package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  pkg.version = version;
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  const changelogPath = join(EXT, 'CHANGELOG.md');
  let changelog = readFileSync(changelogPath, 'utf8');
  if (/^##\s+/m.test(changelog) && !new RegExp(`^##\\s+${version.replace(/\./g, '\\.')}\\b`, 'm').test(changelog)) {
    throw new Error(`web-extension/CHANGELOG.md 顶节不是 ${version}`);
  }
  changelog = changelog.replace(/^(##\s+)([^\s（(]+)/m, `$1${version}`);
  writeFileSync(changelogPath, changelog);
}

function syncPersona() {
  const source = join(ROOT, 'shared', 'persona', 'ondra-persona.json');
  const data = JSON.parse(readFileSync(source, 'utf8'));
  mkdirSync(join(EXT, 'shared'), { recursive: true });
  copyFileSync(source, join(EXT, 'shared', 'persona.json'));
  const module = `// 由 shared/persona/ondra-persona.json 生成；改人格请改共享真源后重跑构建。\nexport default ${JSON.stringify(data, null, 2)};\n`;
  writeFileSync(join(EXT, 'lib', 'persona-data.js'), module);
}

function copyTree(from, to) {
  cpSync(from, to, { recursive: true });
}

function stage(target) {
  const dir = join(DIST, `stage-${target}`, `Ondra-web`);
  rmSync(join(DIST, `stage-${target}`), { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const common = ['background.js', 'lib', 'sidepanel', 'newtab', 'options', 'icons', '_locales', 'README.md', 'CHANGELOG.md', 'package.json', 'shared'];
  for (const item of common) {
    const src = join(EXT, item);
    if (existsSync(src)) copyTree(src, join(dir, item));
  }
  copyFileSync(join(EXT, `manifest.${target}.json`), join(dir, 'manifest.json'));
  return dir;
}

function zipDir(dir, out) {
  rmSync(out, { force: true });
  // zip 在目录内打包，保证 manifest.json 位于压缩包根。
  run('zip', ['-qr', out, '.'], { cwd: dir });
}

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  const which = spawnSync('bash', ['-lc', 'command -v google-chrome || command -v chromium || true'], { encoding: 'utf8' });
  return which.stdout.trim() || '';
}

function chromiumCrx(chromiumDir, out) {
  const chrome = findChrome();
  if (!chrome) {
    throw new Error('未找到 Chrome/Chromium，无法生成 CRX；请安装 Chrome 或设置 CHROME_BIN');
  }
  const parent = join(DIST, 'crx');
  rmSync(parent, { recursive: true, force: true });
  mkdirSync(parent, { recursive: true });
  const src = join(parent, 'Ondra-web');
  cpSync(chromiumDir, src, { recursive: true });
  const profile = join(parent, 'chrome-profile');
  const result = spawnSync(
    chrome,
    [
      '--headless=new',
      `--user-data-dir=${profile}`,
      `--pack-extension=${src}`,
      '--no-message-box',
    ],
    { encoding: 'utf8' },
  );
  const produced = `${src}.crx`;
  if (!existsSync(produced) || statSync(produced).size === 0) {
    throw new Error(`Chrome 打包 CRX 失败：${result.stderr || result.stdout || '未生成文件'}`);
  }
  copyFileSync(produced, out);
  rmSync(parent, { recursive: true, force: true });
}

function safariProject(safariDir) {
  if (process.platform !== 'darwin') return;
  const projectDir = join(DIST, 'safari-project');
  rmSync(projectDir, { recursive: true, force: true });
  mkdirSync(projectDir, { recursive: true });
  const result = spawnSync(
    'xcrun',
    [
      'safari-web-extension-converter',
      safariDir,
      '--project-location',
      projectDir,
      '--app-name',
      'Ondra Web',
      '--bundle-identifier',
      'com.ntars.ondra.web',
      '--no-open',
      '--no-prompt',
    ],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) {
    console.warn(`Safari 工程生成跳过：${(result.stderr || result.stdout || '').trim().split('\n').slice(-2).join(' ')}`);
  }
}

function flutterWeb() {
  const flutter = process.env.FLUTTER_BIN || join(process.env.HOME || '', '.local', 'flutter-3.50.0', 'bin', 'flutter');
  const command = existsSync(flutter) ? flutter : 'flutter';
  const built = join(ROOT, 'build', 'web');
  if (wantFlutter || !existsSync(join(EXT, 'newtab', 'flutter', 'index.html'))) {
    console.log('构建 Flutter Web（完整新标签页）…');
    run(command, ['build', 'web', '--release', '--base-href=/newtab/flutter/'], { cwd: ROOT });
  }
  if (existsSync(built)) {
    rmSync(join(EXT, 'newtab', 'flutter'), { recursive: true, force: true });
    copyTree(built, join(EXT, 'newtab', 'flutter'));
  }
}

function packageAll(version) {
  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });
  const chromiumDir = stage('chromium');
  const firefoxDir = stage('firefox');
  const safariDir = stage('safari');
  const zip = join(DIST, `Ondra-web-${version}.zip`);
  const xpi = join(DIST, `Ondra-web-${version}.xpi`);
  const crx = join(DIST, `Ondra-web-${version}.crx`);
  const safariZip = join(DIST, `Ondra-web-${version}-safari.zip`);
  zipDir(chromiumDir, zip);
  zipDir(firefoxDir, xpi);
  zipDir(safariDir, safariZip);
  chromiumCrx(chromiumDir, crx);
  safariProject(safariDir);
  console.log(`已产出：${relative(ROOT, zip)} / ${relative(ROOT, xpi)} / ${relative(ROOT, crx)} / ${relative(ROOT, safariZip)}`);
}

const { version } = versionFromPubspec();
writeVersion(version);
syncPersona();
flutterWeb();
if (wantPackage) packageAll(version);
console.log(`Ondra-web 构建完成，版本 ${version}`);
