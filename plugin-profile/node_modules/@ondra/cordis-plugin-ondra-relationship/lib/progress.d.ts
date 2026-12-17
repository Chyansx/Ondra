import { type Dimensions, type RelationRow } from './types.js';
export declare const PROACTIVE_FAMILIARITY = 0.15;
export declare function unit(value: unknown, fallback?: number): number;
/** 五阶段只读四维。长期短聊与长谈可以互补，单项高分不能取代相识和信任。 */
export declare function milestone(row: RelationRow, at: number): RelationRow;
/** 以角色上次答完到用户本次开口的现实间隔计时。剧情推进和模型生成耗时均不算。 */
export declare function advance(row: RelationRow, now: number, rate: number, repliedToShare: boolean, receivedAt?: number, expressionUnits?: number): RelationRow;
export declare function growth(before: Dimensions, after: Dimensions): number;
/**
 * 一段谈心只补一份奖励。先按剩余空间给好感、信任、亲密，再按该段实际普通
 * 增量兜底，绝不因提炼延迟改用现在这轮的收益。原来来回的次数、时间保持不动。
 */
export declare function rewardHeartTalk(row: RelationRow, ordinary: number, at: number): {
    next: RelationRow;
    bonus: number;
};
/**
 * 用空谷内的互动积累描述角色近期的感受。低分只是缺少记录，不能据此
 * 否认 Skill 中原有的身份和经历，也不推断用户的意愿或替角色决定说法。
 */
export declare function relationshipContext(d: Dimensions): string;
