/** 英雄战令的权威状态、奖励轨与页面动作契约。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import type { AccountModel } from "../../account/AccountModel";
import type { RewardNotice } from "../../reward/data/RewardNoticeData";

export const HERO_PASS_PREMIUM_PRODUCT = "hero_pass_premium";

export type HeroPassTrack = "FREE" | "PREMIUM";
export const HERO_PASS_PERIODS = ["daily", "weekly", "season"] as const;
export type HeroPassPeriod = typeof HERO_PASS_PERIODS[number];

export interface HeroPassRewardData {
    readonly itemId: number;
    readonly quantity: number;
}

export interface HeroPassTierData {
    readonly level: number;
    readonly freeRewards: readonly HeroPassRewardData[];
    readonly premiumRewards: readonly HeroPassRewardData[];
    readonly freeClaimed: boolean;
    readonly premiumClaimed: boolean;
}

export type HeroPassTaskKind = "ACCEPT_TAVERN_TASK" | "ADVEN_GEM_BOX" | "ADVEN_LEVEL" | "ARENA_CHALLENGE_WIN"
    | "CHALLENGE_CLAN_DUNGEON" | "CLAN_DONATE" | "COMBINE_EQUIP" | "COMBINE_HERO" | "COMPLETE_TAVERN_TASK"
    | "DAILY_DUNGEON_CHALLENGE" | "DAY_ACTIVE" | "DUNGEON_CHALLENGE" | "FRIEND_GIFT" | "GEM_CONSUME" | "GEM_GAIN"
    | "GET_HERO" | "GODDESS_LEVEL_UP" | "GOLD_CONSUME" | "HERO_EXP_CONSUME" | "LOGIN" | "PROPHECY" | "QUICK_BATTLE"
    | "SUMMON" | "TOWER_CHALLENGE" | "WISH";

export interface HeroPassTaskData {
    readonly taskId: number;
    readonly periodKey: string;
    readonly kind: HeroPassTaskKind;
    readonly target: number;
    readonly goal: number;
    readonly progress: number;
    readonly xp: number;
    readonly claimed: boolean;
}

export interface HeroPassState {
    readonly roleId: string;
    readonly active: boolean;
    readonly unlocked: boolean;
    readonly unlockLevel: number;
    readonly seasonId: number;
    readonly turnIndex: number;
    readonly startsAtMs?: number;
    readonly endsAtMs?: number;
    readonly premiumUnlocked: boolean;
    readonly premiumProductId: string;
    readonly premiumPriceMinor: number;
    readonly premiumCurrency: string;
    readonly premiumBonusXp: number;
    readonly premiumImmediateRewards: readonly HeroPassRewardData[];
    readonly premiumPreviewRewards: readonly HeroPassRewardData[];
    readonly level: number;
    readonly maxLevel: number;
    readonly xp: number;
    readonly xpPerLevel: number;
    readonly diamondPerLevel: number;
    readonly dailyBonusXp: number;
    readonly hasClaimableReward: boolean;
    readonly hasClaimableTask: boolean;
    readonly tiers: readonly HeroPassTierData[];
    readonly dailyTasks: readonly HeroPassTaskData[];
    readonly weeklyTasks: readonly HeroPassTaskData[];
    readonly seasonTasks: readonly HeroPassTaskData[];
    readonly dailyEndsAtMs?: number;
    readonly weeklyEndsAtMs?: number;
}

export interface HeroPassRewardReceipt {
    readonly receiptId: string;
    readonly notice: RewardNotice;
    readonly status: HeroPassState;
}

export interface HeroPassViewArgs {
    readonly account: AccountModel;
    readonly openItemInfo: (owner: BaseView, itemId: number, quantity: number) => void;
    readonly openTask: (task: HeroPassTaskData) => boolean;
}

export type HeroPassDialogArgs = Pick<HeroPassViewArgs, "account" | "openItemInfo">;
