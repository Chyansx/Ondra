import { type DailyRow, type Dimensions, type RelationRow } from './types.js';
/** 最短停留期保留原五档的节奏。相识可以靠日常累积，后续各档要有多个维度的积累。 */
export declare const STAGE_GATES: readonly {
    stage: number;
    days: number;
    familiarity: number;
    affection: number;
    trust: number;
    intimacy: number;
}[];
export declare function unit(value: unknown, fallback?: number): number;
/** 一次有效来回。只用已发生的相处信号，不从字数、关键词或沉默推断感情。 */
export declare function advance(row: RelationRow, daily: DailyRow, at: number, rate: number, repliedToShare: boolean): {
    next: RelationRow;
    gain: number;
};
/** 四条相互独立的相处分寸，不把阶段名、分数、命令式台词写进角色。 */
export declare function relationshipContext(d: Dimensions): string;
