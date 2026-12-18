/** 成长礼包的服务端档位、每日奖励和页面入参。充值与门槛均以人民币分计。 */
import type { PromotionShellArgs } from "./PromotionData";

export interface GrowthGiftItem {
    readonly itemId: number;
    readonly quantity: number;
}

export interface GrowthGiftTierState {
    readonly tierId: number;
    readonly needRecharge: number;
    readonly showNeedRecharge: number;
    readonly visible: boolean;
    readonly unlocked: boolean;
    readonly purchased: boolean;
    readonly costDiamonds: number;
    readonly rewards: readonly GrowthGiftItem[];
}

export interface GrowthGiftState {
    readonly roleId: string;
    readonly totalRecharge: number;
    readonly currentTierId: number;
    readonly nextTierNeedRecharge: number;
    readonly supremeCardActive: boolean;
    readonly dailyClaimed: boolean;
    readonly dailyRewards: readonly GrowthGiftItem[];
    readonly tiers: readonly GrowthGiftTierState[];
}

/** 两类交易只消费请求编号和成交时的快照，到账展示由全局推送负责。 */
export interface GrowthGiftReceipt {
    readonly requestId: string;
    readonly state: GrowthGiftState;
}

export type GrowthGiftPageArgs = Pick<PromotionShellArgs, "account" | "openItemInfo"> & {
    readonly openRechargeShop: () => void;
    readonly openSupremeMonthCard: () => void;
};
