import { type RelationRow } from './types.js';
type RecordRow = Record<string, unknown>;
export interface StorePort {
    ensureTable(spec: unknown): {
        issues?: Array<{
            code: string;
            detail: string;
        }>;
    };
    select(table: string, query: unknown): RecordRow[];
    upsert(table: string, row: RecordRow): unknown;
    runSql(sql: string, params: unknown[]): unknown;
    tableExists?(table: string): boolean;
    transaction?<T>(write: () => T): T;
}
export declare function count(value: unknown): number;
export declare function selectRow(store: StorePort, table: string, column: string, value: string): RecordRow;
export declare function decode(peerId: string, row: RecordRow, now: number, legacy?: RecordRow): RelationRow;
export declare function encode(row: RelationRow): {
    peer_id: string;
    persona_id: string;
    trust: number;
    affection: number;
    intimacy: number;
    familiarity: number;
    interactions: number;
    contact_days: number;
    last_active_day: number;
    segment_units: number;
    segment_active_ms: number;
    heart_talks: number;
    stage: number;
    stage_since: number;
    known_days: number;
    first_seen_at: number;
    updated_at: number;
};
/** 与补列、视图更新同一事务。旧表只读，已有四维值的行不会二次导入。 */
export declare function importLegacy(store: StorePort, now: number): void;
/** 维持旧视图字段顺序。名称只来自 STAGE_ZH，不向 SQL 插入任何会话数据。 */
export declare const RELATIONSHIP_VIEW: string;
export {};
