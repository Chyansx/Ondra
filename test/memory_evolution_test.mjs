import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pipeline, candidate } from './support/memory_pipeline.mjs'
import { apply as graph } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-graph/lib/index.js'
import { apply as openPool } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-memory-pool/lib/index.js'

const fact = (text, quote, category='place', options={}) =>
  candidate(text, quote, 0, {kind:'fact',category,...options})
const body = request => request.messages[0].content
const target = mode => ({related:{ref:'R1', mode}})
const setup = ({ctx}) => {graph(ctx, {}); openPool(ctx, {})}

const day = 86400000
const episode = (text, quote, extra) => candidate(text,quote,0,{purpose:'episode',...extra})

test('零共同用词的面试、录用和入职只建立进展关联，原话、旧版本以及无关的修相机各自独立', async t => {
  const turns = [
    ['我今天去面试了。在榆树街。','用户参加了面试。',{detail:'在榆树街。'}],
    ['我的相机送去修了。','用户的相机送修。'],
    ['收到录用通知了！','用户收到录用通知。',{related:{ref:'R2',mode:'continue'}}],
    ['明天就要正式入职了。','用户即将正式入职。',target('continue')],
  ]
  const h = pipeline(t, {setup, batchSize:1, complete:(_,n) => {
    const [quote,text,extra] = turns[n-1]
    return {facts:[episode(text,quote,extra)]}
  }})
  const raw = []
  for (const [i,[line]] of turns.entries())
    raw.push((await h.say(line,undefined,'room',[1000,day,day,4*day][i])).rawId)
  assert.match(body(h.requests[2]),/R1.*相机.*continueOnly.*\nR2.*面试.*"daysAgo":2.*continueOnly/)
  assert.doesNotMatch(body(h.requests[2]),/榆树街/)
  assert.match(body(h.requests[3]),/R1.*录用通知/)
  assert.doesNotMatch(body(h.requests[3]),/R3/)
  h.boot()
  const rows = h.core.listFacts()
  assert.equal(rows.length,4,JSON.stringify(h.warnings))
  const [interview,camera,offer,job] = raw.map(id=>rows.find(r=>r.sourceRawId===id))
  assert.ok(rows.every(row=>row.revisions===0 && row.evidence.length===1))
  const map = h.ctx.get('ondra-memory-graph')
  const chain = () => map.diffuse([interview.id],{maxRings:2}).visited
  assert.deepEqual(chain(),[interview.id,offer.id,job.id],JSON.stringify(h.warnings))
  assert.deepEqual(map.neighbors(camera.id),[])
  assert.equal(map.edgeOf(offer.id,job.id,'continuation').approved,false)
  h.select('bob')
  assert.deepEqual(chain(),[])
  h.select('alice')
  h.core.revise(job.id,'用户更正为明天去志愿活动。')
  assert.deepEqual(chain(),[interview.id,offer.id])
  assert.deepEqual(map.relatedness([job.id],[offer.id]),{})
  h.core.seal(offer.id)
  assert.deepEqual(chain(),[interview.id])
})

test('近期事件只供续接，不能被拿去改写，也不能用失效、跨会话或跨角色的证据建立关联', async t => {
  const old = '我去面试了。'
  const news = '收到录用通知了！'
  for (const stop of ['change','correct','subject','session','owner','expired','sealed','manual','in-flight','invalid']) {
    const h = pipeline(t,{setup,batchSize:1,complete:(_,n) => {
      if (n===1) return {facts:[episode('用户参加了面试。',old)]}
      if (stop==='in-flight') h.core.seal(saved.id)
      return {facts:[episode('用户收到录用通知。',stop==='invalid' ? '并未说过' : news,{
        subject:stop==='subject'?'小禾':'user',...target(['correct','change'].includes(stop)?stop:'continue'),
      })]}
    }})
    await h.say(old)
    const saved = h.core.listFacts()[0]
    if (stop==='owner') h.select('bob')
    if (stop==='sealed') h.core.seal(saved.id)
    if (stop==='manual') h.core.revise(saved.id,'用户自己写下的面试。')
    await h.say(news,undefined,stop==='session'?'elsewhere':'room',stop==='expired'?15*day:day)
    if (['session','owner','expired','sealed','manual'].includes(stop)) assert.doesNotMatch(body(h.requests[1]),/面试/,stop)
    else assert.match(body(h.requests[1]),/continueOnly/,stop)
    h.select('alice')
    const graph = h.ctx.get('ondra-memory-graph')
    assert.deepEqual(graph.neighbors(saved.id),[],stop)
    assert.equal(h.core.getFact(saved.id).revisions,stop==='manual'?1:0,stop)
    if (stop==='invalid' || stop==='in-flight') assert.equal(h.core.countFacts(),1,stop)
  }
})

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

test('跨批事件保留两端独立的证据，旧话只用于核对前情，忘掉后续不能连带撤回报名', async t => {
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
  const signup = rows.find(row => row.sourceRawId === first.rawId)
  assert.deepEqual(progress.evidence.map(e=>e.rawId),[last.rawId])
  assert.deepEqual(signup.evidence.map(e=>e.rawId),[first.rawId])
  assert.doesNotMatch(progress.text,/白榆湾/)
  assert.ok(!rows.some(row => row.text.includes('重抄')))
  const map = h.ctx.get('ondra-memory-graph')
  assert.ok(map.edgeOf(signup.id,progress.id,'continuation'))
  h.core.forget(progress.id,'只撤回入围',{confirm:'forget',withdrawal:true})
  h.boot()
  assert.equal(h.core.getRaw(first.rawId).text,start)
  assert.equal(h.core.canRecall(h.core.getFact(signup.id)),true)
  assert.equal(h.core.getRaw(last.rawId),undefined)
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

test('模型都建议修改时，只有同一安排的明确改期会替换，不能从新状况推断旧安排取消', async t => {
  const first = '我每周六上午学钢琴'
  const second = '用户每周六下午学钢琴'
  for (const [line,replace] of [
    ['我每周六上午改成下午学钢琴了',true],
    ['我把每周六的钢琴课从上午改到下午了',true],
    ['我现在每周六下午还要学钢琴',false],
    ['后来我每周六下午也学钢琴',false],
    ['我想把每周六的钢琴课从上午改到下午，可以吗？',false],
    ['我没有把每周六的钢琴课从上午改到下午',false],
    ['这周六临时改成下午学钢琴，下周照旧',false],
    ['我的同学每周六上午改成下午学钢琴了',false],
    ['我把每周六小陈的钢琴课从上午改到下午了',false],
    ['我把每周六上午的英语课改到下午，钢琴课照旧',false],
    ['我每周六下午改成学钢琴了',false],
  ]) {
    const h = pipeline(t,{setup, batchSize:1, complete:(_,n) => ({facts:[n === 1 ?
      fact('用户每周六上午学钢琴',first,'study') : fact(second,line,'study',target('change'))]})})
    await h.say(first)
    const original = h.core.listFacts()[0]
    await h.say(line)
    const rows = h.core.listFacts({state:'active'})
    assert.match(body(h.requests[1]),/R1/,line)
    assert.equal(h.core.getFact(original.id).text,replace ? second : original.text,line)
    assert.equal(h.core.factAt(original.id,original.createdAt).text,original.text)
    if (replace) assert.equal(rows.length,1,line)
    else {
      assert.ok(rows.some(row=>row.text===original.text),line)
      if (/还要|也学/.test(line)) {
        assert.ok(rows.some(row=>row.text===second && h.core.canRecall(row)),line)
      } else {
        assert.ok(!rows.some(row=>row.text === second && h.core.canRecall(row)),line)
      }
    }
  }
})

test('原话被截掉限定语、只出差或用户已人工订正过时，保留原住址和人工版本', async t => {
  for (const manual of [false,true]) {
    const lines = ['我住在宁波海曙区','现在我住在宁波北仑区，只出差两天。','我的住址已经从宁波江北区改成宁波奉化区了']
    const h = pipeline(t,{setup,batchSize:1,complete:(_,n) => ({facts:[fact(
      ['用户住在宁波海曙区','用户住在宁波北仑区','用户住在宁波奉化区'][n-1],
      lines[n-1].split('，')[0],'place',n === 1 ? {} : target('change'))]})})
    await h.say(lines[0])
    const id = h.core.listFacts()[0].id
    if (manual) h.core.revise(id,'用户住在宁波江北区',h.now()+1)
    const before = h.core.getFact(id)
    await h.say(lines[1])
    assert.equal(h.core.getFact(id).text,before.text)
    const trip = h.core.listFacts().find(r=>r.id!==id)
    assert.equal(h.ctx.get('ondra-memory-pool').assignOf(trip.id).pool,'hippocampus')
    assert.equal(h.core.canRecall(trip),false)
    if(manual) {
      assert.throws(()=>h.core.revise(id,'模型想改成海曙区',h.now(),{by:'model'}))
      await h.say(lines[2])
      assert.equal(h.core.getFact(id).text,before.text)
      assert.equal(h.core.getFact(id).revisions,1)
    }
  }
})

test('跨批更名、搬家和明确改期都指向新值，旧原话各自留存', async t => {
  const changes = [
    ['我家猫叫团子','我家猫从团子改叫汤圆了','用户家猫叫团子','用户家猫叫汤圆','person'],
    ['我住在宁波江北区','我已经搬到宁波鄞州区了','用户住在宁波江北区','用户住在宁波鄞州区','place'],
    ['我和小禾准备2026年12月20日拍短片','我和小禾改成2026年12月22日拍短片','用户与小禾将于2026年12月20日拍短片','用户与小禾将于2026年12月22日拍短片','event'],
  ]
  for(const [first,last,a,b,category] of changes) {
    const h = pipeline(t,{setup,batchSize:1,complete:(_,n)=>({facts:[
      n===1 ? fact(a,first,category) : fact(b,last,category,target('change'))]})})
    const original=await h.say(first)
    const replaced=await h.say(last)
    assert.deepEqual(h.core.listFacts().map(r=>r.text),[b])
    assert.deepEqual(h.db.prepare('SELECT source_raw_id FROM memory_revision ORDER BY version').all().map(v=>v.source_raw_id),
      [original.rawId,replaced.rawId])
  }
})

test('补充只允许扩写完整事实，前缀相同不能把草莓改成草莓味饼干', async t => {
  for (const [old,next,merge] of [['我喜欢吃草莓','我喜欢吃草莓味饼干',false],
    ['我喜欢喝手冲咖啡','我喜欢喝手冲咖啡，尤其是浅烘的耶加雪菲',true]]) {
    const h = pipeline(t,{batchSize:1,complete:(_,n) => {
      const line=n===1?old:next
      return {facts:[fact(line.replace('我','用户'),line,'food')]}
    }})
    await h.say(old)
    await h.say(next)
    const rows=h.core.listFacts()
    assert.equal(rows.length,merge?1:2,next)
    if(merge) assert.equal(new Set(rows[0].evidence.map(item=>item.rawId)).size,2)
  }
})

test('用户钉住后即使有明确改期，也保留钉住的内容和单独待核实的新记录', async t => {
  const h = pipeline(t,{setup,batchSize:1, complete:(_,n)=>({facts:n===1 ?
    [fact('用户每周一学画','我每周一学画','study')]:
    [fact('用户每周二学画','我每周一改成周二学画','study',target('change'))]})})
  await h.say('我每周一学画')
  const saved = h.core.listFacts()[0]
  h.ctx.provide('ondra-memory-audit',{isPinned:id=>id===saved.id})
  await h.say('我每周一改成周二学画')
  assert.equal(h.core.getFact(saved.id).revisions,0)
  assert.equal(h.core.listFacts().length,2)
  assert.deepEqual(h.core.listFacts().filter(row=>h.core.canRecall(row)).map(row=>row.text),['用户每周一学画'])
})
