#!/usr/bin/env node
/**
 * 门禁：聊天历史要能落盘、能重开（W01 的验收前提）。
 *
 * 手册 W01 写「重开历史仍有三个气泡」，查证发现前提不成立：`ChatClient._messages`
 * 只在内存里，进程重启即空，全文件没有 history 读取路径。这个门禁钉住补上的那一层。
 *
 * 行为在 `test/chat_history_test.dart`（16 项）。这里钉**位置与纪律**：
 * 只记结束了的、失败不记、坏行要报、压缩要可回滚、启动时要真的调还原。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let ok = 0;
const fails = [];
const check = (label, condition, detail) => {
  if (condition) {
    ok += 1;
    return;
  }
  fails.push(detail === undefined ? label : `${label} —— ${detail}`);
};

const root = join(import.meta.dirname, '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const client = read('lib/plugins/ondra-core/ondra-ui/ondra-chat/ui/chat_client.dart');
const model = read('lib/plugins/ondra-core/ondra-ui/ondra-chat/ui/chat_history.dart');
const io = read('lib/plugins/ondra-core/ondra-ui/ondra-chat/ui/chat_history_io.dart');
const main = read('lib/main.dart');
const test = read('test/chat_history_test.dart');

// ── §1 只记结束了的 ─────────────────────────────────────────────────────
const sentAt = client.indexOf('_persistTurn(trimmed, bubbles.values.toList())');
const speakAt = client.indexOf('unawaited(_maybeSpeak(reply))');
check('落盘调用真的存在', sentAt > 0, '没调');
check('落盘在「真的有一句话」之后（朗读之后、返回 sent 之前）', sentAt > speakAt && sentAt < client.indexOf('return SendOutcome.sent;', speakAt), '位置不对');
// 落盘不拖住发送：`unawaited` 可以包在调用上，也可以包在取过名字的 future 上
// （后者是为了让测试能确定性地 await 落盘，见 lastPersist）。两种形状都不阻塞发送。
const persistNamed = /lastPersist = _persistTurn\(trimmed, bubbles\.values\.toList\(\)\)/.test(client);
check('用 unawaited：写盘不拖住发送结果',
  /unawaited\(_persistTurn\(/.test(client) || (persistNamed && /unawaited\(lastPersist\)/.test(client)),
  '没包');
// 只数调用点：定义行 `Future<void> _persistTurn(` 不算。
const persistCalls = (client.match(/_persistTurn\(trimmed/g) || []).length;
check('流式中途不落盘（只在结尾那一次）', persistCalls === 1, `调了 ${persistCalls} 处`);

// ── §2 失败与空回答不记 ─────────────────────────────────────────────────
check('空回答分支不落盘', !/if \(totalChars == 0\)[\s\S]{0,400}_persistTurn/.test(client), '空回答也记了');
check('catch 分支不落盘', !/catch \(e\) \{[\s\S]{0,600}_persistTurn/.test(client), '报错也记了');

// ── §3 重开要能还原，且分段还原成多气泡 ─────────────────────────────────
check('有 restoreHistory', /Future<void> restoreHistory\(\)/.test(client), '没有');
check('幂等（读过就不再读）', /if \(_historyLoaded\) return;/.test(client), '没有');
check('界面上已有消息时不插入旧历史', /loaded\.records\.isEmpty \|\| _messages\.isNotEmpty/.test(client), '没有');
check('分段还原成多个气泡', /for \(final part in segments\)[\s\S]{0,120}_messages\.add/.test(client), '粘成一段了');
check('段落存在同一条记录里（不拆成多条 record）', /final List<String>\? segments;/.test(model), '结构不对');

// ── §4 坏行要报，不许静默 ───────────────────────────────────────────────
check('读的时候逐行解析', /LineSplitter\(\)\.convert\(text\)/.test(io), '没有');
check('坏行计数并跳过', /dropped \+= 1;/.test(io), '没有');
check('计数暴露到界面层', /int get historyDropped/.test(client), '没有');

// ── §5 压缩要可回滚 ─────────────────────────────────────────────────────
check('压缩走临时文件', /File\('\$path\.tmp'\)/.test(io), '没有');
check('压缩后回验行数', /if \(count != kept\.length\)/.test(io), '没有');
check('回验不过就删临时文件', /await temp\.delete\(\);\s*return;/.test(io), '没兜底');

// ── §6 平台降级与启动接线 ───────────────────────────────────────────────
check('浏览器有内存实现（同一接口）', read('lib/plugins/ondra-core/ondra-ui/ondra-chat/ui/chat_history_stub.dart').includes('MemoryChatHistoryStore'), '没有');
check('条件导出', /if \(dart\.library\.io\) 'chat_history_io\.dart'/.test(read('lib/plugins/ondra-core/ondra-ui/ondra-chat/ui/chat_history_store.dart')), '没有');
const restore = main.search(/StartupStep\('chatClient\.restoreHistory',\s*restorePersonaChat\)/);
const start = main.indexOf("StartupStep('runtime.start'");
// 手机在同一个客户端上换会话，桌面每个角色各有一个客户端。限定到各自的方法，
// 不能让重连或数据维护里的另一次调用替冷启动通过检查。
const binding = main.match(/Future<void> restorePersonaChat\(\) async \{.*?^  \}/ms)?.[0] ?? '';
const sessions = read('lib/plugins/ondra-core/ondra-ui/ondra-chat/ui/desktop_sessions_io.dart');
const prepare = sessions.match(/Future<void> prepare\(.*?^  \}\);/ms)?.[0] ?? '';
const open = sessions.match(/Future<void> _open\(.*?^  \}\r?$/ms)?.[0] ?? '';
const startup = main.slice(start).split(/^      \}\),/m)[0];
function inOrder(source, ...steps) {
  const code = source.replace(/\s+/g, '');
  let offset = 0;
  for (const step of steps) {
    const token = step.replace(/\s+/g, '');
    const found = code.indexOf(token, offset);
    if (found < 0) return false;
    offset = found + token.length;
  }
  return true;
}
check('手机先确定角色，再一起绑定历史和会话目录',
  inOrder(binding, 'final history = transport.preparePersona(personaClient.active.id,',
    'await chatClient.usePersonaHistory(history,',
    'personaId: ondraIsMobile ? transport.chatPersonaId : null,',
    'sessions: ondraIsMobile ? transport.ownedSessions : null,',
    'personaClient.bindChat(transport.chatPersonaId,'),
  '角色与聊天记录或会话目录未绑定');
check('桌面启动先还原当前角色历史，再选中并绑定',
  inOrder(binding, 'if (desktop != null)', 'await desktop.prepare(reload: reloadHistory);', 'return;') &&
  inOrder(prepare, '_get(personas.desktopStartId(', 'await chat.client.restoreHistory();',
    '_select(chat);', 'personas.bindChat(chat.id);'),
  '没有按启动角色还原及绑定聊天记录');
check('桌面唤醒角色时先还原历史，再连接',
  inOrder(open, 'await chat.client.restoreHistory();', 'await chat.client.connect();'),
  '没有恢复历史或顺序不对');
check('离线还原独立于内核启动，且先于连接', restore >= 0 && start > restore &&
  inOrder(startup, 'final connecting = chatClient.connect();', 'await connecting;', 'await connecting.timeout('),
  '没有还原、连接或顺序不对');

// ── §7 单测在位 ─────────────────────────────────────────────────────────
check('单测存在', test.includes('JSONL 落盘（W01 前置）'), '没有');
check('覆盖「重开后历史能还原」', test.includes('重开后历史能还原'), '没有');
check('覆盖「分条回答重开后仍是三个气泡」', test.includes('分条回答重开后仍是三个气泡'), '没有');
check('覆盖「失败的一轮不落盘」', test.includes('失败的一轮不落盘'), '没有');
check('覆盖「坏行跳过并计数」', test.includes('坏行跳过并计数'), '没有');

if (fails.length > 0) {
  console.error(`FAIL 聊天历史落盘与重开（${fails.length} 项不合规 / ${ok} 项通过）`);
  for (const line of fails) console.error(`  · ${line}`);
  process.exit(1);
}
console.log(`OK 聊天历史落盘与重开门禁通过（${ok} 项断言：只记结束的、重开还原、坏行要报、压缩可回滚）`);
