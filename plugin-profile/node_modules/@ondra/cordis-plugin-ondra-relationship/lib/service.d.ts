import { type DailyRow, type RelationRow } from './types.js';
import { type StorePort } from './storage.js';
import type { ConfigShape } from './settings.js';
export { DEFAULT_PEER, type RelationRow } from './types.js';
export interface ServiceDeps {
    store?: StorePort;
    log: {
        info(...args: unknown[]): void;
        warn(...args: unknown[]): void;
    };
    settings: ConfigShape;
    now?: () => number;
    activePersona?: () => string | undefined;
}
export declare class RelationshipService {
    private readonly deps;
    private db?;
    private readonly rows;
    private readonly days;
    private ownerPersona?;
    constructor(deps: ServiceDeps);
    private now;
    ensure(): boolean;
    /** 旧存档没有角色标识。首次激活的角色认领 owner 原行及其日额，其余角色单独记。 */
    private peerFor;
    get peerId(): string;
    private fetch;
    read(peer?: string): RelationRow;
    readDaily(peer: string, day: string): DailyRow;
    private writeDaily;
    /** 日额、去重号、关系在同一事务提交。读取失败时绝不用默认数值覆盖存档。 */
    touch(peer?: string, replyKey?: string, repliedToShare?: boolean): RelationRow;
    recordExchange(personaId: string, replyKey: string, repliedToShare?: boolean): RelationRow | undefined;
    stage(peer?: string): number;
    snapshot(peer?: string): Readonly<{
        stageLabel: string;
        peerId: string;
        personaId: string;
        interactions: number;
        stage: number;
        knownDays: number;
        stageSince: number;
        firstSeenAt: number;
        updatedAt: number;
        familiarity: number;
        affection: number;
        trust: number;
        intimacy: number;
    }>;
    /** 普通对话和主动开场传入本轮角色。临时提示不进入人格前缀或会话历史。 */
    context(personaId: string): string;
    /** 发起与送达都复查。只看熟悉程度、冷却和额度，不把阶段当作权限。 */
    checkProactive(now?: number, personaId?: string | undefined): {
        ok: boolean;
        reason: string;
    };
    /** 兼容先预留再确认的调用方。桌面仅在送达后调用 recordProactive。 */
    mayProactive(now?: number): {
        ok: boolean;
        reason: string;
    } | {
        reserved: boolean;
        used: number;
        cap: number;
        ok: boolean;
        reason: string;
    };
    recordProactive(now?: number, personaId?: string | undefined): void;
    confirmProactive(_messageId: string, now?: number): {
        ok: boolean;
        used: number;
    };
    releaseProactive(reason: string, now?: number): {
        ok: boolean;
        used: number;
    };
    silence(now?: number): number;
    get availableNow(): boolean;
    get serviceKey(): string;
}
