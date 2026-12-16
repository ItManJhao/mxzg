/** 在线奖励状态、领取回执与页面入口契约。时长以秒为单位，普通轨与月卡二领共用档位。 */
export type OnlineRewardTrack = 1 | 2;
export type OnlineRewardAction = "waiting" | "normal" | "double" | "guide" | "claimed";

export interface OnlineRewardTierData {
    readonly tierId: number;
    readonly incrementSeconds: number;
    readonly requiredSeconds: number;
    readonly rewardItemId: number;
    readonly rewardCount: number;
    readonly normalClaimed: boolean;
    readonly doubleEligible: boolean;
    readonly doubleClaimed: boolean;
}

export interface OnlineRewardState {
    readonly roleId: string;
    readonly serverTimeSeconds: number;
    readonly onlineSeconds: number;
    readonly completed: boolean;
    readonly hasActiveMonthCard: boolean;
    readonly tiers: readonly OnlineRewardTierData[];
}

export interface OnlineRewardClaimReceipt {
    readonly requestId: string;
    readonly roleId: string;
    readonly tierId: number;
    readonly track: OnlineRewardTrack;
    readonly assetRevision: number;
    readonly actual: unknown;
    readonly bonusMailQueued: boolean;
    readonly state: OnlineRewardState;
}

export interface OnlineRewardViewArgs {
    readonly openMonthCard: () => void;
}
