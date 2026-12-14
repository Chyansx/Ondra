import { DAILY_CAP, DAY_MS, type DailyRow, type Dimensions, type RelationRow } from './types.js'

/** 最短停留期保留原五档的节奏。相识可以靠日常累积，后续各档要有多个维度的积累。 */
export const STAGE_GATES = Object.freeze([
  { stage: 2, days: 1, familiarity: 0.15, affection: 0.10, trust: 0.15, intimacy: 0 },
  { stage: 3, days: 3, familiarity: 0.30, affection: 0.20, trust: 0.30, intimacy: 0.08 },
  { stage: 4, days: 14, familiarity: 0.55, affection: 0.40, trust: 0.55, intimacy: 0.20 },
  { stage: 5, days: 30, familiarity: 0.80, affection: 0.65, trust: 0.80, intimacy: 0.40 },
])

export function unit(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : fallback
}

/** 一次有效来回。只用已发生的相处信号，不从字数、关键词或沉默推断感情。 */
export function advance(row: RelationRow, daily: DailyRow, at: number, rate: number, repliedToShare: boolean) {
  const gain = Math.max(0, Math.min(rate, DAILY_CAP.up - daily.trustGain))
  const returning = row.interactions > 0 && daily.lastSpokeAt === 0
  const continuing = daily.lastSpokeAt > daily.lastProactiveAt
    && at >= daily.lastSpokeAt && at - daily.lastSpokeAt < 30 * 60_000

  // 同一份每日预算。常回来慢慢熟悉，接住一次主动分享更影响好感，
  // 同一次交谈中持续交流更影响亲密度。短聊也能积累，久别不扣分。
  const dimensions: Dimensions = {
    familiarity: unit(row.familiarity + gain * (returning || !row.interactions ? 1 : 0.8)),
    affection: unit(row.affection + gain * (repliedToShare ? 1 : returning ? 0.85 : 0.6)),
    trust: unit(row.trust + gain),
    intimacy: unit(row.intimacy + gain * (continuing || repliedToShare ? 0.8 : 0.4)),
  }
  const gate = STAGE_GATES[row.stage - 1]
  const promote = gate && at - row.stageSince >= gate.days * DAY_MS
    && dimensions.familiarity >= gate.familiarity && dimensions.affection >= gate.affection
    && dimensions.trust >= gate.trust && dimensions.intimacy >= gate.intimacy
  const next: RelationRow = {
    ...row,
    ...dimensions,
    stage: promote ? gate.stage : row.stage,
    stageSince: promote ? at : row.stageSince,
    knownDays: Math.max(row.knownDays, Math.floor((at - row.firstSeenAt) / DAY_MS)),
    interactions: row.interactions + 1,
    updatedAt: at,
  }
  return { next, gain }
}

/**
 * 用空谷内的互动积累描述角色近期的感受。低分只是缺少记录，不能据此
 * 否认 Skill 中原有的身份和经历，也不推断用户的意愿或替角色决定说法。
 */
export function relationshipContext(d: Dimensions): string {
  const signals = [
    d.familiarity >= 0.55 ? '熟悉彼此的日常，聊到有记录的旧事时可以直接接着聊'
      : d.familiarity >= 0.15 ? '对日常话题逐渐熟悉，可以接住上回没聊完的部分' : '',
    d.affection >= 0.65 ? '很挂念对方的近况，合适时可以关心先前那件事的后续'
      : d.affection >= 0.25 ? '更在意对方的近况，留心对方随口提过的小事' : '',
    d.trust >= 0.7 ? '交流时很安心，愿意分享顾虑和不同看法'
      : d.trust >= 0.25 ? '表达自己看法时更自在' : '',
    d.intimacy >= 0.4 ? '愿意分享更私人的感受，聊到多深看对方的意愿'
      : d.intimacy >= 0.15 ? '开始愿意分享自己的感受' : '',
  ].filter(Boolean)
  return signals.length
    ? '【相处分寸】近期互动带来的感受，按角色设定取舍。' + signals.join('。') + '。'
    : '【相处分寸】本地互动记录尚少，原有关系和经历沿用角色设定。没约定亲疏时，从眼前的事聊起，看彼此的回应。'
}
