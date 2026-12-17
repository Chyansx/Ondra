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

test('同一批里生日当天的心情会过期，明确的偏好和反复发生的事各自保留证据', async t => {
  const parts = ['今天又要一个人过生日了，有点难过','其实我一直不喜欢过生日','每年过生日准备一桌菜最后都是自己吃']
  const facts = [
    candidate('用户今天独自过生日有点难过',parts[0],0,{category:'feeling',purpose:'mood'}),
    candidate('用户不喜欢过生日',parts[1],0,{category:'feeling',purpose:'fact'}),
    candidate('用户每年独自准备生日饭菜',parts[2],0,{purpose:'highlight'}),
  ]
  const h = pipeline(t, {setup, batchSize:1, complete:()=>({facts})})
  await h.say(parts.join('。'))
  const pool = h.ctx.get('ondra-memory-pool')
  const rows = facts.map(f => h.core.listFacts().find(r=>r.text===f.text))
  assert.equal(h.requests.length,1)
  assert.deepEqual(rows.map(r=>r.evidence[0].quote),parts)
  assert.deepEqual(rows.map(r=>pool.assignOf(r.id).pool),['emotion','fact','dailyCore'])
  assert.deepEqual(h.core.recallableIds(rows,h.now()+4*day),new Set([rows[1].id,rows[2].id]))
  h.core.forget(rows[1].id,'撤回偏好',{confirm:'forget',withdrawal:true})
  assert.ok(!h.core.canRecall(h.core.getFact(rows[1].id)))
  assert.ok(h.core.canRecall(h.core.getFact(rows[2].id)))
})

test('用户和角色分别记当下，按同句内原先顺序判断平复，重启和撤回不能让旧心情回来', async t => {
  const user = ['答辩前我非常紧张','现在已经平静下来了']
  const other = '我很开心，快去吃饭啦'
  const newer = '今天终于放松了'
  const mood = (s,i=0) => candidate(s,s,i,{subject:i?'self':'user',category:'feeling'})
  const h = pipeline(t, {setup,batchSize:1,complete:(_,n) => ({facts:n===1 ?
    [mood(user[1]),mood(other,1),mood(user[0])] : [mood(newer)]})})
  await h.say(user.join('，'),other)
  const current = () => new Set(h.ctx.get('ondra-memory-pool').slotHolders('emotion',h.now()).map(id=>h.core.getFact(id).text))
  assert.deepEqual(current(),new Set([user[1],other]))
  await h.say(newer)
  assert.deepEqual(current(),new Set([newer,other]))
  const row = h.core.listFacts().find(r=>r.text===newer)
  h.core.forget(row.id,'撤回',{confirm:'forget',withdrawal:true})
  h.boot()
  assert.deepEqual(current(),new Set([other]))
  assert.equal(h.core.recallableIds(h.core.listFacts(),h.now()+3*day).size,0)
})

test('旧格式仍核对身份与转述，普通事实不因同句的时间词被改作当前心情', async t => {
  const cases = [
    ['我今天沿河散步了','我今天沿河散步了','self','fact','dailyPartial',1],
    ['我叫了一碗面','我叫了一碗面','self','fact','dailyPartial',1],
    ['老师说这道题必须验算','这道题必须验算','study','lesson','skillExp'],
    ['老师说以后别提这件事了','以后别提这件事了','study','lesson','skillExp'],
    ['我不希望你再提我的前任','我不希望你再提我的前任','self','lesson','skillRule'],
    ['我今天才意识到自己一直不喜欢听歌','一直不喜欢听歌','feeling','fact','fact'],
    ['我从小到大都很怕天黑','我从小到大都很怕天黑','feeling','fact','fact'],
    ['我今天路过宁波南站','我今天路过宁波南站','place','episode','dailyPartial'],
  ]
  for (const [line,quote,category,kind,wanted,i=0] of cases) {
    const h = pipeline(t,{setup,batchSize:1,complete:()=>({facts:[candidate(quote,quote,i,{category,kind,subject:i?'self':'user'})]})})
    await h.say(i?'你今天做了什么':line,i?line:undefined)
    const row = h.core.listFacts()[0]
    assert.equal(h.ctx.get('ondra-memory-pool').assignOf(row.id).pool,wanted,line)
  }
})

test('条件里的双重否定可以换说法，真正反向的结论仍会被拦，也不能据此设立无条件的长期规则', async t => {
  const preference = '我不是不爱听建议，只是我说“让我抱怨会儿”的时候，你先别急着教我怎么做。'
  const paraphrase = '用户希望说“让我抱怨会儿”时，角色先听他说。他并非不爱听建议。'
  const status = '我还没拿到录取通知'
  const h = pipeline(t, {setup,batchSize:2,complete:()=>({facts:[
    candidate(paraphrase,preference,0,{purpose:'boundary',category:'self'}),
    candidate('用户不爱听建议',preference,0,{purpose:'fact'}),
    candidate('用户拿到了录取通知',status,1,{purpose:'episode'}),
  ]})})
  await h.say(preference)
  assert.equal((await h.say(status)).facts,1)
  const [record] = h.core.listFacts()
  assert.equal(record.text,paraphrase)
  assert.equal(h.core.sourceFor(record,record.evidence[0]).text,preference)
  assert.equal(h.ctx.get('ondra-memory-pool').assignOf(record.id).pool,'fact')
  assert.equal(h.extract.stats().rejected['polarity-conflict'],2)
})

test('不对旧档按正文重新猜测，自动分池、人工选择、封存、归档与原时间均保留', async t => {
  const lines = ['我从小就怕天黑','我从小就怕爬山','我从小就怕打雷','我从小就怕独处']
  const h = pipeline(t, {setup, batchSize:1, complete:(_,n) => ({facts:[
    candidate(lines[n-1],lines[n-1],0,{category:'feeling',kind:'fact'})]})})
  for (const s of lines) await h.say(s)
  const pool = h.ctx.get('ondra-memory-pool')
  const rows = lines.map(text=>h.core.listFacts().find(r=>r.text===text))
  for (const r of rows) pool.assign({factId:r.id,labels:['emotion'],at:r.createdAt})
  pool.reassign(rows[1].id,'emotion','人工指定')
  h.core.seal(rows[2].id)
  h.db.prepare("UPDATE memory_fact SET archived=1,status='dormant' WHERE id=?").run(rows[3].id)
  h.boot()
  const after = h.ctx.get('ondra-memory-pool')
  assert.equal(after.assignOf(rows[0].id).pool,'emotion')
  assert.equal(after.assignOf(rows[0].id).assignedAt,rows[0].createdAt)
  assert.equal(after.assignOf(rows[1].id).source,'manual')
  assert.equal(h.core.getFact(rows[2].id).status,'quarantined')
  assert.equal(h.core.getFact(rows[3].id).status,'dormant')
  assert.equal(after.assignOf(rows[3].id).pool,'emotion')
})

test('同一偏好的话题标签和旧 kind 变化不再改变用途，正常提炼和无判重路径均保留到重启后', async t => {
  for (const direct of [false,true]) {
    const text = '用户一直不喜欢过生日'
    const line = '我今天才意识到自己一直不喜欢过生日'
    const variants = [['feeling','episode'],['daily','fact'],['event','lesson'],['person'],['misc'],['其他']]
    const h = pipeline(t,{setup,batchSize:1,direct,complete:(_,n) => {
      const [category,kind] = variants[n-1]
      return {facts:[candidate(text,line,0,{purpose:'fact',category,kind})]}
    }})
    for (const [i] of variants.entries()) {
      h.select('owner'+i)
      await h.say(line)
    }
    h.boot()
    for (const [i] of variants.entries()) {
      h.select('owner'+i)
      const [r] = h.core.listFacts()
      assert.equal(h.core.structureOf(r)?.purpose,'fact',h.warnings.join('\n'))
      assert.equal(r.kind,'fact')
      assert.equal(r.channel,'fact')
      assert.equal(h.ctx.get('ondra-memory-pool').assignOf(r.id).pool,'fact')
      assert.equal(h.core.canRecall(r,h.now()+50*day),true)
    }
    assert.equal(h.requests.length,variants.length)
  }
})

test('用途决定普通分池，模型无法靠一个标签把转述升为铁律、把一次出门升为永久身份，或放开判敏', async t => {
  const cases = [
    ['以前每次都紧张，眼下已经平静了','event','mood','emotion'],
    ['上次搬家那天很难过','feeling','episode','dailyPartial'],
    ['我一般五点收工','event','highlight','dailyCore'],
    ['老师说先读题再答题','daily','lesson','skillExp'],
    ['我叫岑溪，平时在旧书店上班。刚才骑车去河堤拍了张落日。','self','identity','core',1,'我叫岑溪，平时在旧书店上班。'],
    ['我的电话是13800138000','daily','fact','hippocampus'],
    ['我今天沿河散步了','self','identity','dailyPartial',1],
    ['我替你取个名字叫晚晚','self','identity','fact'],
    ['以后别叫我全名','self','boundary','skillRule'],
    ['老师说以后别提这件事','self','boundary','fact',0,'以后别提这件事'],
    ['今天别问我这件事','self','boundary','fact',0,'别问我这件事'],
  ]
  const h = pipeline(t,{setup,batchSize:1,complete:(_,n) => {
    const [s,category,purpose,,i=0,quote=s] = cases[n-1]
    return {facts:[candidate(i ? quote : s,quote,i,{category,purpose,subject:i?'self':'user',kind:undefined})]}
  }})
  for (const [s,,,pool,i,quote=s] of cases) {
    await h.say(i?'你呢':s,i?s:undefined)
    const r = h.core.listFacts().find(r=>r.text===(i ? quote : s))
    assert.ok(r,s+' '+h.warnings.join('\n'))
    assert.equal(h.ctx.get('ondra-memory-pool').assignOf(r.id).pool,pool,s)
  }
})
