import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pipeline, candidate } from './support/memory_pipeline.mjs'
import { apply as graph } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-graph/lib/index.js'

const fact = (text, quote, category='place', options={}) =>
  candidate(text, quote, 0, {kind:'fact',category,...options})
const body = request => request.messages[0].content
const target = mode => ({related:{ref:'R1', mode}})
const setup = ({ctx}) => graph(ctx, {})

test('同一批的大学、颜色与另一人的经历不合并，也不因在同一批就互相关联', async t => {
  const college = '我在宁波读大学。'
  const color = '我最喜欢的颜色是墨绿。'
  const h = pipeline(t, {setup, complete:() => ({facts:[
    fact('用户说自己在宁波读大学。', college, 'study'),
    candidate('用户说自己最喜欢的颜色是墨绿。',color,2,{kind:'fact',category:'misc'}),
    fact('小禾在宁波读大学。','小禾也在宁波读大学','study',{subject:'小禾'}),
    fact('用户说自己在宁波学心理学。','我在宁波学心理学','study'),
  ]})})
  const first = await h.say(college+'我在宁波学心理学。小禾也在宁波读大学。', '听起来不错')
  const last = await h.say(color)
  const rows = h.core.listFacts()
  assert.equal(rows.length, 4, JSON.stringify(rows.map(r=>r.text)))
  const map = h.ctx.get('ondra-memory-graph')
  const school = rows.find(r=>r.text.includes('自己在宁波读大学'))
  const green = rows.find(r=>r.text.includes('墨绿'))
  assert.equal(school.sourceRawId, first.rawId)
  assert.equal(green.sourceRawId, last.rawId)
  assert.equal(map.neighbors(school.id).length, 2)
  assert.deepEqual(map.neighbors(green.id), [])
  h.select('bob')
  assert.deepEqual(map.neighbors(school.id), [])
  assert.equal(map.link({from:school.id,to:green.id,relation:'same_topic'}).created,false)
  assert.deepEqual(map.diffuse([school.id]).visited, [])
})

test('明确更正、之后的变化与复述分开落库，版本各有时间和出处', async t => {
  const quotes = ['我住在宁波海曙区','上次说错了，我住在宁波江北区','现在我住在宁波鄞州区','我住在宁波鄞州区']
  const values = ['海曙区','江北区','鄞州区','鄞州区']
  const h = pipeline(t, {batchSize:1, complete:(_,n) => ({facts:[
    fact('用户住在宁波'+values[n-1],quotes[n-1],'place',n === 1 ? {} : target(n === 2 ? 'correct':'change')),
  ]})})
  const sent = []
  for (const line of quotes) sent.push(await h.say(line))
  assert.ok(body(h.requests[1]).includes('R1') && body(h.requests[1]).includes('海曙区'))
  const rows = h.core.listFacts()
  assert.equal(rows.length, 1, JSON.stringify(rows.map(r=>[r.text,r.revisions])))
  assert.equal(rows[0].text, '用户住在宁波鄞州区')
  assert.equal(rows[0].timesSaid, 1)
  assert.equal(rows[0].revisions, 2)
  const versions = h.db.prepare('SELECT * FROM memory_revision ORDER BY version').all()
  assert.deepEqual(versions.map(v=>v.reason), [null,'原话更正','情况变化'])
  assert.deepEqual(versions.map(v=>v.source_raw_id), sent.slice(0,3).map(r=>r.rawId))
  assert.ok(versions.every((v,i) => v.replaced_at === h.core.getRaw(sent[i].rawId).createdAt))
  assert.equal(h.core.factAt(rows[0].id, versions[1].replaced_at).text, '用户住在宁波江北区')
})

test('跨批事件可关联，旧话用作补充证据，只有旧话不能再次写入', async t => {
  const start = '我和小禾报名参加白榆湾短片节'
  const next = '后来我们入围了'
  const h = pipeline(t, {setup, batchSize:1, complete:(_,n) => ({facts:n===1 ?
    [candidate('用户和小禾参加白榆湾短片节',start)] : [
      candidate('白榆湾短片节的作品入围',next,0,{evidence:[
        {messageIndex:1,quote:start},{messageIndex:0,quote:next},
      ],...target('continue')}),
      candidate('不应重抄旧档',start,1),
    ]})})
  const first = await h.say(start)
  const last = await h.say(next)
  const rows = h.core.listFacts()
  assert.equal(rows.length, 2, JSON.stringify(h.warnings))
  const progress = rows.find(row => row.text.includes('入围'))
  assert.equal(progress.sourceRawId, last.rawId)
  assert.deepEqual(progress.evidence.map(e=>e.rawId),[last.rawId,first.rawId])
  assert.ok(!rows.some(row => row.text.includes('重抄')))
  const map = h.ctx.get('ondra-memory-graph')
  assert.equal(map.neighbors(progress.id).some(e=>e.relation==='same_topic'), true)
})

test('模型建议不能越权改别的主体、已修改的旧版本或未入选的记忆', async t => {
  const old = '我在宁波开了花店'
  const now = '现在我在宁波开了书店'
  const hold = Promise.withResolvers()
  const h = pipeline(t, {batchSize:1, async complete(_,n) {
    if (n===1) return {facts:[fact('用户在宁波开了花店',old)]}
    if (n===2) await hold.promise
    return {facts:[fact('用户在宁波开了书店',now,'place',target('change'))]}
  }})
  await h.say(old)
  const saved = h.core.listFacts()[0]
  const later = h.say(now)
  h.core.revise(saved.id, '用户已手动确认花店地址', h.now())
  hold.resolve()
  await later
  assert.equal(h.core.getFact(saved.id).text,'用户已手动确认花店地址')
  h.select('bob')
  await h.say(now)
  assert.ok(!body(h.requests.at(-1)).includes('花店'))
  assert.equal(h.core.countFacts(),1)
  h.select('alice')
  assert.equal(h.core.getFact(saved.id).text,'用户已手动确认花店地址')
})
