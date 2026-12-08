/** 双月卡的服务端状态、领取回执和弹窗导航参数。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import type { RewardNotice } from "../../reward/data/RewardNoticeData";

export interface MonthCardState {
    readonly serverId: string;
    readonly roleId: string;
    readonly open: boolean;
    readonly cards: readonly MonthCardStatusData[];
    readonly nextResetAtEpochMillis: number;
}

export interface MonthCardStatusData {
    readonly cardType: number;
    readonly thresholdCredit: number;
    readonly cycleCredit: number;
    readonly active: boolean;
    readonly startsOn: string;
    readonly endsOnExclusive: string;
    readonly durationDays: number;
    readonly dailyDiamonds: number;
    readonly claimedDays: number;
    readonly claimableDays: number;
    readonly todayClaimed: boolean;
    readonly pendingSettlementDays: number;
}

export interface MonthCardClaimReceipt {
    readonly requestId: string;
    readonly receiptId: string;
    readonly serverId: string;
    readonly roleId: string;
    readonly cardType: number;
    readonly claimedDaysDelta: number;
    readonly rewards: RewardNotice;
    readonly assetVersion: number;
}

export interface MonthCardViewArgs {
    readonly openRechargeShop: () => void;
    readonly openItemInfo: (owner: BaseView, itemId: number, quantity: number) => void;
}
