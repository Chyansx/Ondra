import { test } from 'node:test'
import assert from 'node:assert/strict'
import { candidate, pipeline } from './support/memory_pipeline.mjs'
import { apply as openPool } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-pool/lib/index.js'
import { apply as openAudit } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-audit/lib/index.js'
import { apply as openDecay } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-decay/lib/index.js'

const day = 86400000
function setup({ctx}) {
  openPool(ctx,{})
  openDecay(ctx,{})
  openAudit(ctx,{})
}
function add(h,id,pool,salience=40) {
  const record = h.core.addFact({id, text:'归档演练的独立记忆 ' + id,
    category:pool === 'emotion' ? 'feeling' : 'daily', kind:'episode',subject:'user',salience})
  if (pool) h.ctx.get('ondra-memory-pool').reassign(id,pool,'指定保留策略',h.now())
  return record
}

test('活跃位、候选清单和实际归档按同一时刻到期，只有未分池项采用兼容窗口', t => {
  const h = pipeline(t,{setup})
  const pool = h.ctx.get('ondra-memory-pool')
  const decay = h.ctx.get('ondra-memory-decay')
  const base = h.now()
  const cases = [
    ['emotion',3],['hippocampus',14],[undefined,30],['dailyPartial',45],
    [undefined,90,80],['dailyCore',180],['skillExp',365],['fact',1095],['skillRule',3650,80],
  ]
  const permanent = add(h,'identity','core')
  for (const [name,d,salience] of cases) add(h,'f'+d,name,salience)
  for (const [name,d] of cases) {
    const at = base+d*day
    const id = 'f'+d
    assert.deepEqual(h.core.archiveDue(at-1),[])
    if (name) {
      assert.equal(pool.timelineOf(id,at-1).archiveAt,at)
      assert.equal(pool.timelineOf(id,at).phase,'archive-due')
      assert.deepEqual(pool.dueForArchive(name,at).map(r=>r.factId),[id])
      assert.equal(pool.eligibleForInjection(id,at).eligible,false)
      assert.equal(pool.eligibleForInjection(id,at-1).eligible,name!=='hippocampus')
    }
    assert.deepEqual(decay.archive(at),[id])
    assert.equal(h.core.getFact(id).status,'dormant')
    assert.equal(h.core.markSeen([id],at+1),0)
    assert.equal(h.core.getFact(id).lastSeenAt,base)
    assert.deepEqual(pool.dueForArchive(undefined,at),[])
  }
  assert.deepEqual(h.core.listFacts({state:'active'}).map(r=>r.id),[permanent.id])
  assert.equal(h.core.countFacts({status:'dormant'}),cases.length)
  assert.equal(h.core.factAt('f45',base).text,'归档演练的独立记忆 f45')
})

test('保留 1.0.6 的单条分池接口时，召回、最新心情和到期归档与批量读取一致', t => {
  const h = pipeline(t,{setup})
  const pool = h.ctx.get('ondra-memory-pool')
  const at = h.now()
  const prior = add(h,'prior','emotion')
  const now = add(h,'current','emotion')
  pool.reassign(now.id,'emotion','后来的心情',at+1)
  const pending = add(h,'review','hippocampus')
  const fact = add(h,'longterm','fact')
  const records = [prior,now,pending,fact]
  const visible = () => [...h.core.recallableIds(records,at+2)]
  const due = () => pool.dueForArchive(undefined,at+4*day)
  assert.deepEqual(visible(),[now.id,fact.id])
  const expected = due()
  assert.deepEqual(expected.map(r=>r.factId),[prior.id,now.id])
  pool.poolStore.byIds = undefined
  pool.poolStore.recentAssignments = undefined
  assert.deepEqual(visible(),[now.id,fact.id])
  assert.deepEqual(due(),expected)
  h.core.seal(now.id)
  assert.deepEqual([...h.core.recallableIds(h.core.listFacts(),at+3)],[fact.id])
})

test('分页不会被长寿记录占满，归档跳过已合并、钉住、封存、撤回和其他角色的事', t => {
  const h = pipeline(t,{setup,memoryOptions:{maxSelectRows:2}})
  const pool = h.ctx.get('ondra-memory-pool')
  const audit = h.ctx.get('ondra-memory-audit')
  for (const id of ['aa','ab','ac']) add(h,id,'fact')
  for (const id of ['ba','bb','bc','bd','be','bf','bg','bh']) add(h,id,'dailyPartial')
  audit.pin('bb','重要')
  h.core.seal('bd')
  h.core.forget('bf','撤回',{confirm:'forget'})
  h.db.prepare("UPDATE memory_fact SET status='merged' WHERE id='bg'").run()
  h.select('bob')
  add(h,'bi','dailyPartial')
  h.select('alice')
  const at = h.now()+100*day
  const due = ['ba','bc','be','bh']
  assert.deepEqual(pool.dueForArchive(undefined,at).map(r=>r.factId).sort(),due)
  assert.deepEqual([...audit.archive(at).sunk].sort(),due)
  assert.equal(h.core.getFact('bb').lastSeenAt,h.now())
  assert.equal(h.core.canRecall(h.core.getFact('bb'),at),true)
  assert.equal(h.core.getFact('bd').status,'quarantined')
  assert.equal(h.core.getFact('bf').status,'deleted')
  assert.equal(h.core.getFact('bg').status,'merged')
  audit.unpin('bb')
  assert.deepEqual(h.core.archiveDue(at),['bb'])
  h.select('bob')
  assert.deepEqual(h.core.archiveDue(at),['bi'])
})

test('有明确出处的持续边界受保护到本人撤销，钉住情绪也不能让旧状态继续代表现在', async t => {
  const text = '我不希望你再提我的前任'
  const h = pipeline(t,{setup,batchSize:1,complete:() => ({facts:[
    candidate(text,text,0,{category:'self',kind:'lesson'})]})})
  await h.say(text)
  const boundary = h.core.listFacts()[0]
  const mood = add(h,'mood','emotion')
  const pool = h.ctx.get('ondra-memory-pool')
  h.ctx.get('ondra-memory-audit').pin(mood.id,'我想自己留着')
  const at = h.now()+4000*day
  assert.equal(pool.timelineOf(boundary.id,at).phase,'permanent')
  assert.deepEqual(h.core.archiveDue(at),[])
  assert.equal(h.core.canRecall(boundary,at),true)
  assert.equal(h.core.canRecall(mood,at),false)
  h.core.forget(boundary.id,'我不再需要这个要求',{confirm:'forget',withdrawal:true})
  assert.equal(h.core.canRecall(h.core.getFact(boundary.id),at),false)
})

test('查看到期项不触发写入，恢复只重开当前角色这一版的引用期限，保留原话、修改和清晰度', t => {
  const h = pipeline(t,{setup})
  const {core,ctx,db} = h
  const pool = ctx.get('ondra-memory-pool')
  let now = h.now()
  core.now = () => now
  const create = now-100*day
  const text = '去杭州看桂花'
  const quote = '我带外婆去杭州看了桂花'
  const raw = core.appendTurn({turnId:'old',role:'user',sessionId:'room',text:quote,at:create+day})
  const original = core.addFact({text,category:'event',at:create})
  const row = core.revise(original.id,quote,create+day,{evidence:[{source:'USER',rawId:raw.id,quote}]})
  pool.reassign(row.id,'dailyPartial','保留这个片段',create)
  const versions = () => db.prepare('select * from memory_revision order by version').all()
  const history = versions()
  const before = core.strengthOf(row,now)
  const owner = {personaId:'alice'}
  const list = () => core.archivePage(owner).items
  const [due] = list()
  assert.equal(due.text,quote)
  assert.equal(due.archived,false)
  assert.equal(core.canRecall(row,now),false)
  assert.deepEqual(core.getFact(row.id),row)
  assert.deepEqual(core.archiveDue(now),[row.id])
  const restore = request => core.restoreArchived({...owner,id:row.id,confirm:'restore-archive',...request}).restored
  assert.equal(restore(due),false)
  const [archived] = list()
  assert.ok(archived.archived && archived.version)
  assert.equal(restore({...archived,confirm:'restore'}),false)
  h.select('bob')
  assert.deepEqual(core.archivePage(owner),{stale:true})
  assert.deepEqual(core.archivePage({personaId:'bob'}).items,[])
  assert.equal(restore(archived),false)
  h.select('alice')
  assert.equal(restore(archived),true)
  assert.equal(restore(archived),false)
  assert.deepEqual(list(),[])
  const recovered = core.getFact(row.id)
  assert.deepEqual(recovered,{...row,lastSeenAt:now})
  assert.equal(core.canRecall(recovered,now),true)
  assert.equal(core.strengthOf(recovered,now).clarity,before.clarity)
  assert.deepEqual(versions(),history)
  assert.equal(core.getRaw(raw.id).text,quote)
  assert.deepEqual(core.archiveDue(now+45*day-1),[])
  now += 45*day
  assert.deepEqual(core.archiveDue(now),[row.id])
  const [again] = list()
  core.revise(row.id,'地点改成了宁波',now)
  assert.equal(restore(again),false)
  assert.equal(core.getFact(row.id).status,'dormant')
})

test('归档翻页排除已撤回、封存和共享资料，旧心情与待核实条目不能通过确认恢复成当前事实', t => {
  const h = pipeline(t,{setup,memoryOptions:{maxSelectRows:2}})
  const {core} = h
  const owner = {personaId:'alice'}
  const now = h.now()+200*day
  for (const id of ['old-a','old-b','old-c','old-d','old-e','old-f','old-g','old-h']) add(h,id,'dailyPartial')
  add(h,'old-i','hippocampus')
  add(h,'old-j','emotion')
  core.addFact({id:'old-k',text:'不在本角色私有归档里',scope:'public',category:'place'})
  core.now = () => now
  core.archiveDue(now)
  core.seal('old-b')
  core.forget('old-d','撤回',{confirm:'forget',withdrawal:true})
  let offset = 0
  const rows = []
  do {
    const page = core.archivePage({...owner,offset,limit:3})
    assert.ok(page.items.length<=3)
    if (page.next !== undefined) assert.ok(page.next>offset)
    offset = page.next
    rows.push(...page.items)
  } while (offset !== undefined)
  assert.deepEqual(rows.map(r=>r.id),['old-a','old-c','old-e','old-f','old-g','old-h','old-i','old-j'])
  assert.deepEqual(rows.slice(-2).map(r=>r.locked),['review','past-emotion'])
  const restore = row => core.restoreArchived({...owner,confirm:'restore-archive',...row}).restored
  for (const row of rows.slice(-2)) {
    assert.equal(row.version,undefined)
    assert.equal(restore({...row,version:rows[0].version}),false)
  }
  core.seal('old-a')
  core.forget('old-c','已撤回',{confirm:'forget',withdrawal:true})
  h.ctx.get('ondra-memory-pool').reassign('old-e','hippocampus','暂不使用',now)
  for (const row of rows.slice(0,3)) assert.equal(restore(row),false)
  assert.equal(restore(rows[3]),true)
  assert.deepEqual(core.archiveDue(now),[])
})

test('备份恢复遵守目标库按角色和公开记录共用的核心上限，备份不能覆盖本机改池', t => {
  let cap = 1
  const h = pipeline(t, {setup:({ctx})=>openPool(ctx,{coreCap:cap})})
  const {db} = h
  const put = id => db.prepare(`INSERT INTO v_restore_memory_pool
    (fact_id,pool,assigned_at,source,unclassified,note) VALUES (?,'core',?,'manual',0,'人工选择')`)
    .run(id,h.now())
  add(h,'alice-a')
  add(h,'alice-b')
  put('alice-a')
  assert.throws(()=>put('alice-b'),/核心记忆池已满/)
  h.select('bob')
  add(h,'bob-a')
  h.core.addFact({id:'shared',category:'place',scope:'public',text:'一条公开记忆'})
  assert.throws(()=>put('shared'),/核心记忆池已满/)
  put('bob-a')
  cap = 2
  h.boot()
  put('shared')
  h.select('alice')
  assert.throws(()=>put('alice-b'),/核心记忆池已满/)
  const pool = h.ctx.get('ondra-memory-pool')
  pool.reassign('alice-a','fact','本机已调整')
  assert.throws(()=>put('alice-a'),/UNIQUE/)
  assert.equal(pool.assignOf('alice-a').note,'本机已调整')
  put('alice-b')
  assert.equal(pool.stats().core.count,2)
})

test('缺少八池服务时，待核实和心情不当成事实，已归池的记忆也不按旧库短期归档', t => {
  let installed = true
  const h = pipeline(t,{setup:({ctx})=>{if (installed) openPool(ctx,{})}})
  const rows = [add(h,'home','fact'),add(h,'maybe','hippocampus'),add(h,'mood','emotion')]
  add(h,'untagged')
  const later = h.now()+70*day
  installed = false
  h.boot()
  assert.deepEqual(h.core.recallableIds(rows,later),new Set(['home']))
  for (const row of rows)
    assert.equal(h.core.canRecall(row,later,{respectPool:false}),row.id==='home')
  assert.deepEqual(h.core.archiveDue(later),['untagged'])
  installed = true
  h.boot()
  assert.deepEqual([...h.core.archiveDue(later)].sort(),['maybe','mood'])
  assert.equal(h.core.canRecall(h.core.getFact('home'),later),true)
})
