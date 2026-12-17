import assert from 'node:assert/strict'
import { test } from 'node:test'
import { candidate, pipeline } from './support/memory_pipeline.mjs'
import { SENSITIVE_RULES } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/sensitive.js'
import { apply as openPool } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-pool/lib/index.js'
import { dreamFacts } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-dream/lib/branches/material.js'

const setup = ({ctx}) => openPool(ctx, {})
const content = h => h.requests.at(-1).messages[0].content
const day = 86400000

test('同一批原话和检索词不重复判敏，替换原话、修改摘要及封存仍即时生效', t => {
  const h = pipeline(t)
  const rule = SENSITIVE_RULES.find(r => r.name === 'phone')
  const check = t.mock.method(rule.re, 'test').mock
  const quote = '参加了海风影展'
  const raw = h.core.appendTurn({turnId:'turn', role:'user', text:'我' + quote, sessionId:'room'})
  const fact = h.core.addFact({text:'用户参加海风影展', category:'event', rawId:raw.id, by:'model',
    evidence:[{source:'USER',quote}], structure:{purpose:'episode',cues:['摄影比赛']}})
  const search = () => {
    const searchSources = new Map()
    h.core.recallableIds(h.core.listFacts(), h.now(), {searchSources})
    return searchSources.get(fact.id)
  }
  const written = check.callCount()
  assert.ok(written > 0)
  assert.deepEqual(search()?.cues, ['摄影比赛'])
  assert.equal(h.core.readingReceiptOf('turn').parts[0].id, fact.id)
  assert.equal(check.callCount(), written)
  h.boot()
  assert.deepEqual(search()?.quotes, [quote])
  const cold = check.callCount()
  assert.ok(cold > written)
  assert.deepEqual(search()?.cues, ['摄影比赛'])
  assert.equal(check.callCount(), cold)
  h.store.update('memory_raw', {id:raw.id}, {text:raw.text + '，电话是13800138000'})
  assert.equal(search(), undefined)
  assert.ok(check.callCount() > cold)
  h.store.update('memory_raw', {id:raw.id}, {text:raw.text})
  assert.deepEqual(search()?.quotes, [quote])
  h.core.revise(fact.id, fact.text, h.now(), {summary:'电话是13800138000'})
  assert.equal(h.core.getFact(fact.id).trustScore, 0.4)
  assert.equal(h.core.canRecall(h.core.getFact(fact.id)), false)
  assert.equal(h.core.releaseTrust(fact.id, '仅为示例').released, true)
  assert.equal(h.core.canRecall(h.core.getFact(fact.id)), true)
  h.core.seal(fact.id)
  assert.equal(h.core.canRecall(h.core.getFact(fact.id)), false)
})

test('跨批提炼只读取当下仍能引用的资料，原话与旧记忆不能互相绕过权限', async t => {
  for (const action of ['正常','未提炼','封存','海马体','已归档','改口','撤回','换角色','换会话','电话','仅引文含电话']) {
    const secret = action.includes('电话') ? '13800138000' : '月桂巷'
    const line = '我喜欢去海风书店，' + secret + '是我告诉你的线索'
    const h = pipeline(t, {setup, batchSize:1, complete:(_,n) => ({facts:n === 1 && action !== '未提炼'
      ? [candidate(action === '仅引文含电话' ? '用户喜欢去海风书店' : line, line)] : []})})
    await h.say(line, '好的')
    const [row] = h.core.listFacts()
    if (action === '封存') h.core.seal(row.id)
    if (action === '海马体') h.ctx.get('ondra-memory-pool').reassign(row.id,'hippocampus','不主动引用')
    if (action === '已归档') h.core.archiveDue(h.now()+200*day)
    if (action === '改口') h.core.revise(row.id,'我只去海风书店的新馆')
    if (action === '撤回') h.core.forget(row.id,'用户撤回',{confirm:'forget', withdrawal:true})
    if (action === '换角色') h.select('bob')
    await h.say('后来我又去了一趟海风书店',undefined,action === '换会话' ? 'room-2' : 'room')
    assert.equal(h.requests.length,2)
    if (action === '换会话') {
      assert.doesNotMatch(content(h),/前情 \[/)
      assert.match(content(h),/R1.*海风书店/)
    } else assert.equal(content(h).includes(secret), ['正常','未提炼'].includes(action), action)
  }
})

test('前情在提炼途中被收回，不能借新的一句把旧话重写回库，独立新事实照常保存', async t => {
  const old = '我和小禾参加白榆湾短片节'
  const now = '后来我们入围了。我明天要去看牙。'
  const h = pipeline(t,{setup, batchSize:1,complete:(_,n) => {
    if(n===1) return {facts:[candidate('用户和小禾参加白榆湾短片节',old)]}
    const [row] = h.core.listFacts()
    h.core.seal(row.id)
    return {facts:[
      candidate('白榆湾短片节的作品入围',now,0,{evidence:[{messageIndex:1,quote:old},{messageIndex:0,quote:'后来我们入围了'}],related:{ref:'R1',mode:'continue'}}),
      candidate('用户和小禾的白榆湾短片入围','后来我们入围了',0,{related:{ref:'R1',mode:'continue'}}),
      candidate('用户明天要去看牙','我明天要去看牙')
    ]}
  }})
  await h.say(old)
  await h.say(now)
  assert.match(content(h),/白榆湾/)
  assert.deepEqual(h.core.listFacts().filter(r=>!r.sealed).map(r=>r.text),['用户明天要去看牙'])
})

test('同一句里的第二条记忆已封存，不能从前情重新带出整句', async t => {
  const a = '我喜欢去海风书店'
  const b = '我在那里遇到过林澄'
  const h = pipeline(t,{setup,batchSize:1,complete:(_,n) => ({facts:n===1?
    [candidate(a,a),candidate(b,b)]:[]})})
  await h.say(a+'。'+b)
  const row = h.core.listFacts().find(r=>r.text === b)
  h.core.seal(row.id)
  await h.say('后来我又去了一趟海风书店')
  assert.match(content(h),/R1.*海风书店/)
  assert.doesNotMatch(content(h),/林澄/)
})

test('当天日记只重用本角色能核实归属的原话，封存和未放行信息不变成梦境素材', async t => {
  const h = pipeline(t,{setup,batchSize:1,complete:() => ({facts:[]})})
  const lines = ['周末去东湖','看看新画展','上次的电话是13800138000','另一角色的原话','无来源的日记']
  const diary = lines.map(text=>({text, role:'user', session:'room'}))
  await h.say(lines[0])
  const item = await h.say(lines[1])
  const secret = h.core.addFact({rawId:item.rawId, text:lines[1],category:'event'})
  h.core.seal(secret.id)
  h.core.addFact({text:'私密信息13800138000',category:'person'})
  h.core.addFact({text:'夜晚的东湖',category:'place'})
  const material = dreamFacts({core:h.core, settings:{scanLimit:10,pageSize:2}},h.now())
  assert.deepEqual(material.map(row=>row.text),['夜晚的东湖'])
  await h.say(lines[2])
  h.select('bob')
  await h.say(lines[3])
  h.select('alice')
  assert.deepEqual(h.core.diaryMaterial(diary,h.now()).map(row=>row.text),[lines[0]])
  h.select('bob')
  assert.deepEqual(h.core.diaryMaterial(diary,h.now()).map(row=>row.text),[lines[3]])
})
