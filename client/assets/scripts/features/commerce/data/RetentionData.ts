/** 七日登录、月签到和双轨积天共用的权威进度、领奖回执与弹窗契约。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";

export const RetentionField = {
    SEVEN_DAY_LOGIN: "sevenDayLogin",
    MONTHLY_SIGN_IN: "monthlySignIn",
    RECHARGE_DAYS_LOW: "rechargeDaysLow",
    RECHARGE_DAYS_HIGH: "rechargeDaysHigh",
} as const;

export type RetentionKind = keyof typeof RetentionField;
export type RetentionSlot = "PRIMARY" | "BONUS";
export type RetentionTierState = "LOCKED" | "CLAIMABLE" | "CLAIMED" | "MAILED";

export interface RetentionTierData {
    readonly tierIndex: number;
    readonly rewards: readonly { readonly itemId: number; readonly quantity: number }[];
    readonly state: RetentionTierState;
    readonly bonusState?: RetentionTierState;
}

export interface RetentionModuleState {
    readonly requiredLevel: number;
    readonly periodKey: string;
    readonly progress: number;
    readonly visible: boolean;
    readonly redDot: boolean;
    readonly completed: boolean;
    readonly tiers: readonly RetentionTierData[];
    readonly thresholdMinor?: number;
    readonly signedToday?: number;
    readonly openingMonth?: boolean;
}

export interface RetentionStatusState {
    readonly roleId: string;
    readonly serverDate: string;
    readonly revision: number;
    readonly nextResetAtSeconds: number;
    readonly paidMinor: number;
    readonly sevenDayLogin: RetentionModuleState;
    readonly monthlySignIn: RetentionModuleState;
    readonly rechargeDaysLow: RetentionModuleState;
    readonly rechargeDaysHigh: RetentionModuleState;
}

export interface RetentionClaimReceipt {
    readonly requestId: string;
    readonly receiptId: string;
    readonly roleId: string;
    readonly assetRevision: number;
    readonly actual: unknown;
    readonly status: RetentionStatusState;
}

export interface SevenDayLoginViewArgs {
    readonly openItemInfo: (owner: BaseView, itemId: number, quantity: number) => void;
}

export interface RetentionPageArgs extends SevenDayLoginViewArgs {
    readonly openRechargeShop: () => void;
}
