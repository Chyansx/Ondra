import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

import { SqliteStore } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-store-sqlite/lib/port.js'
import { MemoryRepository } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/repository.js'
import { completeConfig } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/settings.js'

function fixture(t) {
  const db = new DatabaseSync(':memory:')
  const store = new SqliteStore(db, ':memory:', ':memory:', {}, true)
  t.after(() => store.close())
  let time = 1000000
  let selected = 'alice'
  function boot(installed = ['alice', 'bob']) {
    const memory = new MemoryRepository(store, completeConfig({}), {info() {}, warn() {}}, () => ++time, {
      activePersona: () => selected, installedPersonas: () => installed.map(id => ({id})),
    })
    assert.deepEqual(memory.ensure(), [])
    return memory
  }
  const core = boot()
  const say = (text, sessionId = 'room', opts = {}) =>
    core.appendTurn({text, sessionId, turnId:'turn-' + time, role:'user', ...opts})
  function legacy() {
    db.exec(`
      UPDATE memory_fact SET owner_key=NULL;
      UPDATE memory_timeline SET owner_key=NULL;
      UPDATE memory_tombstone SET owner_key=NULL;
      UPDATE memory_revision SET source_raw_id=NULL;
    `)
  }
  return {core, say, boot, db, legacy, select(id) { selected = id }}
}
const cite = (raw, quote = raw.text) => ({source:'USER', quote, rawId:raw.id})
const caller = {personaId:'alice', sessionId:'room'}
const forget = {confirm:'forget', withdrawal:true}

test('切换角色时隔离读写、迟到的写入、同号消息和时间线，保留公开事实', async t => {
  const {core, say, select, db} = fixture(t)
  const message = {messageId:'shared-id', turnId:'shared-turn'}
  const raw = say('白榆湾看海', 'room', message)
  const privateFact = core.addFact({text:raw.text, evidence:[cite(raw)]})
  const publicFact = core.addFact({text:'海边有灯塔', scope:'public'})
  core.appendTimeline({event:'一起去了白榆湾', sessionId:'room'})
  assert.deepEqual(core.searchIndex('白榆湾').map(hit => hit.id), [privateFact.id])
  const late = core.withOwner('alice', async () => {
    await Promise.resolve()
    return core.addFact({text:'上次去的时候下雨了'})
  })
  select('bob')
  const lateId = (await late).id
  assert.equal(core.getFact(lateId), undefined)
  assert.equal(core.getFact(privateFact.id), undefined)
  assert.equal(core.getRaw(raw.id), undefined)
  assert.deepEqual(core.listFacts().map(row => row.id), [publicFact.id])
  assert.deepEqual(core.searchIndex('白榆湾'), [])
  assert.deepEqual(core.recentTimeline(), [])
  assert.throws(() => core.addFact({text:raw.text, evidence:[cite(raw)]}), /不属于/)
  assert.throws(() => core.revise(privateFact.id, '新说法'), /找不到/)
  assert.equal(core.forget(privateFact.id, '不属于乙', forget), false)
  assert.equal(core.eraseRawOfFacts([privateFact.id]), 0)
  const secondRaw = say('乙也喜欢白榆湾看海', 'room', message)
  assert.notEqual(raw.id, secondRaw.id)
  const other = core.addFact({text:raw.text, evidence:[cite(secondRaw)]})
  assert.equal(core.readingReceiptOf(message.turnId).rawText, secondRaw.text)
  assert.equal(db.prepare('SELECT count(*) AS n FROM memory_clue WHERE fact_id IN (?,?)').get(other.id, privateFact.id).n, 2)
  core.forget(other.id, '乙要求撤回', forget)
  select('alice')
  assert.equal(core.getFact(lateId).ownerKey, 'alice')
  assert.equal(core.readingReceiptOf(message.turnId).rawText, raw.text)
  assert.equal(core.tombstoned(raw.text), false)
  assert.equal(core.recentTimeline().length, 1)
  assert.deepEqual(core.projectHistoryFacts([other, privateFact], caller).map(f => f.id), [privateFact.id])
})

test('延迟提炼和手工订正后，按原话回看各自首次生效的版本，撤回与隔离仍有效', t => {
  const {core, say, select} = fixture(t)
  const first = say('这次要带一本书')
  const second = say('改成两张明信片了')
  const fact = core.addFact({text:'带一本书', evidence:[cite(first)]})
  core.revise(fact.id, '带两张明信片', undefined, {evidence:[cite(second)]})
  core.revise(fact.id, '带两张自制的明信片')
  const parts = raw => core.readingReceiptOf(raw.turnId)?.parts
  assert.deepEqual(parts(first), [{id:fact.id, text:'带一本书', version:1}])
  assert.deepEqual(parts(second), [{id:fact.id, text:'带两张明信片', version:2}])
  select('bob')
  assert.equal(parts(first), undefined)
  select('alice')
  core.forget(fact.id, '撤回', forget)
  assert.equal(parts(first), undefined)
  assert.equal(parts(second), undefined)
})

test('一个事实引用多句，撤回后同一句的其他事实仍有可查的独立证据', t => {
  const {core, say} = fixture(t)
  const first = say('我姓周，我在读大学。另一个爱好是小提琴。')
  const second = say('在宁波读的。')
  const college = core.addFact({text:'周同学在宁波上大学', evidence:[cite(first, '我姓周,我在读大学。'), cite(second)]})
  const violin = core.addFact({text:'喜欢小提琴', evidence:[cite(first, '另一个爱好是小提琴。')]})
  assert.equal(college.sourceRawId, first.id)
  assert.equal(college.evidence[0].quote, '我姓周，我在读大学。')
  assert.deepEqual(core.readingReceiptOf(second.turnId).parts.map(p => p.id), [college.id])
  assert.throws(() => core.addFact({text:'不对应', evidence:[cite(second, '读研究生')]}), /引文/)
  assert.throws(() => core.addFact({text:'不同说话方', evidence:[{...cite(first),source:'SELF'}]}), /引文/)
  const both = [college, violin]
  assert.equal(core.projectHistoryFacts(both, caller).length, 2)
  assert.deepEqual(core.projectHistoryFacts(both, {...caller,sessionId:'different'}), [])
  core.forget(college.id, '撤回学校', forget)
  assert.deepEqual(core.projectHistoryFacts(both, caller).map(f => f.id), [violin.id])
  assert.equal(core.getRaw(second.id), undefined)
  assert.equal(core.readingReceiptOf(first.turnId).rawText, '［已忘记］另一个爱好是小提琴。')
  assert.equal(core.projectModelRequest({system:college.text+second.text}).system, '［已忘记］［已忘记］')
})

test('同一句的旧版引文与保留的引文交叠，另一条独立引文不能让整句重新进入召回', t => {
  const {core, say} = fixture(t)
  const raw = say('原约周五下午两点去图书馆，后改在周日，带上小提琴。')
  const date = core.addFact({text:'原定周五', evidence:[cite(raw, '原约周五下午')]})
  core.revise(date.id, '改成周日', undefined, {evidence:[cite(raw, '后改在周日')]})
  const place = core.addFact({text:'两点到图书馆', evidence:[cite(raw, '下午两点去图书馆')]})
  const violin = core.addFact({text:'带琴', evidence:[cite(raw, '带上小提琴。')]})
  core.forget(date.id, '忘记日期', forget)
  assert.equal(core.redactedRawIds().has(raw.id), true)
  assert.equal(core.canRecall(place), false)
  assert.deepEqual(core.projectHistoryFacts([place, violin], caller), [])
  assert.equal(core.getFact(place.id).text, place.text)
  assert.equal(core.getFact(violin.id).text, violin.text)
})

test('旧版本的引文索引损坏时保护整句话，不用其他版本的有效引文替它作证', t => {
  const {core, say, db} = fixture(t)
  const raw = say('周末搬到了宁波。我喜欢晒太阳。')
  const moved = core.addFact({text:'迁居宁波', evidence:[cite(raw, '周末搬到了宁波。')]})
  const sun = core.addFact({text:'喜欢日光', evidence:[cite(raw, '我喜欢晒太阳。')]})
  db.prepare('UPDATE memory_revision SET evidence=? WHERE fact_id=?')
    .run(JSON.stringify([cite(raw, '旧索引错挂在这里')]), moved.id)
  core.forget(moved.id, '忘记住址', forget)
  assert.equal(core.projectModelRequest({system:raw.text}).system, '［已忘记］')
  assert.equal(core.canRecall(sun), false)
})

test('更正后用新引文，保留旧版本供追溯，撤回覆盖历史而不牵连别的角色', t => {
  const {core, say, db} = fixture(t)
  const old = say('我每星期三练琴。')
  const fact = core.addFact({text:'周三练琴', summary:'旧时间', rawId:old.id})
  const changed = say('上次说错了，应该是周四练。')
  const next = core.revise(fact.id, '周四练琴', undefined, {evidence:[cite(changed)], by:'model', reason:'更正'})
  assert.equal(next.sourceRawId, changed.id)
  assert.equal(next.summary, null)
  assert.equal(core.factAt(fact.id, fact.createdAt).text, '周三练琴')
  assert.deepEqual(db.prepare('SELECT source_raw_id FROM memory_revision ORDER BY version').all().map(r => r.source_raw_id), [old.id, changed.id])
  assert.equal(core.projectHistoryFacts([fact], caller)[0].text, next.text)
  const manual = core.revise(fact.id, '这周停练')
  assert.deepEqual(manual.evidence, [])
  assert.equal(manual.sourceRawId, null)
  core.forget(fact.id, '全部忘记', forget)
  for (const text of [fact.text, old.text, changed.text, next.text, manual.text, '旧时间']) {
    assert.equal(core.projectModelRequest({system:text}).system, '［已忘记］')
  }
})

test('单角色旧档认领无来源条目，安装或切换新角色不会重新归属', t => {
  const {core, say, db, select, boot, legacy} = fixture(t)
  say('我是最早的角色')
  const unknown = core.addFact({text:'没有引文的旧事'})
  core.appendTimeline({event:'第一次见面'})
  legacy()
  select('bob')
  const second = boot()
  assert.deepEqual(second.listFacts(), [])
  select('alice')
  assert.equal(second.getFact(unknown.id).ownerKey, 'alice')
  assert.equal(second.recentTimeline().length, 1)
  assert.equal(db.prepare('SELECT owner_key FROM v_memory_owners WHERE id=?').get(unknown.id).owner_key, 'alice')
  select('bob')
  assert.deepEqual(boot().listFacts(), [])
})

test('早期旧档补建首版沿用创建时间，已认领的附属记录不再触发全量原文迁移', t => {
  const {boot,core,db} = fixture(t)
  const fact = core.addFact({text:'小时候养过一只乌龟', at:1234})
  const turn = core.appendTurn({turnId:'pond',role:'user',text:'我以前养过乌龟'})
  db.exec("DELETE FROM memory_revision; CREATE TABLE working_todo(id TEXT, owner_key TEXT); INSERT INTO working_todo VALUES ('a','alice')")
  const select = core.store.select.bind(core.store)
  let scans = 0
  core.store.select = (table, query) => {
    if (table === 'memory_raw' && !query?.where) scans++
    return select(table,query)
  }
  const restored = boot()
  assert.equal(restored.getFact(fact.id).text, fact.text)
  assert.equal(restored.getRaw(turn.id).text, turn.text)
  assert.equal(db.prepare('select replaced_at from v_memory_versions').get().replaced_at,1234)
  assert.equal(scans,0)
})

test('多角色旧档校准末轮错挂、隔离模糊来源及混合引文，保留公开记忆，重启幂等', t => {
  const {core, say, db, select, boot, legacy} = fixture(t)
  const first = say('我每年生日都去白榆湾。', 'room-A')
  core.appendTimeline({event:'生日', sessionId:'room-A'})
  const fact = core.addFact({text:'生日去白榆湾', evidence:[cite(first)]})
  const uncertain = core.addFact({text:'旧档未记谁说的'})
  const shared = core.addFact({text:'共享图书馆', scope:'public'})
  select('bob')
  const last = say('我最近在学小提琴。', 'room-B')
  const mixed = core.addFact({text:'来自不同角色的旧提炼'})
  legacy()
  const set = db.prepare('UPDATE memory_fact SET source_raw_id=?, evidence=? WHERE id=?')
  set.run(last.id, JSON.stringify([{source:'USER',quote:first.text}]), fact.id)
  set.run(last.id, JSON.stringify([cite(first),cite(last)]), mixed.id)
  const restored = boot()
  assert.deepEqual(restored.listFacts().map(r => r.id), [shared.id])
  for (const id of [mixed.id, uncertain.id]) {
    assert.equal(db.prepare('SELECT owner_key FROM memory_fact WHERE id=?').get(id).owner_key, '@unclaimed')
  }
  select('alice')
  assert.equal(restored.getFact(fact.id).sourceRawId, first.id)
  assert.equal(restored.getFact(fact.id).evidence[0].rawId, first.id)
  assert.equal(restored.recentTimeline().length, 1)
  assert.equal(boot(['alice']).getFact(uncertain.id), undefined)
  restored.forget(fact.id, '忘记生日', forget)
  select('bob')
  assert.equal(restored.getRaw(last.id).text, last.text)
})
