/** 英雄召唤池、服务器状态和报价的数据约定，由召唤 Controller、Model 和 View 共用。 */

/** 召唤池与操作次数，与角色服务的协议取值一致。 */
export type SummonPool = "NORMAL" | "FRIENDSHIP" | "ADVANCED" | "POINTS";

export type SummonCount = 1 | 10;

/** 显示完整召唤界面所需的服务器状态，老快照没有高级池字段。 */
export interface SummonDetails {
    /** 高级单抽下次免费时间，Unix 秒，零表示免费。 */
    readonly advancedFreeAtSeconds: number;
    /** 服务器已确认当前角色满足积分召唤的累计充值门槛。 */
    readonly pointsExchangeAvailable: boolean;
    /** 当前区服积分召唤的门槛。 */
    readonly pointRechargeRequired?: number;
    /** 当前角色适用的兑换积分数，缺失时使用基础配置。 */
    readonly pointsCost?: number;
    /** 已购祈愿资格有效期，Unix 秒，零表示未开通。 */
    readonly prayerEndsAtSeconds?: number;
}

/** 一次召唤的当前消耗，不提前修改背包或钱包。 */
export interface SummonQuote {
    /** 当前池的物品消耗种类。 */
    readonly itemId: number;
    /** 实际需要的券、友情点或积分。 */
    readonly items: number;
    /** 高级池用来补足的钻石。 */
    readonly diamonds: number;
    /** 单抽可使用本次免费资格。 */
    readonly free: boolean;
}
