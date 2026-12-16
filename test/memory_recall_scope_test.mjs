import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pipeline, candidate } from './support/memory_pipeline.mjs'
import { apply as decay } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-decay/lib/index.js'
import { apply as dedupe } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-inject-dedupe/lib/index.js'
import { apply as graph } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-graph/lib/index.js'
import { apply as pool } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-pool/lib/index.js'
import { apply as vector } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-vector/lib/index.js'
import { apply as recognition } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-recognition/lib/index.js'
import { RecallRepository } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-recall/lib/service.js'
import { completeConfig as recallSettings } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-recall/lib/settings.js'
import { Injection } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-prompt-inject/lib/service.js'
import { completeConfig as injectionSettings } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-prompt-inject/lib/settings.js'

function setup({ctx, core, log, now}) {
  graph(ctx, {})
  pool(ctx, {})
  vector(ctx, {enabled:true, persist:true})
  recognition(ctx, {enable:true})
  const get = name => ctx.get('ondra-memory-' + name)
  const recall = new RecallRepository(core, get('graph'), get('vector'), get('recognition'), recallSettings({}),log,now)
  const sources = Object.fromEntries(['prospective','audit','core','recall','humanlike','decay','pool'].map(id=>[id,()=>get(id)]))
  ctx.provide('ondra-memory-recall', recall)
  ctx.provide('ondra-prompt-inject', new Injection({sources, log, now, settings:injectionSettings({})}))
}
function view(h) {
  const recall = h.ctx.get('ondra-memory-recall')
  const injection = h.ctx.get('ondra-prompt-inject')
  const vector = h.ctx.get('ondra-memory-vector')
  const recognition = h.ctx.get('ondra-memory-recognition')
  return {
    vector, recognition,
    search:text => recall.search({text}).hits,
    prompt:query => injection.render({query}).text,
  }
}

test('相同条数切角色和原地改口时，向量、再认、普通搜索和最终模型提示同步更新', t => {
  const h = pipeline(t, {setup})
  const {core,select} = h
  const ui = view(h)
  const a = core.addFact({text:'用户每年生日都去白榆湾看海',category:'event'})
  assert.ok(ui.search('每年生日去哪里看海').some(r=>r.id === a.id))
  assert.match(ui.prompt('每年生日去哪里看海'),/白榆湾/)
  assert.ok(ui.vector.search('白榆湾').some(r=>r.id===a.id))
  assert.match(ui.recognition.indexBlock().text,/白榆湾/)
  select('bob')
  const b = core.addFact({text:'用户正在学小提琴',category:'study'})
  assert.deepEqual(ui.search('每年生日去哪里看海'),[])
  assert.doesNotMatch(ui.prompt('每年生日去哪里看海'),/白榆湾|小提琴/)
  assert.doesNotMatch(ui.recognition.indexBlock().text,/白榆湾/)
  assert.ok(!ui.vector.search('白榆湾').some(r=>r.id===a.id))
  assert.match(ui.prompt('学小提琴'),/小提琴/)
  core.revise(b.id, '用户正在学弹钢琴')
  assert.doesNotMatch(ui.recognition.indexBlock().text,/小提琴/)
  assert.equal(ui.search('小提琴').length,0)
  assert.match(ui.prompt('学弹钢琴'),/钢琴/)
  select('alice')
  assert.match(ui.prompt('每年生日去哪里看海'),/白榆湾/)
  core.forget(a.id, '忘掉', {confirm:'forget'})
  assert.equal(ui.search('白榆湾').length,0)
  assert.doesNotMatch(ui.prompt('每年生日去哪里看海'),/白榆湾/)
  assert.doesNotMatch(ui.recognition.indexBlock().text,/白榆湾/)
})

test('同一次会话里只重新注入改过的记忆，迟到的旧请求也不能挡住新版本', t => {
  const h = pipeline(t, {setup(args) {
    setup(args)
    dedupe(args.ctx, {})
  }})
  const {core, ctx} = h
  const ledger = ctx.get('ondra-inject-dedupe')
  const date = core.addFact({text:'周五回宁波给外婆过生日',category:'event'})
  const cake = core.addFact({text:'给外婆过生日准备了栗子蛋糕',category:'food'})
  const ask = conversationId => ledger.begin({conversationId, query:'给外婆过生日', at:h.now()})
  const sent = ask('发完')
  assert.ok(sent.text.includes('周五') && sent.text.includes('栗子蛋糕'))
  ledger.commit(sent.batchId)
  const pending = ask('在途')
  assert.deepEqual(pending.ids, sent.ids)
  core.revise(date.id, '周六回宁波给外婆过生日')
  assert.equal(ledger.commit(pending.batchId).added,1)
  for (const session of ['发完','在途']) {
    const next = ask(session)
    assert.match(next.text,/周六/)
    assert.doesNotMatch(next.text,/周五|栗子蛋糕/)
    ledger.commit(next.batchId)
    assert.equal(ask(session).text,'')
  }
  const delayed = ask('撤回前')
  core.forget(date.id,'不记日期',{confirm:'forget'})
  ledger.commit(delayed.batchId)
  assert.deepEqual(ledger.snapshot('撤回前').recent, ['fact:'+cake.id])
})

test('送入模型与翻历史都按原话区分讲述者，更新时间不受后来又提起影响', async t => {
  const first = '周五回宁波给外婆过生日'
  const changed = '现在改为周六回宁波给外婆过生日'
  const friend = '我朋友阿沅刚办完摄影展'
  const h = pipeline(t, {setup, batchSize:1, complete:(_,step) => ({facts:step === 1 ? [
    candidate('用户周五回宁波给外婆过生日',first),
    candidate('阿沅刚办完摄影展',friend,1,{subject:'阿沅',category:'person',kind:'fact'}),
  ] : step === 2 ? [
    candidate('用户周六回宁波给外婆过生日',changed,0,{related:{ref:'R1',mode:'change'}}),
  ] : []})})
  await h.say(first,friend)
  await h.say(changed)
  const modifiedAt = h.now()
  const item = h.core.listFacts().find(r=>r.revisions===1)
  assert.ok(item)
  await h.say('吃午饭了',undefined,'room',7200000)
  h.core.reinforce(item.id,'mention',h.now())
  const ui = view(h)
  const text = ui.prompt('回宁波给外婆过生日')
  assert.match(text,/用户提过.*周六.*2 小时前更新/)
  assert.doesNotMatch(text,/周五|刚刚前/)
  assert.match(ui.prompt('阿沅的摄影展'),/你提过.*阿沅/)
  const rows = h.ctx.get('ondra-memory-recall').historyRows('current',10,{personaId:'alice',sessionId:'room'})
  assert.deepEqual(rows.find(r=>r.text.includes('周六')), {role:'user',at:modifiedAt,text:item.text})
  assert.equal(rows.find(r=>r.text.includes('摄影展')).role,'model')
  h.core.addFact({text:'公共图书馆周一闭馆',scope:'public',category:'event'})
  h.select('bob')
  const visible = ui.prompt('公共图书馆周一开吗')
  assert.match(visible,/共享记录.*图书馆/)
  assert.doesNotMatch(visible,/用户提过|你提过|摄影展|周六/)
})

test('有原话的当前版前七天不丢日期与末尾细节，回想不会续期，改口后按新版重新计算', t => {
  const h = pipeline(t, {setup(args) {
    setup(args)
    decay(args.ctx, {})
  }})
  const {core, ctx} = h
  const day = 86400000
  const began = h.now() - 50*day
  const query = '小禾在白榆湾拍短片'
  const text = '我和小禾将于2026年10月13日去白榆湾拍短片，先在南门碰头，再沿着海边的小路往前走，最后在灯塔收工。'
  const cite = (turnId, quote, at) => {
    const raw = core.appendTurn({turnId,role:'user',text:quote+'另有无关私事。',at})
    return [{source:'USER',quote,rawId:raw.id}]
  }
  const first = core.addFact({text,at:began,category:'event',kind:'episode',salience:30,evidence:cite('one',text,began)})
  const render = at => ctx.get('ondra-prompt-inject').render({query,at}).text
  assert.equal(first.important,false)
  for (const at of [began,began+7*day]) {
    const fresh = render(at)
    assert.ok(fresh.includes(text),fresh)
    assert.doesNotMatch(fresh,/某天|模糊|记不清|记不太清|无关私事/)
  }
  const approximate = render(began + 7*day + 1)
  assert.match(approximate, /将于某天去白榆湾/)
  const later = began + 42*day
  const faded = render(later)
  assert.match(faded, /小禾将去白榆湾/)
  for (const line of [approximate, faded]) {
    assert.equal(line.match(/模糊|记不清|记不太清/g)?.length, 1, line)
    assert.doesNotMatch(line, /2026年10月13日|无关私事/)
  }
  core.reinforce(first.id,'mention',later)
  assert.equal(core.strengthOf(core.getFact(first.id),later).clarity,0.5)
  assert.doesNotMatch(render(later),/2026年10月13日/)
  const revised = text.replace('10月13日','10月14日')
  const next = core.revise(first.id, revised, later, {evidence:cite('two','说错了，'+revised,later)})
  assert.equal(core.strengthOf(next,later).clarity,1)
  const current = render(later + 7*day)
  assert.ok(current.includes(revised),current)
  assert.doesNotMatch(current,/10月13日|模糊|记不清|无关私事/)
  assert.doesNotMatch(render(later + 8*day), /10月14日/)
  assert.equal(core.getFact(first.id).salience,30)
  h.select('bob')
  assert.doesNotMatch(render(later + day),/白榆湾|10月14日/)
  h.select('alice')
  core.forget(first.id,'撤回',{confirm:'forget'})
  assert.doesNotMatch(render(later + day),/白榆湾|10月14日/)
  const uncertain = core.addFact({text:'白榆湾拍短片时间为2026年11月18日',category:'event',salience:30})
  const unverified = ctx.get('ondra-memory-recall').search({text:query,at:h.now()}).hits.find(r=>r.id===uncertain.id)
  assert.ok(unverified)
  assert.doesNotMatch(unverified.rendered,/11月18日/)
})

test('查无关联时不塞入高分人名、日常和经验，指定姓名及明确共享仍可命中', t => {
  const h = pipeline(t, {setup})
  const ui = view(h)
  h.core.addFact({text:'用户自称梁秋',category:'person',salience:99,subject:'user'})
  h.core.addFact({text:'用户最近在家养了一只刺猬',category:'daily',salience:99})
  h.core.addFact({text:'调音前先松弦',category:'study',kind:'lesson',salience:98})
  const secret = '毕业以后打算去新西兰'
  const raw = h.core.appendTurn({turnId:'book', role:'user', text:'青石书店周末营业，' + secret})
  h.core.addFact({text:'青石书店周末营业',category:'event',scope:'public',rawId:raw.id,
    evidence:[{source:'USER',rawId:raw.id,quote:raw.text}]})
  assert.doesNotMatch(ui.prompt('最近天气怎么样'),/梁秋|刺猬|松弦|青石/)
  assert.match(ui.prompt('我叫什么名字'),/梁秋/)
  h.select('bob')
  assert.match(ui.prompt('青石书店什么时候营业'),/青石/)
  assert.doesNotMatch(ui.prompt(secret),/青石/)
  assert.deepEqual(h.core.searchIndex('新西兰'),[])
  assert.doesNotMatch(ui.prompt('我叫什么名字'),/梁秋/)
})

test('检索可用原话措辞，沿明确事件关联找到后续，不能借无关的共现、已撤回或缓冲池越界', async t => {
  const started = '和小禾把白榆湾的片子送去参加海风影展'
  const follow = '后来评委邀请我们去参加答辩了'
  const h = pipeline(t,{setup,batchSize:1, complete:(_,n) => ({facts:[n===1 ?
    candidate('用户与小禾参加海风影展', started) :
    candidate('评委邀请两人答辩',follow,0,{related:{ref:'R1',mode:'continue'},
      evidence:[{messageIndex:0,quote:follow},{messageIndex:1,quote:started}]})]})})
  await h.say(started)
  await h.say(follow)
  const ui = view(h)
  const rows = h.core.listFacts()
  const a = rows.find(row=>row.text.includes('影展'))
  const b = rows.find(row=>row.text.includes('答辩'))
  const c = h.core.addFact({text:'晚餐想吃炒饭',category:'daily'})
  const graph = h.ctx.get('ondra-memory-graph')
  graph.link({from:a.id,to:c.id,relation:'cooccur'})
  const distinct = h.core.addFact({text:'入围作品获得了评审奖',category:'event'})
  graph.link({from:a.id,to:distinct.id,relation:'same_topic'})
  const hits = ui.search('上次白榆湾的片子后来怎么样了')
  assert.ok(hits.some(r=>r.id===a.id))
  assert.ok(hits.some(r=>r.id===b.id))
  assert.ok(hits.some(r=>r.id===distinct.id && r.paths.some(p=>p.channel==='graph')))
  assert.ok(!hits.some(r=>r.id===c.id))
  assert.match(ui.prompt('海风影展'),/答辩/)
  const pool = h.ctx.get('ondra-memory-pool')
  pool.reassign(distinct.id,'hippocampus','测试')
  assert.doesNotMatch(ui.prompt('海风影展'),/炒饭|评审奖/)
  assert.ok(!ui.search('入围作品').some(r=>r.id===distinct.id))
  h.core.forget(b.id,'撤回后续',{confirm:'forget'})
  assert.doesNotMatch(ui.prompt('海风影展'),/答辩/)
})
