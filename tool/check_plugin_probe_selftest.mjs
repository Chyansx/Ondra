#!/usr/bin/env node
/**
 * 插件探针的反证：塞一个「有实体、能导入、但 apply 不注册」的假插件，探针必须判红。
 * 这道门禁证明 23 道新探针不是永远输出 OK 的橡皮图章。
 */
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { probePlugin } from './plugin_probe.mjs';

const root = mkdtempSync(join(tmpdir(), 'ondra-plugin-probe-selftest-'));
try {
  const pkg = join(root, 'plugin-profile', 'node_modules', '@ondra', 'cordis-plugin-ondra-fake-probe', 'lib');
  mkdirSync(pkg, { recursive: true });
  writeFileSync(join(pkg, '..', 'package.json'), JSON.stringify({
    name: '@ondra/cordis-plugin-ondra-fake-probe',
    main: 'lib/index.js',
  }));
  const source = [
    "// 故意的错：这个插件有完整实体、能导入、导出名正确，但 apply 什么都不注册。",
    "export const name = 'ondra-fake-probe';",
    'export function apply() { return undefined; }',
    '// 下面只是把文件垫到探针的长度门槛，不提供任何注册动作。',
    'export const padding = ' + JSON.stringify('x'.repeat(180)) + ';',
  ].join('\n');
  writeFileSync(join(pkg, 'index.js'), source);
  writeFileSync(join(root, 'plugin-profile', 'cordis.patch.yml'),
    "plugins:\n  - id: ondra-fake-probe\n    name: '@ondra/cordis-plugin-ondra-fake-probe'\n");

  const passed = await probePlugin('ondra-fake-probe', { root });
  assert.equal(passed, false, '缺注册动作的假插件被探针误判为通过');
  console.log('OK 插件探针反证通过：缺注册动作的假插件被正确判红');
} finally {
  rmSync(root, { recursive: true, force: true });
}
