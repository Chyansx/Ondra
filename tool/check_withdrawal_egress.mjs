#!/usr/bin/env node
/**
 * 撤回出站门禁：被撤回的原话不得再出现在任何模型的 messages/system 里。
 *
 * `projectWithdrawals()` 本身早在仓库里，但 2026-12-13 的端到端测试发现它只挂在
 * Magpie 入口：上层直连 `dsh-llm-pi-ai` 时，会话历史里的原文照样整段发出去。
 * 所以这里同时钉两件事：
 *
 * 1. 投影原语真的按 SHA-256 指纹替换原文、保留无关内容与结构；
 * 2. 记忆内核把投影装在 `llm.adapterStream` 这个最后可修改的边界上，
 *    而不是只依赖某一家 provider 的包装层。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fingerprints, projectWithdrawals } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/dispatch-withdrawals.js';

const original = '兰纸工作坊约定使用紫藤票根。';
const revised = '兰纸工作坊改用青岩票根。';
const allowed = '公开园艺展提供琥珀票根。';
const receipts = [fingerprints([original, revised])];

const request = {
  model: 'fixture',
  messages: [
    { role: 'user', content: original + allowed, source: { kind: 'user', replayState: { hidden: true } } },
    { role: 'assistant', content: [{ type: 'text', text: `先前说法：${revised}` }] },
  ],
  system: { sections: [{ name: 'memory', text: `归档：${original}` }] },
  temperature: 0.2,
};
const projected = projectWithdrawals(request, receipts);
const wire = JSON.stringify(projected);

assert.equal(wire.includes(original), false, '用户原话仍被发出');
assert.equal(wire.includes(revised), false, '更正后的旧文本仍被发出');
assert.ok(wire.includes(allowed), '无关的公开内容被误删');
assert.ok(wire.includes('［已忘记］'), '撤回位置没有可读的替换标记');
assert.equal(projected.temperature, 0.2, '非正文参数不该被投影改动');
assert.equal(projected.messages[0].source.replayState, undefined, '重放态会绕过撤回，必须去掉');
assert.equal(projectWithdrawals(projected, receipts).messages[0].content, projected.messages[0].content, '投影必须幂等');

const indexSrc = readFileSync(
  fileURLToPath(new URL('../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/index.js', import.meta.url)),
  'utf8',
);
assert.ok(indexSrc.includes("ctx.inject(['llm'], install)"), '记忆内核没有等 llm 就绪后安装投影');
assert.ok(indexSrc.includes('llm.adapterStream = intercept'), '投影没有装在 adapterStream 出站边界');
assert.ok(indexSrc.includes('repository.projectModelRequest(request)'), '出站边界没有调用撤回投影');

console.log('OK 撤回出站门禁通过（9 项断言：正文/系统投影 · 无关内容保留 · 重放态剥离 · 幂等 · adapterStream 真接线）');
