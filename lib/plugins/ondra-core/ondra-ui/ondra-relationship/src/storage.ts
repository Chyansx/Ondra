import { unit } from './progress.js'
import {
  DAY_MS, DEFAULT_PEER, STAGE_MAX, STAGE_ZH, TABLE_RELATIONSHIP, localDayOf, type RelationRow,
} from './types.js'

type RecordRow = Record<string, unknown>

export interface StorePort {
  ensureTable(spec: unknown): { issues?: Array<{ code: string; detail: string }> }
  select(table: string, query: unknown): RecordRow[]
  upsert(table: string, row: RecordRow): unknown
  runSql(sql: string, params: unknown[]): unknown
  tableExists?(table: string): boolean
  transaction?<T>(write: () => T): T
}

export function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0
}

export function selectRow(store: StorePort, table: string, column: string, value: string) {
  return store.select(table, { where: [{ column, op: 'eq', value }], limit: 1 })[0]
}

// 旧七阶只有一个 singleton。仅在没有五阶记录时，才换算其历史里程碑。
const LEGACY_STAGES = new Map([
  ['hostile', 1], ['probing', 2], ['crush', 3], ['possessive', 4],
  ['pathological', 4], ['sacrifice', 4], ['settled', 5],
])

// 只用于给缺字段的旧存档补值，与新版关系统计和主动联系的判据分开。
const LEGACY_MILESTONES = [
  { familiarity: 0.15, affection: 0.10, intimacy: 0 },
  { familiarity: 0.30, affection: 0.20, intimacy: 0.08 },
  { familiarity: 0.55, affection: 0.40, intimacy: 0.20 },
  { familiarity: 0.80, affection: 0.65, intimacy: 0.40 },
]

function nonnegative(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0
}

export function decode(peerId: string, row: RecordRow, now: number, legacy?: RecordRow): RelationRow {
  const stage = Math.min(STAGE_MAX, count(row.stage) || LEGACY_STAGES.get(String(legacy?.stage)) || 1)
  const milestone = LEGACY_MILESTONES[stage - 2]
  const firstSeenAt = count(row.first_seen_at) || count(legacy?.first_met_at)
    || now - count(row.known_days) * DAY_MS
  const interactions = count(row.interactions) || count(legacy?.interactions)
  const knownDays = count(row.known_days ?? Math.floor((now - firstSeenAt) / DAY_MS))
  const lastReplyAt = count(row.updated_at) || count(legacy?.updated_at)
  // 旧档没有用户开口日期。用最后一次关系更新防止当天再领回访，不从离线间隔补天数。
  const lastActiveDay = row.last_active_day == null && lastReplyAt && (interactions || knownDays)
    ? localDayOf(lastReplyAt) : count(row.last_active_day)
  // 旧五阶的信任值在界面已展示，保留原值。七阶只补缺项，不覆盖零值。
  return {
    peerId,
    personaId: String(row.persona_id ?? ''),
    trust: unit(row.trust, unit(legacy?.trust, 0.05)),
    affection: unit(row.affection, unit(legacy?.affection, milestone?.affection ?? 0.1)),
    intimacy: unit(row.intimacy, unit(legacy?.intimacy, milestone?.intimacy ?? 0)),
    familiarity: unit(row.familiarity, Math.max(milestone?.familiarity ?? 0.05, unit(interactions / 5000))),
    interactions,
    contactDays: nonnegative(row.contact_days), lastActiveDay,
    segmentUnits: count(row.segment_units),
    segmentActiveMs: count(row.segment_active_ms),
    heartTalks: count(row.heart_talks),
    stage,
    stageSince: count(row.stage_since) || count(legacy?.stage_entered_at) || firstSeenAt,
    knownDays,
    firstSeenAt,
    updatedAt: lastReplyAt || firstSeenAt,
  }
}

export function encode(row: RelationRow) {
  return {
    peer_id: row.peerId,
    persona_id: row.personaId,
    trust: row.trust,
    affection: row.affection,
    intimacy: row.intimacy,
    familiarity: row.familiarity,
    interactions: row.interactions,
    contact_days: row.contactDays,
    last_active_day: row.lastActiveDay,
    segment_units: row.segmentUnits,
    segment_active_ms: row.segmentActiveMs,
    heart_talks: row.heartTalks,
    stage: row.stage,
    stage_since: row.stageSince,
    known_days: row.knownDays,
    first_seen_at: row.firstSeenAt,
    updated_at: row.updatedAt,
  }
}

/** 与补列、视图更新同一事务。旧表只读，已有四维值的行不会二次导入。 */
export function importLegacy(store: StorePort, now: number) {
  const owner = selectRow(store, TABLE_RELATIONSHIP, 'peer_id', DEFAULT_PEER)
  if (owner?.familiarity != null) return
  const oldTable = 'emotion_relation_state'
  const legacy = store.tableExists?.(oldTable)
    ? selectRow(store, oldTable, 'id', 'singleton')
    : undefined
  if (!owner && !legacy) return
  store.upsert(TABLE_RELATIONSHIP, encode(decode(DEFAULT_PEER, owner ?? {}, now, legacy)))
}

/** 维持旧视图字段顺序。名称只来自 STAGE_ZH，不向 SQL 插入任何会话数据。 */
export const RELATIONSHIP_VIEW = `CREATE VIEW v_relationship AS
  SELECT peer_id, trust, stage, known_days, stage_since, first_seen_at, updated_at,
         persona_id, familiarity, affection, intimacy, interactions,
         CASE stage ${Object.entries(STAGE_ZH).map(([n, label]) => `WHEN ${n} THEN '${label}'`).join(' ')}
         END AS stage_label
    FROM relationship`
