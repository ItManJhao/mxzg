/** 浮空岛上行会话对应的只读协议投影。伤害和资格直接来自服务端，前端不重算战果。 */
export interface FloatingIslandsRankEntry {
    readonly rank: number;
    readonly roleId: string;
    readonly name: string;
    readonly level: number;
    readonly headId: number;
    readonly borderId: number;
    readonly totalDamage: number;
    readonly bestDamage: number;
    readonly lastDamageAt: number;
}

export interface FloatingIslandsRankState {
    readonly roleId: string;
    readonly sessionDay: string;
    readonly serverTotalDamage: number;
    readonly entries: readonly FloatingIslandsRankEntry[];
    readonly own: FloatingIslandsRankEntry;
}

export interface FloatingIslandsState {
    readonly roleId: string;
    readonly sessionDay: string;
    readonly stage: number;
    readonly stageEndAtSeconds: number;
    readonly serverTotalDamage: number;
    readonly ownTotalDamage: number;
    readonly ownBestDamage: number;
    readonly remainingAttempts: number;
    readonly boughtCount: number;
    readonly maxBuyCount: number;
    readonly nextBuyPrice: number;
    readonly topThree: readonly FloatingIslandsRankEntry[];
    readonly requiredRoleLevel: number;
    readonly requiredWorldLevel: number;
    readonly assetRevision: number;
}

export interface FloatingIslandsReward {
    readonly itemId: number;
    readonly quantity: number;
}

export interface FloatingIslandsChallengeReceipt {
    readonly requestId: string;
    readonly sessionDay: string;
    readonly state: FloatingIslandsState;
    readonly damage: number;
    readonly bestDamage: number;
    readonly rewards: readonly FloatingIslandsReward[];
    readonly battleReport: { readonly scenario: string };
}

export interface FloatingIslandsBuyCountReceipt {
    readonly requestId: string;
    readonly sessionDay: string;
    readonly state: FloatingIslandsState;
    readonly boughtCount: number;
    readonly paidDiamonds: number;
}
