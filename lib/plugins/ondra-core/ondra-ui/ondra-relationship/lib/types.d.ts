export declare const RELATIONSHIP_SERVICE_KEY = "ondra-relationship";
export declare const CONFIG_SECTION_ID = "relationship";
export declare const TABLE_RELATIONSHIP = "relationship";
export declare const TABLE_RELATIONSHIP_DAILY = "relationship_daily";
export declare const DEFAULT_PEER = "owner";
export declare const DAY_MS = 86400000;
/** 阶段只记录长期里程碑。界面从视图读中文名，模型只看本轮相处线索。 */
export declare const STAGE_ZH: Readonly<Record<number, string>>;
export declare const STAGE_MAX: number;
export declare const DAILY_CAP: Readonly<{
    up: 0.06;
    down: -0.15;
}>;
export interface Dimensions {
    familiarity: number;
    affection: number;
    trust: number;
    intimacy: number;
}
export interface RelationRow extends Dimensions {
    peerId: string;
    personaId: string;
    interactions: number;
    stage: number;
    knownDays: number;
    stageSince: number;
    firstSeenAt: number;
    updatedAt: number;
}
export interface DailyRow {
    key: string;
    peerId: string;
    day: string;
    trustGain: number;
    proactiveUsed: number;
    lastProactiveAt: number;
    lastSpokeAt: number;
    lastReplyKey: string;
    updatedAt: number;
}
export declare function dailyKeyOf(peer: string, day: string): string;
export declare function utcDayOf(at: number): string;
export declare const RELATIONSHIP_TABLE: Readonly<{
    name: "relationship";
    columns: readonly (Readonly<{
        name: "peer_id";
        type: "TEXT";
        notNull: true;
        primaryKey: true;
    }> | Readonly<{
        name: "trust";
        type: "REAL";
        notNull: true;
        default: "0.05";
    }> | Readonly<{
        name: "familiarity";
        type: "REAL";
    }> | Readonly<{
        name: "affection";
        type: "REAL";
    }> | Readonly<{
        name: "intimacy";
        type: "REAL";
    }> | Readonly<{
        name: "interactions";
        type: "INTEGER";
        notNull: true;
        default: "0";
    }> | Readonly<{
        name: "persona_id";
        type: "TEXT";
        notNull: true;
        default: "''";
    }> | Readonly<{
        name: "stage";
        type: "INTEGER";
        notNull: true;
        default: "1";
    }> | Readonly<{
        name: "known_days";
        type: "INTEGER";
        notNull: true;
        default: "0";
    }> | Readonly<{
        name: "stage_since";
        type: "INTEGER";
        notNull: true;
        default: "0";
    }> | Readonly<{
        name: "first_seen_at";
        type: "INTEGER";
        notNull: true;
        default: "0";
    }> | Readonly<{
        name: "updated_at";
        type: "INTEGER";
        notNull: true;
        default: "0";
    }>)[];
    strict: true;
}>;
/** UTC 每日额度和已处理的回复号随存档保留。 */
export declare const RELATIONSHIP_DAILY_TABLE: Readonly<{
    name: "relationship_daily";
    columns: readonly (Readonly<{
        name: "key";
        type: "TEXT";
        notNull: true;
        primaryKey: true;
    }> | Readonly<{
        name: "peer_id";
        type: "TEXT";
        notNull: true;
    }> | Readonly<{
        name: "day";
        type: "TEXT";
        notNull: true;
    }> | Readonly<{
        name: "trust_gain";
        type: "REAL";
        notNull: true;
        default: "0";
    }> | Readonly<{
        name: "proactive_used";
        type: "INTEGER";
        notNull: true;
        default: "0";
    }> | Readonly<{
        name: "last_proactive_at";
        type: "INTEGER";
        notNull: true;
        default: "0";
    }> | Readonly<{
        name: "last_spoke_at";
        type: "INTEGER";
        notNull: true;
        default: "0";
    }> | Readonly<{
        name: "last_reply_key";
        type: "TEXT";
        notNull: true;
        default: "''";
    }> | Readonly<{
        name: "updated_at";
        type: "INTEGER";
        notNull: true;
        default: "0";
    }>)[];
    strict: true;
}>;
