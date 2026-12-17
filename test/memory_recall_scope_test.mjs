import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pipeline, candidate } from './support/memory_pipeline.mjs'
import { apply as decay } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-decay/lib/index.js'
import { apply as dedupe } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-inject-dedupe/lib/index.js'
import { apply as forgetRight } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-forget-right/lib/index.js'
import { apply as graph } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-graph/lib/index.js'
import { apply as humanlike } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-humanlike/lib/index.js'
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
  humanlike(ctx, {})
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

test('同一版记忆从完整到场景、主干、话题逐层减少，聊天与历史窗口一致，原话和各版本保持原样', async t => {
  const day = 86400000
  const main = '用户和小禾计划拍短片，只有天气好才出门，目前还没定'
  const scene = '小禾想先拍一个长镜头，再录旁白'
  const detail = '两人暂约12月20日上午9点在白榆湾南门见面'
  const full = [main,scene,detail].join('。')
  const raw = full.replace('用户','我')
  const h = pipeline(t,{setup,batchSize:1,complete:()=>({facts:[
    candidate(main,raw,0,{purpose:'highlight',topic:'拍短片',scene,detail,kind:undefined}),
  ]})})
  await h.say(raw)
  assert.equal(h.requests.length,1)
  h.boot()
  const {core,ctx,db} = h
  const [record] = core.listFacts()
  assert.equal(record.text,full)
  const history = () => db.prepare('select * from memory_revision').all()
  const original = history()
  assert.equal(original.length,1)
  const recall = ctx.get('ondra-memory-recall')
  const prompt = ctx.get('ondra-prompt-inject')
  const query = '和小禾拍短片的事定了吗'
  const at = n => h.now()+n*day
  const inject = n => prompt.render({query,at:at(n)}).text
  assert.ok(inject(7).includes(full))
  assert.match(inject(8),/长镜头/)
  assert.doesNotMatch(inject(8),/12月|9点|白榆湾|南门/)
  assert.match(inject(120),/只有天气好才出门，目前还没定/)
  assert.doesNotMatch(inject(120),/长镜头|旁白|12月|南门/)
  assert.doesNotMatch(inject(180),/小禾|长镜头|南门/)
  recall.now = () => at(10)
  const read = () => recall.historyRows('current',1,{personaId:'alice',sessionId:'room'})[0].text
  for (const [score,level,visible] of [
    [0.55,'F',full], [0.35,'S',main+'。'+scene], [0.20,'H',main], [0.19,'T','只记得聊过「拍短片」'],
  ]) {
    core.scoreForFact = () => ({score})
    const [hit] = recall.search({text:query}).hits
    const suffix = level==='F' ? '' : level==='T' ? '（具体记不清了）' : '（细节有点模糊了）'
    assert.equal(hit.render,level)
    assert.equal(hit.rendered,visible+suffix)
    assert.equal(read(),hit.rendered)
    const line = inject(10)
    assert.ok(line.includes(hit.rendered),line)
    if (level !== 'F') assert.doesNotMatch(line,/南门|白榆湾|12月20日|9点/)
    if (level === 'T') assert.doesNotMatch(line,/小禾|天气|旁白|长镜头/)
  }
  assert.equal(core.getRaw(record.sourceRawId).text,raw)
  assert.deepEqual(history(),original)
  assert.deepEqual(core.getFact(record.id),record)
  const edited = core.revise(record.id,'用户已经取消拍短片的计划',at(11))
  assert.equal(core.structureOf(edited),undefined)
  assert.equal(history()[0].text,full)
  assert.equal(history()[1].tags,null)
  assert.doesNotMatch(inject(19),/白榆湾|天气|长镜头/)
})

test('同一批的附加句也校验数字，错误话题不注入，短句的否定和条件不因截止位置被截掉', async t => {
  const stable = '用户在长期独居之后，有自己一套庆祝节日的方式，除非能跟家里人坐在一起吃饭，否则不喜欢过生日'
  const line = '我准备了120张相纸。'+stable.replace('用户','我')+'。'
  const h = pipeline(t,{setup,batchSize:1,complete:()=>({facts:[
    candidate('用户准备了相纸',line,0,{purpose:'episode',detail:'用户准备了12张相纸'}),
    candidate(stable,line,0,{purpose:'fact',topic:'照片中的细节',summary:'不能进入聊天的假摘要'}),
  ]})})
  await h.say(line)
  const [record] = h.core.listFacts()
  assert.equal(h.core.countFacts(),1)
  assert.equal(record.text,stable)
  assert.equal(record.summary,stable)
  const old = h.core.addFact({text:stable+'。年末打算回家',category:'event',salience:20})
  const at = h.now()+10*86400000
  const recall = h.ctx.get('ondra-memory-recall')
  for (const score of [0.4,0.3,0.15]) {
    h.core.scoreForFact = () => ({score})
    for (const row of [record,old]) {
      const {rendered} = recall.displayOf(row,at)
      if (score>0.2) assert.ok(rendered.includes(stable),rendered)
      else assert.doesNotMatch(rendered,/生日|照片|相纸|摘要|年末/)
    }
  }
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

test('强度很低的受保护事实也按完整档陈述，激活难易不再改写详情或附加矛盾提示', t => {
  const h = pipeline(t,{setup(args) { setup(args); decay(args.ctx,{}) }})
  const text = '用户自称小玖'
  const at = h.now()-12*86400000
  const row = h.core.addFact({text,subject:'user',category:'person',salience:85,at})
  h.ctx.get('ondra-memory-pool').reassign(row.id,'fact','长期事实',at)
  const ui = view(h)
  const hit = ui.search('我是谁')[0]
  assert.ok(hit.strength<0.4)
  assert.equal(hit.render,'F')
  const line = ui.prompt('我是谁')
  assert.match(line,/小玖/)
  assert.doesNotMatch(line,/模糊|记不清|记不太清/)
})

function eventConversation(t, options = {}) {
  const h = pipeline(t,{batchSize:1,...options,setup(args) {
    setup(args)
    dedupe(args.ctx,{})
  }})
  const ledger = h.ctx.get('ondra-inject-dedupe')
  const begin = (query, opts={}) => ledger.begin({query,at:h.now(),conversationId:'room',...opts})
  function send(query,opts) {
    const b = begin(query,opts)
    assert.equal(ledger.commit(b.batchId).ok,true)
    return b.text
  }
  const add = (text,delta=0,subject='user') => h.core.addFact({text,subject,category:'event',kind:'episode',at:h.now()+delta})
  const connect = (from,to) => h.ctx.get('ondra-memory-graph').link({from:from.id,to:to.id,relation:'same_topic'})
  return {h,ledger,begin,send,add,connect}
}

test('换说法命中后，短追问会重新查到最新进展。最多两次且十分钟从最初发送起算', async t => {
  const lines = ['我把白榆湾那组照片投到海风影展了。','今天收到了入围邮件。','评委给了我银奖！']
  const facts = ['用户向海风影展投稿。','用户收到入围邮件。','用户获银奖。']
  const {h,ledger,begin,send,add} = eventConversation(t,{complete:(_,n)=>({facts:[
    candidate(facts[n-1],lines[n-1],0,{purpose:'episode',...(n===1
      ? {cues:['摄影比赛']} : {related:{ref:'R1',mode:'continue'}})}),
  ]})})
  await h.say(lines[0])
  await h.say(lines[1])
  add('最后一次去海边玩了。')
  const topic = '还记得我上次参加的摄影比赛吗？'
  const then = '那最后怎么样了？'
  assert.match(send(topic),/入围/)
  await h.say(lines[2])
  const aborted = begin(then)
  assert.match(aborted.text,/银奖/)
  assert.equal(ledger.discard(aborted.batchId).ok,true)
  for (const question of [then,'然后呢？']) {
    const text = send(question)
    assert.match(text,/银奖/)
    assert.match(text,/海风影展/)
    assert.doesNotMatch(text,/摄影比赛|入围|海边/)
  }
  assert.equal(send(then),'')
  const timed = (query,seconds) => send(query,{conversationId:'new',at:h.now()+seconds*1000})
  assert.match(timed(topic,0),/海风影展/)
  assert.match(timed('有下文吗？',599),/银奖/)
  assert.equal(timed(then,600),'')
})

test('已提交的唯一事件才可承接，换话题、换会话、换角色、压缩和来源失效都不能借旧事续问', t => {
  for (const stop of ['abort','preview','budget','supersede','switch','persona','session','anonymous','expiry',
    'compaction','changed','sealed','withdrawn','ambiguous','unrelated','no-event']) {
    const {h,ledger,begin,send,add,connect} = eventConversation(t)
    const start = add('用户报名了白榆湾影赛')
    const win = add('评委给了用户银奖',100)
    connect(start,win)
    const question = '上次的白榆湾影赛'
    let session = 'room'
    if (stop==='ambiguous') add('小禾报名了白榆湾影赛',200,'小禾')
    if (stop==='no-event') h.core.addFact({text:'用户喜欢深蓝色',category:'misc',kind:'fact'})
    if (stop==='abort') ledger.discard(begin(question).batchId)
    else if (stop==='preview') send(question,{userTurn:false})
    else if (stop==='budget') assert.equal(send(question,{budgetChars:1}),'')
    else if (stop==='anonymous') send(question,{conversationId:''})
    else if (stop==='supersede') {
      const pending = begin(question)
      send('中午吃什么')
      assert.equal(ledger.commit(pending.batchId).reason,'stale')
    } else if (stop==='no-event') assert.match(send('深蓝色'),/深蓝色/)
    else assert.match(send(question),/影赛/)
    if (stop==='switch') {
      h.core.notifySessionSwitch('room')
      h.core.notifySessionSwitch('other')
    }
    if (stop==='persona') h.select('bob')
    if (stop==='session') session = 'another'
    if (stop==='compaction') ledger.releaseAll('compaction')
    if (stop==='changed') h.core.revise(start.id,'用户决定改去打网球')
    if (stop==='sealed') h.core.seal(start.id)
    if (stop==='withdrawn') h.core.forget(start.id,'别再提起',{confirm:'forget',withdrawal:true})
    if (stop==='unrelated') {
      add('用户的快递送到了驿站')
      const changed = send('那快递最后怎么样了？')
      assert.match(changed,/驿站/)
      assert.doesNotMatch(changed,/影赛|银奖/)
    }
    const result = send('那后来呢？',{conversationId:session,at:h.now()+(stop==='expiry'?610000:0)})
    assert.doesNotMatch(result,/影赛|银奖|网球|深蓝色/,stop)
    if (stop==='unrelated') assert.match(result,/驿站/)
  }
})

test('追问不绕过原有的封存、主体、清晰度与中间节点检查，不向旁支扩散', t => {
  const {h,send,add,connect} = eventConversation(t)
  const root = add('用户报名了白榆湾影赛')
  const stage = add('入围资格赛',1)
  const end = add('参展作品获得银奖',2)
  const other = add('小禾去看了画展',3,'小禾')
  connect(root,stage)
  connect(stage,end)
  connect(root,other)
  const text = send('白榆湾影赛')
  assert.match(text,/影赛/)
  assert.doesNotMatch(send('然后呢？'),/小禾/)
  h.core.seal(stage.id)
  const response = send('那最后怎么样了？')
  assert.match(response,/影赛/)
  assert.doesNotMatch(response,/银奖|小禾|资格赛/)
})

test('同一事件的投稿和结果同时命中也能追问，较长检索词只能省去末词，不能靠单个相同词串题', async t => {
  const lines = ['我把在白榆湾拍的一组照片投给海风影展了。','评委公布名单，我得到了银奖。']
  const {h,send,add} = eventConversation(t,{complete:(_,n)=>({facts:[candidate(
    n===1?'用户向海风影展投稿。':'用户在海风影展拿到了银奖。',lines[n-1],0,{purpose:'episode',
      ...(n===1?{cues:['摄影展投稿','照片参展']}:{cues:['摄影比赛获奖','影展拿奖'],related:{ref:'R1',mode:'continue'}}),
    })]})})
  for (const line of lines) await h.say(line)
  const ui = view(h)
  for (const query of ['摄影器材','摄影课','篮球比赛','获奖了吗']) assert.deepEqual(ui.search(query),[],query)
  const byType = send('还记得我上次参加的摄影比赛吗？')
  assert.match(byType,/投稿/)
  assert.match(byType,/银奖/)
  assert.doesNotMatch(byType,/摄影比赛获奖/)
  const result = send('那最后怎么样了？')
  assert.match(result,/银奖/)
  assert.doesNotMatch(result,/投稿/)
  const byName = query=>send(query,{conversationId:'named'})
  assert.match(byName('还记得海风影展吗？'),/投稿/)
  assert.match(byName('然后呢？'),/银奖/)
  add('用户去年也去过另一届海风影展')
  const more = query=>send(query,{conversationId:'separate'})
  assert.match(more('海风影展'),/另一届/)
  assert.doesNotMatch(more('那最后怎么样了？'),/银奖|海风影展/)
})

test('影展名称只来自投稿时，撤回、封存或改口后不经获奖正文、索引、别名或下次提炼带回', async t => {
  const first = '我把在白榆湾拍的那组照片投给海风影展了。'
  const next = '评委把名单发出来了，我拿到了银奖！'
  for (const action of ['撤回','封存','更正','漏标关联','单独证实','仅详情']) {
    const result = action === '单独证实' ? '我在海风影展拿到了银奖！' : next
    const h = pipeline(t,{setup,batchSize:1,complete:(_,n)=>({facts:n===1 ?
      [candidate('用户把在白榆湾拍的一组照片投给海风影展。',first,0,{purpose:'episode'})] : n===2 ?
      [candidate(action==='仅详情'?'用户获银奖。':'评委公布名单，用户在海风影展拿到了银奖。',result,0,{
        purpose:'episode',cues:['摄影比赛获奖','影展拿奖'],detail:'活动是海风影展。',
        ...(action==='漏标关联'?{}:{related:{ref:'R1',mode:'continue'}}),
      })] : []})})
    const start = await h.say(first)
    const later = await h.say(result,undefined,'room',3*86400000)
    const rows = h.core.listFacts()
    const entry = rows.find(row=>row.sourceRawId===start.rawId)
    const win = rows.find(row=>row.sourceRawId===later.rawId)
    assert.equal(rows.length,2,action)
    assert.deepEqual(win.evidence.map(e=>e.rawId),[later.rawId])
    if (action==='仅详情') assert.equal(win.text,'用户获银奖。')
    const independent = action==='单独证实'
    if (!independent) assert.doesNotMatch(win.text + win.summary,/海风影展|白榆湾/)
    if (action!=='漏标关联') {
      const before = view(h).prompt('上次的摄影比赛')
      assert.match(before,/海风影展/,action)
      assert.match(before,/银奖/,action)
    }
    if (action==='更正') h.core.revise(entry.id,'用户改投松涛影展。',h.now()+5)
    else if (action==='封存') h.core.seal(entry.id)
    else {
      forgetRight(h.ctx,{})
      const forget = h.ctx.get('ondra-forget-right')
      const plan = forget.plan({kind:'fact',values:[entry.id],reason:'只撤回投稿'})
      forget.execute(plan,{confirm:'forget'})
    }
    for (const restart of [false,true]) {
      if (restart) h.boot()
      const ui = view(h)
      const request = h.core.projectModelRequest({messages:[{role:'user',content:ui.prompt('银奖')}]})
      const delivered = request.messages[0].content
      assert.match(delivered,/银奖/,action)
      assert.equal(delivered.includes('海风影展'),independent,action)
      if (!independent) {
        assert.doesNotMatch(delivered,/松涛|白榆湾/)
        assert.deepEqual(ui.search('摄影比赛'),[],action)
        assert.ok(!h.core.searchIndex('海风影展').some(hit=>hit.id===win.id))
        assert.doesNotMatch(ui.recognition.indexBlock().text,/海风影展/)
        const history = h.ctx.get('ondra-memory-recall').historyRows('current',10,{personaId:'alice',sessionId:'room'})
        assert.doesNotMatch(JSON.stringify(history),/海风影展/)
      }
      h.select('bob')
      assert.doesNotMatch(ui.prompt('银奖'),/银奖|海风/)
      h.select('alice')
    }
    await h.say('那银奖的事后面再说。')
    if (!independent) assert.doesNotMatch(h.requests[2].messages[0].content,/海风影展/)
    assert.equal(h.requests.length,3)
  }
})

test('换种说法只用完整线索查找原记忆和进展，重启后仍能用，聊天、历史和下一次提炼都不带别名', async t => {
  const first = '我把白榆湾那组照片投到海风影展了。'
  const result = '评委给了我银奖。'
  const h = pipeline(t,{setup,batchSize:1,complete:(_,n)=>({facts:n===1 ? [
    candidate('用户向海风影展投稿。',first,0,{purpose:'episode',cues:['摄影比赛','作品评选','参赛','水上漂流']}),
  ] : [candidate('用户获银奖。',result,0,{purpose:'episode',related:{ref:'R1',mode:'continue'}})]})})
  await h.say(first)
  await h.say(result)
  const leaks = /摄影比赛|作品评选|参赛|水上漂流/
  assert.doesNotMatch(h.requests[1].messages[0].content,leaks)
  h.boot()
  const {ctx,core} = h
  const ui = view(h)
  const event = core.listFacts().find(r=>r.text.includes('海风'))
  assert.deepEqual(core.structureOf(event).cues,['摄影比赛','作品评选','参赛'])
  assert.doesNotMatch(JSON.stringify(event),leaks)
  assert.deepEqual(ui.search('水上漂流'),[])
  assert.deepEqual(ui.search('那场篮球比赛呢'),[])
  const ball = core.addFact({category:'event',kind:'episode',text:'用户参加了篮球比赛'})
  const query = '还记得我上次参加的摄影比赛吗？'
  for (const text of [query,'那场摄影比赛呢','作品评选','参赛']) {
    const hits = ui.search(text)
    const a = hits.find(hit=>hit.id===event.id)
    assert.deepEqual(a?.paths.map(p=>p.channel),['cue'],text)
    assert.ok(hits.some(hit=>hit.rendered.includes('银奖')),text)
    assert.ok(!hits.some(hit=>hit.id===ball.id),text)
    assert.doesNotMatch(JSON.stringify(hits),leaks)
    const line = ui.prompt(text)
    assert.match(line,/海风影展/)
    assert.match(line,/银奖/)
    assert.doesNotMatch(line,leaks)
  }
  const recall = ctx.get('ondra-memory-recall')
  const history = recall.historyRows('current',10,{personaId:'alice',sessionId:'room'})
  assert.doesNotMatch(JSON.stringify(history),leaks)
  h.select('bob')
  assert.deepEqual(ui.search('摄影比赛'),[])
  h.select('alice')
  assert.ok(ui.search('作品评选').length)
  core.revise(event.id,'用户去了画室')
  assert.deepEqual(ui.search('作品评选'),[])
  assert.doesNotMatch(ui.prompt('那场摄影比赛呢'),/画室|影展|银奖/)
})

test('检索词不能冒充证据或沿用旧版，封存同一来源时也停止使用这些线索', async t => {
  const user = '我在宁波的店买了胶卷。'
  const h = pipeline(t,{setup,batchSize:1,complete:()=>({facts:[
    candidate('用户买了胶卷。','买了胶卷',0,{purpose:'episode',cues:['底片','底片','密码xxx']}),
    candidate('用户去了宁波。','我在宁波',0,{purpose:'episode',cues:['出差123','无效\n换行','旅行']}),
    candidate('用户去过巴黎。','没有这句话',0,{purpose:'episode',cues:['法国']}),
  ]})})
  await h.say(user)
  const rows = h.core.listFacts()
  assert.equal(rows.length,2)
  const ui = view(h)
  const photo = rows.find(r=>r.text.includes('胶卷'))
  const city = rows.find(r=>r.text.includes('宁波'))
  assert.deepEqual(h.core.structureOf(photo).cues,['底片'])
  assert.deepEqual(h.core.structureOf(city).cues,['旅行'])
  assert.equal(ui.search('底片')[0].id,photo.id)
  assert.deepEqual(ui.search('法国'),[])
  h.core.seal(city.id)
  assert.deepEqual(ui.search('底片'),[])
  assert.deepEqual(ui.search('旅行'),[])
  assert.equal(ui.search('胶卷')[0].id,photo.id)
  h.core.forget(photo.id,'撤回',{confirm:'forget',withdrawal:true})
  assert.deepEqual(ui.search('底片'),[])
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

test('问本人姓名时不带出宠物、角色和叫车，泛词与跨字段拼字不提供召回依据', t => {
  const h = pipeline(t,{setup})
  const {core,ctx} = h
  const ui = view(h)
  const me = core.addFact({text:'用户自称小玖',subject:'user',category:'person'})
  const pet = core.addFact({text:'用户的猫名字叫小白',subject:'user',category:'person'})
  core.addFact({text:'我叫小禾',subject:'self',category:'person'})
  core.addFact({text:'用户叫了一辆出租车',subject:'user',category:'daily'})
  core.addFact({text:'我的相机送去维修了',category:'event'})
  core.addFact({text:'用户喜欢画星空',summary:'谷雨日画画',category:'daily'})
  ctx.get('ondra-memory-graph').link({from:me.id,to:pet.id,relation:'same_topic'})
  for (const name of ['我是谁？','你还记得我叫什么名字吗','我的昵称呢']) {
    assert.deepEqual(ui.search(name).map(hit=>hit.id),[me.id])
    assert.match(ui.prompt(name),/小玖/)
    assert.doesNotMatch(ui.prompt(name),/小白|小禾|出租车/)
  }
  assert.match(ui.prompt('我的猫叫什么名字'),/小白/)
  for (const other of ['我的快递呢','喜欢什么','我之前说过什么','空谷']) {
    assert.deepEqual(ui.search(other),[],other)
    assert.doesNotMatch(ui.prompt(other),/小玖|小白|出租车|相机|星空/)
  }
})

test('依据具体原话补出别称，限当前版本和清晰度，不能拿相邻句、部分同名或私密材料补全', async t => {
  const quote = '相机又坏了，我送去维修了'
  const label = '小黑砖'
  const fact = '用户把相机送去维修'
  const run = async source => {
    const h = pipeline(t,{setup,batchSize:1,complete:()=>({facts:[candidate(fact,quote,0,{salience:25})]})})
    await h.say(source)
    return h
  }
  const h = await run('小黑砖那台'+quote+'。维修店在柳溪街。')
  const ui = view(h)
  const [row] = h.core.listFacts()
  assert.equal(row.text,fact)
  assert.equal(row.evidence[0].quote,quote)
  assert.match(ui.prompt('我的小黑砖呢'),/相机送去维修.*小黑砖那台相机/)
  assert.doesNotMatch(ui.prompt(label),/柳溪街|又坏了/)
  assert.doesNotMatch(ui.prompt('小黑猫呢'),/相机/)
  assert.doesNotMatch(ui.prompt('相机呢'),/小黑砖/)
  const faded = h.ctx.get('ondra-memory-recall').search({text:label,at:h.now()+8*86400000}).hits[0]
  assert.ok(faded && faded.render!=='F')
  assert.doesNotMatch(faded.rendered,/小黑砖/)
  h.select('bob')
  assert.deepEqual(ui.search(label),[])
  h.select('alice')
  h.core.revise(row.id,'相机已经换新')
  assert.deepEqual(ui.search(label),[])
  for (const original of [
    '小黑砖是我的耳机。'+quote, '不是小黑砖那台'+quote, '小黑砖那台'+quote+'，手机13800138000',
    '小黑砖那台相机是我的，另一台'+quote, '如果小黑砖那台'+quote+'呢？',
  ]) {
    const sample = await run(original)
    assert.deepEqual(view(sample).search(label),[],original)
  }
})

test('一条原话有多项事实，封存一项后不能再通过其他事实的长引文检索它', t => {
  const {core,ctx} = pipeline(t,{setup})
  const text = '小黑砖那台相机送修了。店在杨树巷。'
  const raw = core.appendTurn({role:'user',turnId:'one',sessionId:'room',text})
  const add = (body,quote) => core.addFact({category:'event',text:body,evidence:[{quote,source:'USER',rawId:raw.id}]})
  add('用户送修相机',text)
  const ref = add('维修店在杨树巷','店在杨树巷')
  const ui = view({ctx})
  assert.equal(ui.search('杨树巷').length,2)
  core.seal(ref.id)
  assert.deepEqual(ui.search('杨树巷'),[])
  assert.doesNotMatch(ui.prompt('相机'),/杨树巷/)
  assert.match(ui.prompt('送修相机'),/送修/)
})

test('明确追问经过时可沿同主题找到前后两跳，范围外的记录不能作为中间跳板', t => {
  const {core,ctx} = pipeline(t,{setup})
  const ui = view({ctx})
  const graph = ctx.get('ondra-memory-graph')
  const human = ctx.get('ondra-memory-humanlike')
  const event = text => core.addFact({category:'event',kind:'episode',subject:'user',text})
  const a = event('报名白榆湾影赛')
  const b = event('作品入围决选')
  const c = event('拿到了二等奖')
  const d = event('午饭吃了炒面')
  const e = event('餐馆在桂香路')
  for (const [from,to,relation] of [[a,b],[b,c],[a,d,'cooccur'],[d,e]]) {
    graph.link({from:from.id,to:to.id,relation:relation ?? 'same_topic',weight:0.9})
  }
  const ask = '上次白榆湾后来怎么样了'
  for (const q of [ask,'拿二等奖那次从头说说']) {
    const prompt = ui.prompt(q)
    for (const row of [a,b,c]) assert.ok(prompt.includes(row.text),prompt)
    assert.doesNotMatch(prompt,/炒面|桂香路/)
  }
  assert.doesNotMatch(ui.prompt('白榆湾'),/二等奖/)
  ctx.get('ondra-memory-pool').reassign(b.id,'hippocampus','等待核实')
  for (const legacy of [false,true]) {
    if (legacy) {
      const diffuse = graph.diffuse.bind(graph)
      graph.diffuse = (seeds,opts) => diffuse(seeds,{maxRings:opts.maxRings,minWeight:0})
    }
    assert.deepEqual(ui.search(ask).map(hit=>hit.id),[a.id])
    assert.doesNotMatch(ui.prompt(ask),/决选|二等奖|炒面|桂香路/)
    assert.deepEqual(human.ripple(a.id,{maxRings:3,sameTopicOnly:true}).items,[])
  }
})
