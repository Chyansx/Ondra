import { localDayOf, type Dimensions, type RelationRow } from './types.js'
import { DEFAULT_CONFIG } from './settings.js'

export const PROACTIVE_FAMILIARITY = 0.15
const STAGE_THRESHOLDS = [0.10, 0.22, 0.45, 0.78]

export function unit(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : fallback
}

/** 从已有读数继续走饱和曲线，不倒推旧存档聊过多少次，也没有每日截断。 */
function accumulate(value: number, amount: number, scale: number): number {
  const room = 1 - value
  return value + room * (room * amount / (scale + room * amount))
}

function timeWeight(days: number): number {
  return days + days * days / (days + 30)
}

function deepenTrust(value: number, amount: number): number {
  // 长期稳定相处的每日收益渐增，接近满值才放缓，保留后续成长空间。
  const direct = Math.min(amount, Math.max(0, 0.75 - value))
  return accumulate(value + direct, amount - direct, 0.25 ** 2)
}

/** 五阶段只读四维。长期短聊与长谈可以互补，单项高分不能取代相识和信任。 */
export function milestone(row: RelationRow, at: number): RelationRow {
  const closeness = (row.affection + row.intimacy) / 2
  const level = Math.min(row.familiarity, Math.cbrt(row.familiarity * row.trust * closeness))
  const threshold = STAGE_THRESHOLDS[row.stage - 1]
  if (threshold === undefined || level < threshold) return row
  return { ...row, stage: row.stage + 1, stageSince: Math.max(at, row.stageSince) }
}

const MINUTE_MS = 60_000
const SEGMENT_BREAK_MS = 20 * MINUTE_MS
const MAX_REPLY_GAP_MS = 3 * MINUTE_MS

// 一段内只结算累计权重的差，拆成多条发送不会反复获得开头的较高增量。
function expressionWeight(units: number): number {
  return 3 * units / (90 + units)
}

function conversationWeight(units: number, activeMs: number): number {
  // 无法判断用户一直在打字。每十个有效字符至多支持一分钟，防止几句应答抬高时长。
  const minutes = Math.min(activeMs / MINUTE_MS, units / 10)
  return Math.log1p(minutes / 4)
}

/** 以角色上次答完到用户本次开口的现实间隔计时。剧情推进和模型生成耗时均不算。 */
export function advance(row: RelationRow, now: number, rate: number, repliedToShare: boolean,
  receivedAt = now, expressionUnits?: number): RelationRow {
  const at = Math.max(now, row.updatedAt)
  const received = Number.isFinite(receivedAt) ? Math.min(at, receivedAt) : at
  const gap = row.interactions > 0 ? Math.max(0, received - row.updatedAt) : 0
  const added = typeof expressionUnits === 'number' && Number.isFinite(expressionUnits)
    ? Math.max(0, Math.trunc(expressionUnits)) : 0
  // 仅在回复成功后，按用户开口的本地日期记一次。旧调用方可能没传表达量，明确为零时不计。
  const active = expressionUnits === undefined || added > 0
  const day = active ? localDayOf(received) : row.lastActiveDay
  const newDay = day > row.lastActiveDay
  const credited = newDay && row.lastActiveDay > 0 ? 1 : 0
  // 某些旧档在首日显示 0 天，保留原读数直到再次实际交流。
  const knownDays = active ? Math.max(1, row.knownDays + Number(newDay)) : row.knownDays
  const contactDays = row.contactDays + credited
  const speed = rate / DEFAULT_CONFIG.trustPerTurn

  const continued = row.segmentUnits > 0 && gap < SEGMENT_BREAK_MS
  const previousUnits = continued ? row.segmentUnits : 0
  const previousMs = continued ? row.segmentActiveMs : 0
  const segmentUnits = previousUnits + added
  // 单次接话最多估计三分钟。主动开场本身不算用户陪伴，也不清空这一段已有的积累。
  const talking = continued && !repliedToShare && added > 0
  const segmentActiveMs = previousMs + (talking ? Math.min(Math.trunc(gap), MAX_REPLY_GAP_MS) : 0)
  const expression = expressionWeight(segmentUnits) - expressionWeight(previousUnits)
  const conversation = conversationWeight(segmentUnits, segmentActiveMs) - conversationWeight(previousUnits, previousMs)

  const familiarity = expression + 1.25 * conversation + 0.9 * credited
  const affection = credited + 0.06 * expression
  const intimacy = conversation + 0.08 * credited
  const trust = 0.0045 * (timeWeight(contactDays) - timeWeight(row.contactDays))
  const next: RelationRow = {
    ...row,
    familiarity: accumulate(row.familiarity, speed * familiarity, 0.95 * 90),
    affection: accumulate(row.affection, speed * affection, 0.90 * 48),
    trust: deepenTrust(row.trust, speed * trust),
    intimacy: accumulate(row.intimacy, speed * intimacy, 30),
    contactDays, segmentUnits, segmentActiveMs,
    lastActiveDay: newDay ? day : row.lastActiveDay,
    knownDays,
    interactions: row.interactions + 1,
    updatedAt: at,
  }
  return speed > 0 ? milestone(next, at) : next
}

export function growth(before: Dimensions, after: Dimensions): number {
  return (after.familiarity - before.familiarity) + (after.affection - before.affection)
    + (after.trust - before.trust) + (after.intimacy - before.intimacy)
}

/**
 * 一段谈心只补一份奖励。先按剩余空间给好感、信任、亲密，再按该段实际普通
 * 增量兜底，绝不因提炼延迟改用现在这轮的收益。原来来回的次数、时间保持不动。
 */
export function rewardHeartTalk(row: RelationRow, ordinary: number, at: number) {
  const factor = 1 / (1 + row.heartTalks / 4)
  const next = {
    ...row,
    affection: row.affection + (1 - row.affection) * 0.02 * factor,
    trust: row.trust + (1 - row.trust) * 0.05 * factor,
    intimacy: row.intimacy + (1 - row.intimacy) * 0.10 * factor,
    heartTalks: row.heartTalks + 1,
  }
  const extra = growth(row, next)
  // 原段已获得一份普通增量，额外至少补三份。先补情感维度，满了才用熟悉的余量。
  const minimumBonus = 3 * ordinary
  if (extra < minimumBonus) {
    const missing = minimumBonus - extra
    const room = (1 - next.affection) + (1 - next.trust) + (1 - next.intimacy)
    const share = room > 0 ? Math.min(1, missing / room) : 0
    next.affection += (1 - next.affection) * share
    next.trust += (1 - next.trust) * share
    next.intimacy += (1 - next.intimacy) * share
    if (missing > room) next.familiarity = unit(next.familiarity + (missing - room))
  }
  // 回执保留完整收益。旧档即使已有满值，面板也保持在 100% 以内。
  return { next: milestone(next, at), bonus: Math.max(minimumBonus, extra) }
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
