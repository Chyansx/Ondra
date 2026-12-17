import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { MemoryExtractor } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-extract/lib/service.js'
import { completeConfig } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-extract/lib/settings.js'
import { apply as intake } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-intake/lib/index.js'
import { RelationshipService, DEFAULT_CONFIG } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-relationship/lib/index.js'

const log = { info() {}, warn() {} }
const quote = (messageIndex, quote) => ({ messageIndex, quote })
const happy = '今天第一次独奏成功了，终于敢站在台上了。'
const personal = i => [quote(i, '第一次独奏成功了'), quote(i, '终于敢站在台上了')]

function extractor(core, answer) {
  return new MemoryExtractor({
    core: () => core, settings: completeConfig({ maxInputChars: 500 }), log, now: Date.now,
    gateway: () => ({ available: true, complete: answer }),
  })
}

test('同条原话也能谈心；过滤模型自述、拼接、重叠、被裁掉的原话，事实照常处理', async () => {
  const calls = []
  const memory = { available: true, markProgress() {}, tombstoned: () => false }
  const facts = [{
    text: '用户喜欢喝热茶', category: 'food', kind: 'fact', subject: 'user',
    evidence: [{ source: 'USER', quote: '喜欢喝热茶', messageIndex: 4 }],
  }]
  const heartTalks = [
    personal(0), personal(2), personal(3),
    [quote(3, '第一次独奏成功了'), quote(3, '独奏成功了')],
    [quote(3, '成功了终于敢'), quote(3, '站在台上了')],
    [quote(3, '终于敢站在台上了'), quote(3, '独奏成功了')],
    [quote(3, '第一次独奏成功了'), quote(4, '终于敢站在台上了')],
    [quote(3, '第一次独奏成功了'), quote(3, '第一次独奏成功了')],
    [quote(3, '第一次独奏成功了'), quote(999, '下一次')],
    [null, {}], 100, { reward: 100 }, null,
  ]
  const model = extractor(memory, async input => {
    calls.push(input)
    return { text: ['```json', JSON.stringify({ facts, heartTalks }), '```'].join('\n') }
  })
  const messages = [
    { role: 'user', text: happy }, { role: 'assistant', text: '很长的背景'.repeat(200) },
    { role: 'assistant', text: happy }, { role: 'user', text: happy }, { role: 'user', text: '我喜欢喝热茶。' },
  ]
  const result = await model.propose({ turnId: 'a', messages, includeHeartTalks: true })
  assert.ok(!calls[0].messages[0].content.includes('[0] USER'))
  assert.deepEqual(result.heartTalks, [{ first: 3, last: 3 }])
  assert.equal(result.facts.length, 1)
  assert.equal(result.facts[0].category, 'food')
  const normal = await model.propose({ turnId: 'b', messages })
  assert.equal(normal.heartTalks, undefined)
  assert.doesNotMatch(calls[1].system, /heartTalks/)
  assert.deepEqual(result.facts, normal.facts)
})

test('队列恢复后仍按原会话补分，多角色、撤回、取消和上游失败不污染相处记录', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'ondra-talk-'))
  t.after(() => {
    rmSync(folder, { recursive: true, force: true })
  })
  let persona = 'A', emit, withdrawn = false, respond, seq = 0
  const relationship = new RelationshipService({ log, settings: DEFAULT_CONFIG, activePersona: () => persona })
  const memory = {
    available: true, markProgress() {}, appendTurn() { return { id: 'raw-' + seq } },
    projectModelRequest(input) {
      if (!withdrawn) return input
      return { messages: input.messages.map(m => m.role === 'user'
        ? { ...m, content: [{ type: 'text', text: '（已撤回）' }] } : m) }
    },
  }
  const services = new Map([
    ['ondra-memory-core', memory], ['ondra-relationship', relationship],
    ['ondra-persona-loader', { active: () => ({ id: persona }) }],
    ['ondra-path-layout', { fileIn: (_, name) => join(folder, name) }],
    ['ondra-memory-extract', extractor(memory, async input => {
      const talks = await respond(input)
      return { text: JSON.stringify({ facts: [], heartTalks: talks }) }
    })],
  ])
  function boot() {
    services.set('ondra-memory-core', {...memory})
    intake({
      get: k => services.get(k), logger: () => log, effect: fn => fn(),
      on(name, callback) { if (name === 'session/event') emit = callback },
      provide: (name, value) => services.set(name, value),
    }, { batchSize: 2 })
  }
  async function exchange(id, role, text, reason = 'completed', imageFirst = false) {
    persona = role
    const messageId = 'm-' + (++seq)
    function event(type, data) { emit({ id }, { type, data, time: Date.now() }) }
    if (imageFirst) {
      event('user/message', { role: 'user', id: messageId, source: { kind: 'user' }, content: [{ type: 'image', data: 'fixture' }] })
    }
    event('user/message', { role: 'user', id: imageFirst ? messageId + '-text' : messageId, source: { kind: 'user' }, content: [{ type: 'text', text }] })
    event('assistant/message', { turn: seq, message: { role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: '在听。' }] } })
    if (reason === 'completed') relationship.recordExchange(role, JSON.stringify([id, messageId]), false, Date.now(), text.length)
    event('turn/end', { turn: seq, reason: { kind: reason } })
    await new Promise(resolve => setImmediate(resolve))
  }
  boot()
  await exchange('a', 'A', happy, 'completed', true)
  boot()
  let calls = 0
  respond = input => {
    calls++
    assert.ok(input.messages[0].content.includes(happy))
    assert.ok(!input.messages[0].content.includes('乙的独立对话'))
    return [personal(0)]
  }
  await exchange('b', 'B', '乙的独立对话')
  await exchange('another-a', 'A', '甲的另一个会话')
  assert.equal(calls, 0)
  await exchange('a', 'A', '接着上次说')
  assert.equal(calls, 1)
  assert.equal(relationship.read('owner:A').heartTalks, 1)
  assert.equal(relationship.read('owner:B').heartTalks, 0)
  respond = () => []
  await exchange('b', 'B', '继续聊')
  respond = () => { withdrawn = true; return [personal(0), personal(2)] }
  await exchange('a', 'A', happy)
  await exchange('a', 'A', happy)
  withdrawn = false
  respond = () => [personal(0)]
  await exchange('a', 'A', happy, 'aborted')
  await exchange('a', 'A', '普通日常')
  respond = () => { throw new Error('offline') }
  await exchange('a', 'A', happy)
  await exchange('a', 'A', happy)
  assert.equal(relationship.read('owner:A').heartTalks, 1)
  assert.equal(relationship.read('owner:A').interactions, 8)
  assert.equal(relationship.read('owner:B').heartTalks, 0)
  assert.equal(relationship.read('owner:B').interactions, 2)
})
