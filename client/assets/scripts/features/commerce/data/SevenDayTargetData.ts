/** 018 七日目标的区服快照、领奖回执和界面契约。时间为 Unix 秒，充值金额为分。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import type { AccountModel } from "../../account/AccountModel";
import type { HeroPassRewardData } from "./HeroPassData";

export type SevenDayTargetRewardState = "LOCKED" | "CLAIMABLE" | "CLAIMED";

export interface SevenDayTargetTaskData {
    readonly taskId: number;
    readonly day: number;
    readonly tab: number;
    readonly tabTitleKey: number;
    readonly kind: number;
    readonly descKey: number;
    readonly progress: number;
    readonly target: number;
    readonly diamondCost: number;
    readonly rewards: readonly HeroPassRewardData[];
    readonly state: SevenDayTargetRewardState;
    readonly jumpType: number;
    readonly jumpArg: string;
    readonly metric: string;
    readonly condition: number;
}

export interface SevenDayTargetBoxData {
    readonly boxId: number;
    readonly requiredScore: number;
    readonly rewards: readonly HeroPassRewardData[];
    readonly state: SevenDayTargetRewardState;
}

export interface SevenDayTargetState {
    readonly roleId: string;
    readonly rulesVersion: string;
    readonly revision: number;
    readonly active: boolean;
    readonly visible: boolean;
    readonly requiredLevel: number;
    readonly roundId: number;
    readonly currentDay: number;
    readonly startsAtSeconds: number;
    readonly endsAtSeconds: number;
    readonly nextStartsAtSeconds: number;
    readonly score: number;
    readonly maxScore: number;
    readonly redDot: boolean;
    readonly dayRedDots: readonly boolean[];
    readonly tasks: readonly SevenDayTargetTaskData[];
    readonly boxes: readonly SevenDayTargetBoxData[];
    readonly icons: readonly number[];
}

export interface SevenDayTargetClaimReceipt {
    readonly requestId: string;
    readonly receiptId: string;
    readonly roleId: string;
    readonly assetRevision: number;
    readonly actual: unknown;
    readonly status: SevenDayTargetState;
}

export interface SevenDayTargetViewArgs {
    readonly account: AccountModel;
    readonly bottomNavigationHeight: () => number;
    readonly openItemInfo: (owner: BaseView, itemId: number, quantity: number) => void;
    readonly openRecharge: () => void;
    readonly openTask: (task: SevenDayTargetTaskData) => boolean;
}

export interface SevenDayTargetBoxArgs {
    readonly box: SevenDayTargetBoxData;
    readonly openItemInfo: SevenDayTargetViewArgs["openItemInfo"];
}
