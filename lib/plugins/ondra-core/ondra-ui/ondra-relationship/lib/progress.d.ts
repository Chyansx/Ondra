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
/**
 * 用空谷内的互动积累描述角色近期的感受。低分只是缺少记录，不能据此
 * 否认 Skill 中原有的身份和经历，也不推断用户的意愿或替角色决定说法。
 */
export declare function relationshipContext(d: Dimensions): string;
