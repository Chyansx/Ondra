import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

import { RelationshipService } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-relationship/lib/service.js'
import { completeConfig } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-relationship/lib/settings.js'
import { DAY_MS as DAY } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-relationship/lib/types.js'
import { SqliteStore } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-store-sqlite/lib/port.js'

const start = Date.UTC(2026, 0, 1)

function fixture(t, sql = '') {
  const db = new DatabaseSync(':memory:')
  const store = new SqliteStore(db, ':memory:', ':memory:', {}, false)
  t.after(() => store.close())
  if (sql) db.exec(sql)
  let at = start
  let active = 'first'
  const warnings = []
  function boot(options = {}) {
    const service = new RelationshipService({
      store,
      log: { info() {}, warn(...args) { warnings.push(args.join(' ')) } },
      settings: completeConfig(options),
      now: () => at,
      activePersona: () => active,
    })
    assert.equal(service.ensure(), options.enable !== false, warnings.join('\n'))
    return service
  }
  return {
    db, store, boot, warnings,
    advance(ms = DAY) { at += ms },
    switchTo(id) { active = id },
  }
}

// These are the columns shipped in 1.0.4. Keep the original view, including its column order.
const five = `
  CREATE TABLE relationship (
    peer_id TEXT PRIMARY KEY NOT NULL, trust REAL NOT NULL DEFAULT 0.05,
    stage INTEGER NOT NULL DEFAULT 1, known_days INTEGER NOT NULL DEFAULT 0,
    stage_since INTEGER NOT NULL DEFAULT 0, first_seen_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE VIEW v_relationship AS SELECT peer_id, trust, stage, known_days, stage_since, first_seen_at, updated_at FROM relationship;
  INSERT INTO relationship VALUES ('owner', 0.57, 4, 48, ${start - DAY}, ${start - 48 * DAY}, ${start - 6000});
  CREATE TABLE relationship_daily (
    key TEXT PRIMARY KEY NOT NULL, peer_id TEXT NOT NULL, day TEXT NOT NULL,
    trust_gain REAL NOT NULL, proactive_used INTEGER NOT NULL, last_proactive_at INTEGER NOT NULL,
    last_spoke_at INTEGER NOT NULL, last_reply_key TEXT NOT NULL, updated_at INTEGER NOT NULL
  ) STRICT;
  INSERT INTO relationship_daily VALUES ('owner|2026-01-01', 'owner', '2026-01-01', 0.06, 1, 1, 2, 'already', 3);
`
const seven = `
  CREATE TABLE emotion_relation_state (
    id TEXT PRIMARY KEY NOT NULL, affection REAL NOT NULL, trust REAL NOT NULL,
    intimacy REAL NOT NULL, interactions INTEGER NOT NULL, first_met_at INTEGER NOT NULL,
    stage TEXT NOT NULL, stage_entered_at INTEGER NOT NULL, sacrifice INTEGER NOT NULL,
    settled_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  ) STRICT;
  INSERT INTO emotion_relation_state VALUES ('singleton', 0.67, 0.41, 0, 89,
    ${start - 70 * DAY}, 'settled', ${start - 5 * DAY}, 1, ${start - DAY}, ${start - 10000});
`

test('两份旧档同时存在时保留面板原值，只补缺项，保留日额、零值和未改写的旧表', t => {
  const f = fixture(t, five + seven)
  const original = f.db.prepare('SELECT * FROM emotion_relation_state').get()
  const service = f.boot()
  const saved = service.snapshot()
  assert.deepEqual(saved, {
    peerId: 'owner', personaId: 'first', stage: 4, stageLabel: '相知',
    trust: 0.57, affection: 0.67, intimacy: 0, familiarity: 0.55, interactions: 89,
    knownDays: 48, firstSeenAt: start - 48 * DAY, stageSince: start - DAY, updatedAt: start - 6000,
  })
  assert.equal(service.checkProactive().reason, '今日额度用完')
  assert.deepEqual(service.touch(undefined, 'already'), service.read())
  assert.deepEqual(service.snapshot(), saved)
  const next = service.touch(undefined, 'another')
  assert.equal(next.trust, saved.trust)
  assert.equal(next.interactions, 90)
  assert.deepEqual(f.boot().read(), next)
  assert.deepEqual(f.db.prepare('SELECT * FROM emotion_relation_state').get(), original)
  assert.equal(f.db.prepare('SELECT stage_label FROM v_relationship').get().stage_label, saved.stageLabel)
  f.switchTo('second')
  assert.equal(service.read().interactions, 0)
  assert.equal(service.checkProactive().reason, '还不熟')
  service.touch()
  f.switchTo('first')
  assert.deepEqual(f.boot().read(), next)
})

test('只有旧七阶时换算里程碑，保留真实读数，重启不重新导入', t => {
  const labels = ['初识', '熟络', '亲近', '相知', '相知', '相知', '深厚']
  for (const [index, stage] of ['hostile', 'probing', 'crush', 'possessive', 'pathological', 'sacrifice', 'settled'].entries()) {
    const f = fixture(t, seven.replace("'settled'", "'" + stage + "'"))
    const service = f.boot()
    const row = service.snapshot()
    assert.equal(row.stageLabel, labels[index])
    assert.equal(row.knownDays, 70)
    assert.equal(row.trust, 0.41)
    assert.equal(row.intimacy, 0)
    assert.equal(row.interactions, 89)
    const changed = service.touch()
    assert.ok(changed.affection > row.affection)
    assert.deepEqual(f.boot().read(), changed)
  }
})

test('旧五阶升级失败可回滚，关闭不迁移，再开后日表写失败也不会半记一次', t => {
  const f = fixture(t, five)
  const before = () => f.db.prepare('SELECT * FROM v_relationship').get()
  const original = before()
  f.boot({ enable: false }).touch()
  assert.deepEqual(before(), original)
  const run = f.store.runSql
  f.store.runSql = function (sql, args) {
    if (sql.startsWith('CREATE VIEW')) throw new Error('模拟升级中断')
    return run.call(this, sql, args)
  }
  const interrupted = new RelationshipService({ store: f.store, settings: completeConfig(), log: { warn() {} } })
  assert.equal(interrupted.ensure(), false)
  interrupted.touch()
  assert.deepEqual(before(), original)
  assert.equal(f.db.prepare("SELECT count(*) n FROM pragma_table_info('relationship') WHERE name='familiarity'").get().n, 0)
  f.store.runSql = run
  const service = f.boot()
  assert.equal(service.snapshot().stageLabel, '相知')
  const preserved = before()
  f.db.exec("CREATE TRIGGER fail_daily BEFORE INSERT ON relationship_daily BEGIN SELECT RAISE(ABORT,'full'); END")
  f.advance()
  service.touch()
  assert.deepEqual(before(), preserved)
  assert.match(f.warnings.join(' '), /full/)
})

test('有效来回有基础进展，刷屏和久别都不能跳阶，各阶段有独立停留时间', t => {
  const f = fixture(t)
  const service = f.boot()
  for (let i = 0; i < 100; i++) service.touch()
  const dayOne = service.read()
  assert.equal(dayOne.stage, 1)
  for (const [key, initial] of Object.entries({ familiarity: 0.05, affection: 0.1, trust: 0.05, intimacy: 0 })) {
    assert.ok(dayOne[key] > initial && dayOne[key] <= initial + 0.06000001, key)
  }
  f.advance(180 * DAY)
  assert.equal(service.stage(), 1)
  const labels = new Map([[1, service.snapshot().stageLabel]])
  const days = [0]
  for (let day = 1; day <= 60; day++) {
    for (let i = 0; i < 6; i++) service.touch()
    const row = service.snapshot()
    if (!labels.has(row.stage)) {
      assert.equal(row.stage, labels.size + 1)
      assert.ok(day - days.at(-1) >= [1, 3, 14, 30][row.stage - 2])
      days.push(day)
      labels.set(row.stage, row.stageLabel)
    }
    f.advance()
  }
  assert.deepEqual([...labels.values()], ['初识', '熟络', '亲近', '相知', '深厚'])
  assert.equal(service.read().interactions, 460)
  f.db.exec('UPDATE relationship SET trust=0')
  assert.equal(service.touch().stage, 5)
})

test('每个维度只补充自身的感受，不决定身份或要求特定的说话方式', async () => {
  const { relationshipContext } = await import('../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-relationship/lib/progress.js')
  const absent = { familiarity: 0, affection: 0, trust: 0, intimacy: 0 }
  const fresh = relationshipContext(absent)
  assert.match(fresh, /沿用角色设定.*没约定亲疏时/)
  const contexts = new Set()
  for (const key of Object.keys(absent)) {
    for (const score of [0.31, 0.95]) {
      const text = relationshipContext({ ...absent, [key]: score })
      assert.doesNotMatch(text, /初识|朋友|恋人|亲属|撒娇|称呼|先开口|必须|不能|阶段|\d/)
      contexts.add(text)
    }
  }
  assert.equal(contexts.size, 8)
  const familiar = relationshipContext({ ...absent, familiarity: 0.9 })
  const caring = relationshipContext({ ...absent, affection: 0.9 })
  assert.match(familiar, /有记录的旧事/)
  assert.doesNotMatch(familiar, /挂念|分享顾虑|私人的感受/)
  assert.match(caring, /关心.*后续/)
  assert.doesNotMatch(caring, /熟悉彼此|分享顾虑|私人的感受/)
})

test('同一阶段和同样的聊天次数也能有不同的相处分寸，单一高信任不能升阶', t => {
  const f = fixture(t)
  const service = f.boot()
  service.recordExchange('first', 'A')
  service.recordExchange('second', 'B')
  f.advance(5 * 60_000)
  service.recordExchange('first', 'C')
  f.advance(45 * 60_000)
  service.recordExchange('second', 'D')
  const a = service.read()
  f.switchTo('second')
  const b = service.read()
  assert.equal(a.stage, b.stage)
  assert.equal(a.trust, b.trust)
  assert.ok(a.intimacy > b.intimacy)
  f.db.exec("UPDATE relationship SET trust=1, affection=0.7, familiarity=0.7, intimacy=0.5 WHERE persona_id='first'")
  f.db.exec("UPDATE relationship SET trust=1 WHERE persona_id='second'")
  assert.notEqual(service.context('first'), service.context('second'))
  assert.doesNotMatch(service.context('first'), /初识|熟络|亲近|相知|深厚|\d/)
  f.advance(12 * DAY)
  assert.equal(service.touch().stage, 1)
  f.switchTo('first')
  assert.equal(service.touch().stage, 2)
  assert.equal(service.touch().stage, 2)
  assert.equal(f.boot({ enable: false }).context('first'), '')
})

test('主动开场只记原角色的额度，跨日仍有冷却，接话才增长且重放不重复', t => {
  const f = fixture(t, five)
  const service = f.boot()
  f.advance(2 * DAY - 60000)
  const at = start + 2 * DAY - 60000
  assert.equal(service.checkProactive().ok, true)
  const original = service.read()
  f.switchTo('second')
  service.recordProactive(at, 'first')
  service.recordProactive(at, 'first')
  assert.equal(service.readDaily(service.peerId, '2026-01-02').proactiveUsed, 0)
  f.switchTo('first')
  assert.deepEqual(service.read(), original)
  assert.equal(service.readDaily(service.peerId, '2026-01-02').proactiveUsed, 1)
  f.advance(120000)
  assert.equal(service.checkProactive().reason, '冷却中')
  const replied = service.recordExchange('first', 'reply-1', true)
  assert.equal(replied.affection, original.affection + 0.01)
  assert.equal(replied.intimacy, original.intimacy + 0.008)
  assert.equal(replied.interactions, original.interactions + 1)
  assert.deepEqual(f.boot().recordExchange('first', 'reply-1'), replied)
})
