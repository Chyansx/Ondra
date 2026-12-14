import { DAILY_CAP, DAY_MS } from './types.js';
/** 最短停留期保留原五档的节奏。相识可以靠日常累积，后续各档要有多个维度的积累。 */
export const STAGE_GATES = Object.freeze([
    { stage: 2, days: 1, familiarity: 0.15, affection: 0.10, trust: 0.15, intimacy: 0 },
    { stage: 3, days: 3, familiarity: 0.30, affection: 0.20, trust: 0.30, intimacy: 0.08 },
    { stage: 4, days: 14, familiarity: 0.55, affection: 0.40, trust: 0.55, intimacy: 0.20 },
    { stage: 5, days: 30, familiarity: 0.80, affection: 0.65, trust: 0.80, intimacy: 0.40 },
]);
export function unit(value, fallback = 0) {
    return typeof value === 'number' && Number.isFinite(value)
        ? Math.max(0, Math.min(1, value))
        : fallback;
}
/** 一次有效来回。只用已发生的相处信号，不从字数、关键词或沉默推断感情。 */
export function advance(row, daily, at, rate, repliedToShare) {
    const gain = Math.max(0, Math.min(rate, DAILY_CAP.up - daily.trustGain));
    const returning = row.interactions > 0 && daily.lastSpokeAt === 0;
    const continuing = daily.lastSpokeAt > daily.lastProactiveAt
        && at >= daily.lastSpokeAt && at - daily.lastSpokeAt < 30 * 60_000;
    // 同一份每日预算。常回来慢慢熟悉，接住一次主动分享更影响好感，
    // 同一次交谈中持续交流更影响亲密度。短聊也能积累，久别不扣分。
    const dimensions = {
        familiarity: unit(row.familiarity + gain * (returning || !row.interactions ? 1 : 0.8)),
        affection: unit(row.affection + gain * (repliedToShare ? 1 : returning ? 0.85 : 0.6)),
        trust: unit(row.trust + gain),
        intimacy: unit(row.intimacy + gain * (continuing || repliedToShare ? 0.8 : 0.4)),
    };
    const gate = STAGE_GATES[row.stage - 1];
    const promote = gate && at - row.stageSince >= gate.days * DAY_MS
        && dimensions.familiarity >= gate.familiarity && dimensions.affection >= gate.affection
        && dimensions.trust >= gate.trust && dimensions.intimacy >= gate.intimacy;
    const next = {
        ...row,
        ...dimensions,
        stage: promote ? gate.stage : row.stage,
        stageSince: promote ? at : row.stageSince,
        knownDays: Math.max(row.knownDays, Math.floor((at - row.firstSeenAt) / DAY_MS)),
        interactions: row.interactions + 1,
        updatedAt: at,
    };
    return { next, gain };
}
/** 四条相互独立的相处分寸，不把阶段名、分数、命令式台词写进角色。 */
export function relationshipContext(d) {
    const familiarity = d.familiarity < 0.15 ? '还在了解对方，不预设共同经历。'
        : d.familiarity < 0.55 ? '说话可以放松些，顺着聊过的话题接下去。'
            : '彼此熟悉，有确切来由的称呼、默契可以自然沿用。';
    const affection = d.affection < 0.25 ? '给对方留出空间。'
        : d.affection < 0.65 ? '可以自然地关心对方在意的事。'
            : '很在意对方，有合适的事也愿意主动分享。';
    const trust = d.trust < 0.25 ? '不急于交底。'
        : d.trust < 0.7 ? '可以坦率说出自己的看法。'
            : '相处安心，愿意说出自己的顾虑和不同意见。';
    const intimacy = d.intimacy < 0.15 ? '私人话题让对方先开口。'
        : d.intimacy < 0.4 ? '对方愿意聊时，可以多谈一点自己的感受。'
            : '可以在当前身份允许的范围内直接表达牵挂。';
    return '【相处分寸】' + familiarity + affection + trust + intimacy
        + '沿用既定身份和说话习惯，尊重对方这次的意愿。可以表达小情绪，不争吵、不用自伤或威胁要求对方留下。无需复述这些说明。';
}
