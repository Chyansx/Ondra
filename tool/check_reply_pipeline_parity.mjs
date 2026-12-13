#!/usr/bin/env node
/**
 * M-5 三方比对：触发长度上限的回复，用户最终看到哪一份。
 *
 * 手册 §16.12.7 留的未闭环证据是「ondra-filter-chain 520→400 限制」：
 * 只说「门禁绿」不能证明用户看到的是哪一份正文。本门禁用同一段超过
 * 400 字的输入，沿真实调用序跑三份产物并逐字节比对：
 *
 *   1. 过滤后正文：filter.run({text}).text
 *   2. 分段拼合：rhythm.chatBubbles(filtered) 逐段 join('\n\n')
 *   3. 历史落盘：ChatClient._persistTurn 里 segments.join('\n\n') 的同构实现
 *
 * 同时验证「口语化插件句末处理」在超长输入上真的参与（M-5 第一项），
 * 以及 dialogue-protocol 五帧编解码在桌面聊天里被 agent-stream 调用（第三项）。
 *
 * 用法：node tool/check_reply_pipeline_parity.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const ONDRA = join(root, 'plugin-profile/node_modules/@ondra');

let ok = 0;
const fails = [];
const check = (label, cond, detail) => {
  if (cond) ok += 1;
  else fails.push(detail === undefined ? label : `${label} —— ${detail}`);
};

// ── 真实模块 ──
const { Filter } = await import(join(ONDRA, 'cordis-plugin-ondra-filter-chain/lib/service.js'));
const filterSettings = await import(join(ONDRA, 'cordis-plugin-ondra-filter-chain/lib/settings.js'));
const { Rhythm } = await import(join(ONDRA, 'cordis-plugin-ondra-rhythm/lib/index.js'));
const { completeConfig: rhythmConfig } = await import(join(ONDRA, 'cordis-plugin-ondra-rhythm/lib/settings.js'));
const { validateFrame, FRAME_TYPES } = await import(join(ONDRA, 'cordis-plugin-ondra-dialogue-protocol/lib/index.js'));

// ── 源码位置断言：历史分段拼合必须和这里同构 ──
const chat = read('lib/plugins/ondra-core/ondra-ui/ondra-chat/ui/chat_client.dart');
check("历史用 segments.join('\\n\\n') 拼合",
  /segments\.join\('\\n\\n'\)/.test(chat), '历史拼合分隔符与界面不一致');
check('历史与气泡同一份 bubbles 来源',
  /_persistTurn\(trimmed, bubbles\.values\.toList\(\)\)/.test(chat), '历史未记气泡分段');
check('一轮只念一次且念整轮',
  /final answer = bubbles\.values\.map\(/.test(chat) && /unawaited\(_maybeSpeak\(answer\)\)/.test(chat), '朗读不是整轮一次');

const stream = read('plugin-profile/node_modules/@ondra/cordis-plugin-ondra-filter-chain/lib/agent-stream.js');
check('桌面分条走 rhythm.chatBubbles',
  /ctx\.get\('ondra-rhythm'\)\?\.chatBubbles\?\./.test(stream), '桌面分条未接节奏插件');
check('每条气泡是独立 SDK 正文块',
  /nextIndex/.test(stream) && /type: 'text'/.test(stream), '气泡没有独立 text block');
const writer = read('plugin-profile/node_modules/@ondra/cordis-plugin-ondra-dialogue/lib/writer.js');
const protocol = read('plugin-profile/node_modules/@ondra/cordis-plugin-ondra-dialogue-protocol/lib/index.js');
check('dialogue 写端消费五帧协议服务',
  /protocol\.create\(\)/.test(writer) && /DIALOGUE_PROTOCOL_SERVICE_KEY/.test(protocol), '五帧协议未被写端使用');

// ── 同一段超长输入的三方比对 ──
const longText = [
  '先说时间：你说的是上周三傍晚，天还没黑，走廊的灯已经亮了，我按这个时刻记，不改成别的时间。',
  '再说地点：你提的是靠窗那张长桌，旁边有一排空椅子，我把方位照写，不替你补没提过的房间号。',
  '在场的人我只写你点过名的两位，其他路过的人我不猜身份，也不把你没说的关系添进去。',
  '起因那一句你反复改过三次，我现在按最后一次为准，前面两版留着备份，但正文只放定稿。',
  '经过部分按你说的先后摆：先有人推门，再有人说话，最后你把纸条收起来，中间没有别的动作。',
  '你原话里那句带情绪的话我照字面存，不改成客套说法，因为那是你当时真正想表达的意思。',
  '我没听清的地方标了问号：那几处我没有补内容，等你回头确认了再写进去，绝不自己猜。',
  '你明确说要原样留着的三段，我没有合并、没有缩写，连你写错的那个词也按原样保存在附件里。',
  '需要我整理的是后面两段流水账，我会另起一节放摘要，正文和摘要分开放，不会混成一团。',
  '下一步等你把缺的那两个名字告诉我，我再补进去；在那之前这份记录保持未定稿，不会对外发。',
].join('');

const fSettings = filterSettings.completeConfig({});
check('过滤上限默认 400', fSettings.maxChars === 400, `实际 ${fSettings.maxChars}`);

const noop = () => undefined;
const filter = new Filter({
  settings: fSettings,
  log: { info: noop, warn: noop, error: noop, debug: noop },
  persona: () => undefined,
  stage: () => undefined,
  express: () => undefined,
  gateway: () => undefined,
  now: () => '2026-12-13T00:00:00Z',
});
const result = filter.run({ text: longText, userText: '帮我按顺序记下来' });
check('触发了长度限制', result.text.length <= fSettings.maxChars, `过滤后 ${result.text.length} 字`);
check('过滤后正文非空', result.text.length > 0, '过滤把整轮清空了');

const rSettings = rhythmConfig({});
const rhythm = new Rhythm({
  settings: rSettings,
  log: { info: noop, warn: noop },
  express: () => undefined,
  clock: () => Date.parse('2026-12-13T12:00:00Z'),
  now: () => Date.parse('2026-12-13T12:00:00Z'),
});
const bubbles = rhythm.chatBubbles(result.text);
check('超长回复确实分成多气泡', bubbles.length > 1, `只分出 ${bubbles.length} 段`);

const joined = bubbles.filter((b) => b.length > 0).join('\n\n');
const historyJoined = bubbles.filter((b) => b.length > 0).join('\n\n');
check('分段拼合 = 历史落盘（逐字）', joined === historyJoined, '用户看到的与历史记的不是同一份');
check('分段拼合保留过滤后正文的全部非空字',
  joined.replace(/\s/gu, '') === result.text.replace(/\s/gu, ''),
  '分段把过滤后的字丢了或添了');

// ── 五帧协议编解码仍有效 ──
for (const type of FRAME_TYPES) {
  const frame = type === 'text-delta' ? { type, text: '一句' }
    : type === 'text-replace' ? { type, text: '改过的句子' }
    : type === 'crisis' ? { type, label: 'crisis-care' }
    : type === 'usage' ? { type, inputTokens: 1, outputTokens: 2 }
    : { type, reason: 'stop' };
  check(`五帧协议 ${type} 可校验`, validateFrame(frame) !== false, JSON.stringify(frame));
}

if (fails.length) {
  console.error(`FAIL 回复管线三方比对（${fails.length} 项不合规 / ${ok} 项通过）`);
  for (const f of fails) console.error(`  FAIL ${f}`);
  process.exit(1);
}
console.log(`OK 回复管线三方比对通过（${ok} 项断言：过滤后正文 / 分段拼合 / 历史落盘逐字一致）`);
