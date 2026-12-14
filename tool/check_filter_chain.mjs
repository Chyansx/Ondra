#!/usr/bin/env node
// 关系进度已从输出过滤中移除。验证其余步骤的实际顺序、单步开关、硬红线与情绪表达。
const LIB = new URL('../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-filter-chain/lib/', import.meta.url);

const fail = [];
const ok = [];
const expected = [
    'strip-draft', 'ai-self-expose', 'hard-redline', 'relation-redline',
    'narration-trim', 'emotion-consistency', 'service-tone', 'length-fallback',
];

const { Filter } = await import(new URL('service.js', LIB));
const { STEP_IDS, STEP_SPECS } = await import(new URL('types.js', LIB));
const { PASSES } = await import(new URL('passes.js', LIB));
const settings = await import(new URL('settings.js', LIB));

const log = { info() {}, warn() {}, debug() {}, error() {} };
/** 造一个实例；三个上游一律给 undefined，让依赖步静默跳过（它们本来就该能缺席）。 */
const make = (cfg) => new Filter({
    settings: settings.completeConfig(cfg),
    log,
    now: () => Date.now(),
    persona: () => undefined,
    express: () => undefined,
    gateway: () => undefined,
});

// 1. 对外声明、实现、执行顺序必须一致。重复句检测属于最终兜底。
if (STEP_IDS.join('>') === expected.join('>') &&
    STEP_SPECS.every(({ id, order }, i) => expected[i] === id && order === i && typeof PASSES[id] === 'function'))
    ok.push('输出过滤步骤与声明一致');
else
    fail.push('检查过滤步骤的声明、顺序及实现');

// 顺序由 STEP_IDS 决定，抽一次 run 的报告看它是否照 STEP_IDS 走。
const probe = make({}).run({ text: '一句话。' });
const order = probe.steps.map(s => s.step);
if (order.join('>') === STEP_IDS.join('>'))
    ok.push(`跑动顺序与 STEP_IDS 一致（${order.length} 步）`);
else
    fail.push(`跑动顺序与 STEP_IDS 不一致：跑的是 ${order.join('>')}`);

// ── 2. disabled 单步开关 ──────────────────────────────────────────────────
const disabledProc = settings.completeConfig({ disabled: ['service-tone'] }).disabled;
if (JSON.stringify(disabledProc) === '["service-tone"]')
    ok.push('disabled 归一化正确');
else
    fail.push(`disabled 归一化异常：${JSON.stringify(disabledProc)}`);
// 脏值必须被丢掉，否则一个空格就会让某步被莫名关闭。
const dirty = settings.completeConfig({ disabled: ['service-tone', 42, '  ', ''] }).disabled;
if (dirty.length === 1 && dirty[0] === 'service-tone')
    ok.push('disabled 丢掉非字符串与空串');
else
    fail.push(`disabled 未过滤脏值：${JSON.stringify(dirty)}`);

const DRAFT = '首先，让我来分析一下这个问题。其次，这是第二句。';
const full = make({ styleCleanup: true }).run({ text: DRAFT });
const offStep = make({ styleCleanup: true, disabled: ['strip-draft'] }).run({ text: DRAFT });
if (full.text.includes('首先')) fail.push('主动开启套话过滤后没有去掉草稿句');
if (full.steps.length - offStep.steps.length === 1)
    ok.push(`关掉一步后步数减一（${full.steps.length} → ${offStep.steps.length}）`);
else
    fail.push(`关掉 strip-draft 后步数没少：${full.steps.length} → ${offStep.steps.length}`);
// 关掉之后那一句必须留下——只看步数会漏掉「跳过了但别处又删了」。
if (offStep.text.includes('首先'))
    ok.push('关掉 strip-draft 后草稿句确实保留');
else
    fail.push(`关掉 strip-draft 后草稿句仍被删：${JSON.stringify(offStep.text)}`);

// ── 3. 唯 ③ 硬红线终止整轮 ────────────────────────────────────────────────
const hard = make({ redlinePatterns: ['第二句'] }).run({ text: DRAFT });
if (hard.hardCut === true)
    ok.push('硬红线命中后 hardCut=true');
else
    fail.push('硬红线命中后 hardCut 仍为 false——手册要求 terminate');
if (hard.steps.length === expected.indexOf('hard-redline') + 1)
    ok.push(`硬红线命中后提前终止（跑 ${hard.steps.length} 步 / 共 ${STEP_IDS.length}）`);
else
    fail.push('硬红线命中时未在正确步骤终止');
// 终止的那一步本身必须被记录：先 break 再记账会让报告里只剩前两步。
if (hard.steps.some(s => s.step === 'hard-redline'))
    ok.push('硬红线自己出现在报告里');
else
    fail.push('硬红线没被记进 steps——报告里看不到它，读者会以为它没跑');
// 不命中时不许提前终止。
const clean = make({}).run({ text: DRAFT });
if (clean.hardCut === false && clean.steps.length === expected.length)
    ok.push('未命中硬红线时过滤链完整执行');
else
    fail.push(`未命中硬红线却提前终止：hardCut=${clean.hardCut}，步数=${clean.steps.length}`);

// ── 4. 单步异常不许冒泡 ──────────────────────────────────────────────────
//
// 造一次真实异常：把 persona 改成抛错，`envOf` 会在取人格时炸。
const boom = new Filter({
    settings: settings.completeConfig({}),
    log,
    now: () => Date.now(),
    persona: () => { throw new Error('模拟上游炸了'); },
    express: () => undefined,
    gateway: () => undefined,
});
try {
    const r = boom.run({ text: DRAFT });
    ok.push(`上游抛错时 run() 未冒泡（ok=${r.ok}）`);
}
catch (error) {
    fail.push(`上游抛错把 run() 打穿了：${error?.message ?? error}`);
}

// 5. 情绪过滤必须保留自然表达，去除内部数值与标签。
const emotionPass = PASSES['emotion-consistency'];
if (typeof emotionPass !== 'function') {
    fail.push('情绪过滤 emotion-consistency 没有执行体');
}
else {
    const mustStrip = [
        ['我的紧张度是 0.62。', '维度名 + 数值'],
        ['tension 0.4。', '英文字段名 + 数值'],
        ['arousal 0.7。', '英文字段名 + 小数'],
        ['我的情绪是难过。', '「我的情绪是 X」'],
        ['我现在的心情是：轻松。', '「心情是：X」'],
    ];
    let bad = 0;
    for (const [text, why] of mustStrip) {
        const out = emotionPass(text, { settings: {} });
        if (out.text.includes('0.62') || out.text.includes('0.4') || out.text.includes('0.7')
            || out.text.includes('难过') || out.text.includes('轻松')) {
            bad += 1;
            fail.push(`情绪过滤没拦下「${why}」：${JSON.stringify(text)} → ${JSON.stringify(out.text)}`);
        }
    }
    if (bad === 0)
        ok.push(`情绪过滤拦下 ${mustStrip.length} 类「报数值 / 报情绪」句式`);

    /*
     * 反向：正常表达情绪不能被删。这一步的全部意义是区分「她在表达」与
     * 「她在汇报自己的参数」，删多了等于让她不敢说话。
     */
    const mustKeep = ['我很紧张。', '今天风很大。', '我今天心情很好。', '有点难过，但还好。'];
    let keptBad = 0;
    for (const text of mustKeep) {
        const out = emotionPass(text, { settings: {} });
        if (out.text !== text) {
            keptBad += 1;
            fail.push(`情绪过滤误删正常表达：${JSON.stringify(text)} → ${JSON.stringify(out.text)}`);
        }
    }
    if (keptBad === 0)
        ok.push(`情绪过滤不误删 ${mustKeep.length} 条正常情绪表达`);
}

// ── 汇总 ─────────────────────────────────────────────────────────────────
for (const line of ok)
    console.log(`OK  ${line}`);
if (fail.length > 0) {
    console.error(`FAIL 输出过滤链：${fail.length} 项不合规 / ${ok.length} 项通过`);
    for (const line of fail)
        console.error(`  - ${line}`);
    process.exit(1);
}
console.log(`OK 输出过滤链门禁通过（${ok.length} 项断言）`);
process.exit(0);
