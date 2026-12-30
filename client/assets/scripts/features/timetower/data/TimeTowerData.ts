/** 时空魔塔协议的只读投影。层数、评分、宝石星和结算明细都取自服务端。 */
export interface TimeTowerState {
    readonly roleId: string;
    readonly seasonWeek: string;
    readonly stage: number;
    readonly stageEndAtSeconds: number;
    readonly nextStartAtSeconds: number;
    readonly currentLayer: number;
    /** 历史最高通关层，不是塔顶。关卡上限取 TIME_TOWER_RULES.limit。 */
    readonly maxLayer: number;
    readonly remainingHearts: number;
    readonly maxHearts: number;
    readonly weekPass: number;
    readonly marks: readonly number[];
    readonly requiredRoleLevel: number;
    readonly requiredWorldLevel: number;
    readonly teamJewelStars: number;
    readonly nextRequiredJewelStars: number;
    readonly assetRevision: number;
}

export interface TimeTowerRankEntry {
    readonly rank: number;
    readonly roleId: string;
    readonly name: string;
    readonly level: number;
    readonly headId: number;
    readonly borderId: number;
    readonly currentLayer: number;
    readonly power: number;
    readonly reachedAt: number;
}

export interface TimeTowerRankState {
    readonly roleId: string;
    readonly seasonWeek: string;
    readonly entries: readonly TimeTowerRankEntry[];
    readonly own: TimeTowerRankEntry;
}

export interface TimeTowerReward {
    readonly itemId: number;
    readonly quantity: number;
}

export interface TimeTowerChallengeReceipt {
    readonly requestId: string;
    readonly seasonWeek: string;
    readonly mission: number;
    readonly won: boolean;
    readonly mark: number;
    readonly jumpedToMission: number;
    readonly jumpedCount: number;
    readonly state: TimeTowerState;
    readonly rewards: readonly TimeTowerReward[];
    readonly jumpRewards: readonly TimeTowerReward[];
    readonly battleReport: { readonly scenario: string; readonly outcome: string };
}
