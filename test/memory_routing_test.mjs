import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pipeline, candidate } from './support/memory_pipeline.mjs'
import { apply as openPool } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-pool/lib/index.js'
import { scoreText } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/stability.js'

const setup = ({ctx}) => openPool(ctx, {coreCap:1})
const day = 86400000

test('真实采集按内容区分长期身份、一次出门、明确约定、经验和一时心情，建议值只有限地调分', async t => {
  const rows = [
    ['我的名字叫小禾','self','self','fact','core','fact',0.4],
    ['我今天沿河骑车','self','daily','episode','dailyPartial','gist',0.2],
    ['我住在月桂巷附近','user','place','fact','fact','fact',0.3],
    ['我今天激动得快哭出来了','user','feeling','episode','emotion','affect',0.97],
    ['以后别叫我全名','user','self','lesson','skillRule','fact',0.35],
    ['调琴之前先松弦','user','study','lesson','skillExp','gist',0.25],
    ['我的电话是13800138000','user','person','fact','hippocampus','fact',0.1],
  ]
  const h = pipeline(t, {setup, batchSize:1, complete:(_, n) => {
    const [text,subject,category,kind,,,arousal] = rows[n-1]
    return {facts:[candidate(text,text,subject === 'self'?1:0,{category,subject,kind,arousal,salience:100})]}
  }})
  const pool = h.ctx.get('ondra-memory-pool')
  for (const [text,subject,category,,expected,channel,arousal] of rows) {
    const {facts} = await h.say(subject === 'self' ? '你呢' : text, subject === 'self' ? text : undefined)
    assert.equal(facts, 1, h.warnings.join('\n'))
    const row = h.core.listFacts().find(row => row.text === text)
    assert.equal(row.channel,channel)
    assert.equal(row.arousal,arousal)
    assert.equal(pool.assignOf(row.id)?.pool,expected, JSON.stringify({text,warnings:h.warnings}))
    const base = scoreText(text,{category})
    assert.ok(row.salience >= base && row.salience <= base+10)
    if (base < 80) assert.ok(row.salience > base)
    if (expected === 'hippocampus') {
      assert.equal(pool.eligibleForInjection(row.id).eligible,false)
      assert.equal(h.core.releaseTrust(row.id,'测试人工解除').released,true)
      assert.equal(pool.assignOf(row.id).pool,'fact')
    }
  }
  const coreId = h.core.listFacts().find(r=>r.subject==='self' && r.category==='self').id
  assert.ok(!h.core.archiveDue(h.now()+3650*day).includes(coreId))
  h.select('bob')
  const another = h.core.addFact({text:'乙是小夏',category:'self',kind:'fact',subject:'self'})
  assert.equal(pool.organize(another).pool,'core')
  assert.equal(pool.assignOf(coreId),undefined)
  assert.equal(pool.stats().core.count,1)
})

test('日常需多次被提起才提升，用户选过的池不会被覆盖', async t => {
  const text = '用户下班后会沿河散步'
  const h = pipeline(t, {setup, batchSize:1, complete:() => ({facts:[candidate(text,text,0,{category:'daily'})]})})
  const pool = h.ctx.get('ondra-memory-pool')
  await h.say(text)
  const id = h.core.listFacts()[0].id
  await h.say(text)
  assert.equal(pool.assignOf(id).pool,'dailyPartial')
  await h.say(text)
  assert.equal(pool.assignOf(id).pool,'dailyCore')
  assert.equal(h.core.countFacts(),1)
  pool.reassign(id,'fact','手工选择')
  await h.say(text)
  assert.equal(pool.assignOf(id).pool,'fact')
  assert.equal(pool.assignOf(id).source,'manual')
})

test('各自的情绪随新陈述替换，回想旧状态不使它永驻，切换时不占用其他角色的槽位', async t => {
  const texts = ['今天特别担心比赛','我已经放松下来了','比赛获奖真开心']
  const h = pipeline(t, {setup, batchSize:1, complete:(_, n) => ({facts:[candidate(texts[n-1],texts[n-1],0,{category:'feeling'})]})})
  const pool = h.ctx.get('ondra-memory-pool')
  await h.say(texts[0])
  const a = h.core.listFacts()[0]
  h.select('bob')
  await h.say(texts[1])
  const b = h.core.listFacts()[0]
  h.select('alice')
  await h.say(texts[2])
  const c = h.core.listFacts()[0]
  assert.equal(pool.eligibleForInjection(a.id,h.now()).eligible,false)
  assert.equal(pool.eligibleForInjection(c.id,h.now()).eligible,true)
  assert.deepEqual(pool.slotHolders('emotion'),[c.id])
  assert.equal(pool.eligibleForInjection(b.id,h.now()).eligible,false)
  h.core.reinforce(c.id,'hit',h.now()+2*day)
  assert.equal(pool.eligibleForInjection(c.id,h.now()+4*day).eligible,false)
  h.select('bob')
  assert.deepEqual(pool.slotHolders('emotion'),[b.id])
})

test('升级后只调整旧版自动分错的角色日常，保留手工归池和最初时间', t => {
  const h = pipeline(t,{setup, complete:() => ({facts:[]})})
  const pool = h.ctx.get('ondra-memory-pool')
  const walk = h.core.addFact({text:'我出门散步了',category:'daily',subject:'self',kind:'episode'})
  pool.assign({factId:walk.id, labels:['人格'],text:walk.text, at:123})
  const choice = h.core.addFact({text:'我收集石头',category:'daily',subject:'self'})
  pool.reassign(choice.id,'dailyCore','我自己选的')
  h.boot()
  const after = h.ctx.get('ondra-memory-pool')
  assert.equal(after.assignOf(walk.id).pool,'dailyPartial')
  assert.equal(after.assignOf(walk.id).assignedAt,123)
  assert.equal(after.assignOf(choice.id).pool,'dailyCore')
})
