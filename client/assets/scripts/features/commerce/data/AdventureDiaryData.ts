/** 029 冒险日记的服务端状态、领取回执及页面装配契约。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import type { RewardNotice } from "../../reward/data/RewardNoticeData";
import type { HeroPassRewardData } from "./HeroPassData";

export type AdventureDiaryTaskKind = "ACCEPT_TAVERN_TASK_STAR_HIGH" | "ARENA_CHALLENGE"
    | "CHALLENGE_CLAN_DUNGEON" | "CLAN_DONATE" | "COMBINE_EQUIP" | "DAILY_DUNGEON_CHALLENGE"
    | "FRIEND_GIFT" | "GET_HERO" | "GODDESS_LEVEL_UP" | "LOGIN" | "PASS_ADVEN" | "PROPHECY" | "QUICK_BATTLE"
    | "SUMMON" | "TOWER_CHALLENGE" | "WISH";

export interface AdventureDiaryTaskData {
    readonly taskId: number;
    readonly periodKey: string;
    readonly kind: AdventureDiaryTaskKind;
    readonly target: number;
    readonly goal: number;
    readonly progress: number;
    readonly xp: number;
    readonly claimed: boolean;
}

export interface AdventureDiaryLevelTierData {
    readonly level: number;
    readonly requiredXp: number;
    readonly rewards: readonly HeroPassRewardData[];
    readonly claimed: boolean;
}

export interface AdventureDiaryRechargeTierData {
    readonly tierId: number;
    readonly requiredMinor: number;
    readonly rewards: readonly HeroPassRewardData[];
    readonly claimed: boolean;
}

export interface AdventureDiaryState {
    readonly roleId: string;
    readonly active: boolean;
    readonly unlocked: boolean;
    readonly unlockLevel: number;
    readonly roundId: number;
    readonly totalRounds: number;
    readonly dayIndex: number;
    readonly startsAtMs?: number;
    readonly endsAtMs?: number;
    readonly dayEndsAtMs?: number;
    readonly nextStartsAtMs?: number;
    readonly level: number;
    readonly maxLevel: number;
    readonly xp: number;
    readonly nextLevelXp: number;
    readonly currency: string;
    readonly accruedMinor: number;
    readonly hasClaimableTask: boolean;
    readonly hasClaimableLevel: boolean;
    readonly hasClaimableRecharge: boolean;
    readonly tasks: readonly AdventureDiaryTaskData[];
    readonly levelTiers: readonly AdventureDiaryLevelTierData[];
    readonly rechargeTiers: readonly AdventureDiaryRechargeTierData[];
}

export interface AdventureDiaryClaimReceipt {
    readonly receiptId: string;
    readonly roleId: string;
    readonly grantedXp: number;
    readonly notice?: RewardNotice;
    readonly status: AdventureDiaryState;
}

export interface AdventureDiaryDialogArgs {
    readonly openItemInfo: (owner: BaseView, itemId: number, quantity: number) => void;
}

export interface AdventureDiaryViewArgs extends AdventureDiaryDialogArgs {
    readonly openRecharge: () => void;
    readonly openTask: (task: AdventureDiaryTaskData) => boolean;
}
