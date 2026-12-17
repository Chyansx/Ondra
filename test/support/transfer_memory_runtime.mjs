// Flutter 驱动完整的文件导出和导入。建立源库和核验目标库都走发布插件。
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { MemoryRepository } from '../../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/repository.js'
import { completeConfig } from '../../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/settings.js'
import { SqliteStore } from '../../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-store-sqlite/lib/port.js'
import { apply as openPool } from '../../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-pool/lib/index.js'
import { apply as openGraph } from '../../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-graph/lib/index.js'
import { renderMemory } from '../../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-recall/lib/inject.js'

const [mode,file] = process.argv.slice(2)
const db = new DatabaseSync(file)
const store = new SqliteStore(db,file,file,{},true)
const log = {info(){},warn(){},error(...args){throw Error(args.join(' '))}}
const services = new Map()
const ctx = {provide:(k,v)=>services.set(k,v),get:k=>services.get(k),effect:f=>f(),logger:()=>log}
const core = new MemoryRepository(store,completeConfig({}),log,Date.now,{
  activePersona:()=> 'alice',poolOf:()=>ctx.get('ondra-memory-pool'),
})
try {
  assert.deepEqual(core.ensure(),[])
  ctx.provide('ondra-memory-core',core)
  ctx.provide('ondra-store-sqlite',store)
  openGraph(ctx,{})
  openPool(ctx,{})
  const pool = ctx.get('ondra-memory-pool')
  const now = Date.now()
  const old = now - 8*86400000
  const home = '用户住在宁波'
  const scene = home+'。搬家时朋友来帮忙'
  const full = scene+'。12月1日搬家'
  const move = '我12月1日搬去宁波了，搬家时朋友来帮忙'
  if (mode === 'seed') {
    const raw = core.appendTurn({turnId:'e1',sessionId:'room',role:'user',text:'我住在绍兴',at:old})
    core.addFact({id:'home',category:'place',text:'用户住在绍兴',at:old,
      evidence:[{rawId:raw.id,quote:raw.text,source:'USER'}]})
    const next = core.appendTurn({turnId:'e2',sessionId:'room',role:'user',text:move,at:old+1})
    core.revise('home',full,old+1,{by:'model',evidence:[{rawId:next.id,quote:next.text,source:'USER'}],
      structure:{purpose:'fact',mainEnd:home.length,sceneEnd:scene.length,topic:[home.indexOf('宁波'),home.length]}})
    pool.reassign('home','fact','本人确认',old+1)
    core.addFact({id:'tentative',category:'place',text:'用户可能搬去杭州',review:true,at:old})
    core.addFact({id:'mood',category:'feeling',text:'用户今天有点闷闷不乐',at:old})
    pool.reassign('mood','emotion','只代表那天的心情',old)
    core.markSeen(['mood'],now)
    assert.equal(core.canRecall(core.getFact('tentative'),now),false)
    assert.equal(core.canRecall(core.getFact('mood'),now),false)
  } else if (mode === 'check') {
    const state = id => [id,pool.assignOf(id)?.pool ?? 'unassigned',core.canRecall(core.getFact(id),now)]
    assert.deepEqual(['home','tentative','mood'].map(state),[
      ['home','fact',true],['tentative','hippocampus',false],['mood','emotion',false],
    ])
    assert.equal(pool.assignOf('home').source,'manual')
    assert.equal(pool.assignOf('home').note,'本机手工备注')
    assert.equal(pool.assignOf('tentative').source,'explicit')
    assert.equal(pool.assignOf('mood').assignedAt,core.getFact('mood').createdAt)
    const history = db.prepare('select text,source_raw_id from memory_revision where fact_id=? order by version').all('home')
    assert.deepEqual(history.map(r=>r.text),['用户住在绍兴',full])
    assert.deepEqual(history.map(r=>core.getRaw(r.source_raw_id).text),['我住在绍兴',move])
    const record = core.getFact('home')
    const structure = core.structureOf(record)
    assert.equal(structure?.purpose,'fact')
    const recall = forgetScore => renderMemory({text:record.text,structure,forgetScore}).text
    assert.equal(recall(1),full)
    assert.equal(recall(0.4),scene+'（细节有点模糊了）')
    assert.equal(recall(0.25),home+'（细节有点模糊了）')
    assert.equal(recall(0.1),'只记得聊过「宁波」（具体记不清了）')
  } else {
    assert.equal(mode,'empty')
    assert.equal(core.countFacts(),0)
    for (const table of ['memory_pool','memory_revision','memory_raw']) {
      assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0)
    }
  }
} finally {store.close()}
