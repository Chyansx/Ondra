export const RELATIONSHIP_SERVICE_KEY = 'ondra-relationship'
export const CONFIG_SECTION_ID = 'relationship'
export const TABLE_RELATIONSHIP = 'relationship'
export const TABLE_RELATIONSHIP_DAILY = 'relationship_daily'
export const DEFAULT_PEER = 'owner'
export const DAY_MS = 86_400_000

/** 阶段只记录长期里程碑。界面从视图读中文名，模型只看本轮相处线索。 */
export const STAGE_ZH: Readonly<Record<number, string>> = Object.freeze({
  1: '初识',
  2: '熟络',
  3: '亲近',
  4: '相知',
  5: '深厚',
})
export const STAGE_MAX = Object.keys(STAGE_ZH).length
export const DAILY_CAP = Object.freeze({ up: 0.06, down: -0.15 })

export interface Dimensions {
  familiarity: number
  affection: number
  trust: number
  intimacy: number
}

export interface RelationRow extends Dimensions {
  peerId: string
  personaId: string
  interactions: number
  stage: number
  knownDays: number
  stageSince: number
  firstSeenAt: number
  updatedAt: number
}

export interface DailyRow {
  key: string
  peerId: string
  day: string
  trustGain: number
  proactiveUsed: number
  lastProactiveAt: number
  lastSpokeAt: number
  lastReplyKey: string
  updatedAt: number
}

export function dailyKeyOf(peer: string, day: string): string {
  return peer + '|' + day
}

export function utcDayOf(at: number): string {
  return new Date(at).toISOString().slice(0, 10)
}

export const RELATIONSHIP_TABLE = Object.freeze({
  name: TABLE_RELATIONSHIP,
  columns: Object.freeze([
    Object.freeze({ name: 'peer_id', type: 'TEXT', notNull: true, primaryKey: true }),
    Object.freeze({ name: 'trust', type: 'REAL', notNull: true, default: '0.05' }),
    // Null distinguishes a pre-upgrade row from an explicit zero.
    Object.freeze({ name: 'familiarity', type: 'REAL' }),
    Object.freeze({ name: 'affection', type: 'REAL' }),
    Object.freeze({ name: 'intimacy', type: 'REAL' }),
    Object.freeze({ name: 'interactions', type: 'INTEGER', notNull: true, default: '0' }),
    Object.freeze({ name: 'persona_id', type: 'TEXT', notNull: true, default: "''" }),
    Object.freeze({ name: 'stage', type: 'INTEGER', notNull: true, default: '1' }),
    Object.freeze({ name: 'known_days', type: 'INTEGER', notNull: true, default: '0' }),
    Object.freeze({ name: 'stage_since', type: 'INTEGER', notNull: true, default: '0' }),
    Object.freeze({ name: 'first_seen_at', type: 'INTEGER', notNull: true, default: '0' }),
    Object.freeze({ name: 'updated_at', type: 'INTEGER', notNull: true, default: '0' }),
  ]),
  strict: true,
})
/** UTC 每日额度和已处理的回复号随存档保留。 */
export const RELATIONSHIP_DAILY_TABLE = Object.freeze({
  name: TABLE_RELATIONSHIP_DAILY,
  columns: Object.freeze([
    Object.freeze({ name: 'key', type: 'TEXT', notNull: true, primaryKey: true }),
    Object.freeze({ name: 'peer_id', type: 'TEXT', notNull: true }),
    Object.freeze({ name: 'day', type: 'TEXT', notNull: true }),
    Object.freeze({ name: 'trust_gain', type: 'REAL', notNull: true, default: '0' }),
    Object.freeze({ name: 'proactive_used', type: 'INTEGER', notNull: true, default: '0' }),
    Object.freeze({ name: 'last_proactive_at', type: 'INTEGER', notNull: true, default: '0' }),
    Object.freeze({ name: 'last_spoke_at', type: 'INTEGER', notNull: true, default: '0' }),
    Object.freeze({ name: 'last_reply_key', type: 'TEXT', notNull: true, default: "''" }),
    Object.freeze({ name: 'updated_at', type: 'INTEGER', notNull: true, default: '0' }),
  ]),
  strict: true,
})
