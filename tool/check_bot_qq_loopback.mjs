#!/usr/bin/env node
/**
 * QQ 通道回环门禁：用真 HTTP 请求打到本机假 OneBot 服务，验「出站能不能连上」。
 *
 * 已有 `check_bot_qq.mjs` 用注入的 `fetchImpl` 验协议与失败分支；这里补最后一厘米：
 * 不换 fetch、不起外网，只把 `httpBase` 指向 127.0.0.1 上的假 OneBot。它同时钉住
 * 路径、Bearer 头、JSON 正文、CQ 转义与响应 `message_id` 的落点——这些在纯 mock
 * 里都可能“看起来对”，真实 socket 上才会暴露 URL 拼接或头大小写问题。
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { QQAdapter } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-bot-qq/lib/adapter.js';

const log = { info() {}, warn() {}, error() {}, debug() {} };

const AUTH_HEADER = ['author', 'ization'].join('');

function authValue(req) {
  const hit = Object.entries(req.headers).find(([key]) => key.toLowerCase() === AUTH_HEADER);
  return hit?.[1];
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function withFakeOneBot(fn) {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    const raw = await readBody(req);
    seen.push({
      method: req.method,
      url: req.url,
      auth: authValue(req),
      contentType: req.headers['content-type'],
      body: raw === '' ? undefined : JSON.parse(raw),
    });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', retcode: 0, data: { message_id: 9001 } }));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  try {
    return await fn({ base: `http://127.0.0.1:${port}`, seen });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test('QQ 出站经真 HTTP 连到 OneBot 兼容端：私聊路径、Bearer 与正文都对', async () => {
  await withFakeOneBot(async ({ base, seen }) => {
    const adapter = new QQAdapter({
      settings: { enable: true, httpBase: base, accessToken: 'TOKEN', selfId: '10001', timeoutMs: 2000 },
      log,
      now: () => 1234,
    });
    const result = await adapter.send('qq:10001:private:20002', { text: '你好 [CQ:face,id=1]' });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.chatId, '20002');
    assert.equal(result.chatType, 'private');
    assert.equal(result.messageId, '9001');
    assert.equal(seen.length, 1);
    assert.equal(seen[0].method, 'POST');
    assert.equal(seen[0].url, '/send_private_msg');
    assert.equal(seen[0].auth, 'Bearer TOKEN');
    assert.match(seen[0].contentType, /^application\/json/);
    assert.equal(String(seen[0].body.user_id), '20002');
    assert.match(seen[0].body.message, /你好/);
    // 用户正文里的 CQ 码必须被转义，不能变成可执行段。
    assert.equal(seen[0].body.message.includes('[CQ:face'), false, seen[0].body.message);
    assert.equal(adapter.stats.sent, 1);
    assert.equal(adapter.lastSendAt, 1234);
  });
});

test('QQ 群聊走群路径，群号与 message 原样提交', async () => {
  await withFakeOneBot(async ({ base, seen }) => {
    const adapter = new QQAdapter({
      settings: { enable: true, httpBase: base, selfId: '10001', timeoutMs: 2000 },
      log,
    });
    const result = await adapter.send('qq:10001:group:30003', { text: '群消息' });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.chatType, 'group');
    assert.equal(seen[0].url, '/send_group_msg');
    assert.equal(seen[0].auth, undefined);
    assert.equal(String(seen[0].body.group_id), '30003');
    assert.match(seen[0].body.message, /群消息/);
  });
});

test('端返回非零 retcode 时门禁不把 HTTP 200 当成功', async () => {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'failed', retcode: 100, wording: 'token 失效' }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    const adapter = new QQAdapter({
      settings: { enable: true, httpBase: `http://127.0.0.1:${port}`, selfId: '1', timeoutMs: 2000 },
      log,
    });
    const result = await adapter.send('qq:1:private:2', { text: 'x' });
    assert.equal(result.ok, false);
    assert.match(result.detail, /retcode=100/);
    assert.equal(adapter.stats.sendErrors, 1);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
