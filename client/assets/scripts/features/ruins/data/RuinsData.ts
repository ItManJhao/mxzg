/** 诸神遗迹的同源关卡配置与服务端冻结回执。星数以单次最佳的目标组合为准。 */
import type { RankingEntry } from "../../ranking/data/RankingData";

export interface RuinsReward {
    readonly itemId: number;
    readonly quantity: number;
}

export interface RuinsGuard {
    readonly idx: number;
    readonly team: number;
    readonly position: number;
    readonly templateId: number;
    readonly level: number;
    readonly star: number;
    readonly hpRate: number;
    readonly attackRate: number;
}

export interface RuinsMission {
    readonly missionId: number;
    readonly chapter: number;
    readonly level: number;
    readonly targets: readonly number[];
    readonly firstReward: readonly RuinsReward[];
    readonly reward: readonly RuinsReward[];
    readonly requireFighting: number;
    readonly guards: readonly RuinsGuard[];
}

export interface RuinsChest {
    readonly rewardId: number;
    readonly chapter: number;
    readonly needStar: number;
    readonly rewards: readonly RuinsReward[];
}

export interface RuinsRules {
    readonly freeCount: number;
    readonly buyLimit: number;
    readonly buyPrice: number;
    readonly unlockStars: readonly number[];
    readonly missions: readonly RuinsMission[];
    readonly chests: readonly RuinsChest[];
    readonly targets: readonly { targetId: number; language: number }[];
}

export interface RuinsState {
    readonly roleId: string;
    readonly maxChapter: number;
    readonly maxLevel: number;
    readonly sumStar: number;
    readonly canChallengeCount: number;
    readonly buyCount: number;
    readonly buyLimit: number;
    readonly buyPrice: number;
    readonly levels: readonly { missionId: number; bestTargets: readonly number[] }[];
    readonly claimedRewardIds: readonly number[];
    readonly requiredRoleLevel: number;
    readonly requiredWorldLevel: number;
    readonly resetAtSeconds: number;
    readonly assetRevision: number;
}

export interface RuinsRankState {
    readonly roleId: string;
    readonly entries: readonly RankingEntry[];
    readonly own: RankingEntry;
}

export interface RuinsReceipt {
    readonly requestId: string;
    readonly roleId: string;
    readonly assetRevision: number;
    readonly state: RuinsState;
}

export interface RuinsChallengeReceipt extends RuinsReceipt {
    readonly missionId: number;
    readonly won: boolean;
    readonly firstClear: boolean;
    readonly battleReports: readonly { scenario: string; outcome: string }[];
    readonly completedTargets: readonly number[];
    readonly bestTargets: readonly number[];
    readonly canChallengeCount: number;
    readonly rewards: readonly RuinsReward[];
}
