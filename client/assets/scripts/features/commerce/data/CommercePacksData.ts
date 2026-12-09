/** V105 每日首充与周期礼包的权威状态，以及两个展示入口的参数。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import type { RewardNotice } from "../../reward/data/RewardNoticeData";

export type PackPeriodType = "DAILY" | "WEEKLY" | "MONTHLY";

export interface CommercePackReward {
    readonly itemId: number;
    readonly quantity: number;
}

export interface DailyPurchaseTierData {
    readonly tierId: number;
    readonly requiredMinor: number;
    readonly rewards: readonly CommercePackReward[];
    readonly claimable: boolean;
    readonly claimed: boolean;
}

export interface DailyPurchaseState {
    readonly roleId: string;
    readonly unlocked: boolean;
    readonly unlockLevel: number;
    readonly periodKey: string;
    readonly turnIndex: number;
    readonly periodEndsAtMs: number;
    readonly currency: string;
    readonly accruedMinor: number;
    readonly completed: boolean;
    readonly hasClaimable: boolean;
    readonly tiers: readonly DailyPurchaseTierData[];
}

export interface PackOfferData {
    readonly productId: string;
    readonly skuId: number;
    readonly sortOrder: number;
    readonly appearLevel: number;
    readonly unlocked: boolean;
    readonly priceMinor: number;
    readonly currency: string;
    readonly limit: number;
    readonly remaining: number;
    readonly discountTag?: string;
    readonly bonusMultiplierText?: string;
    readonly rewards: readonly CommercePackReward[];
}

export interface PackFreeGiftData {
    readonly available: boolean;
    readonly claimed: boolean;
    readonly rewards: readonly CommercePackReward[];
}

export interface PackPeriodData {
    readonly periodType: PackPeriodType;
    readonly periodKey: string;
    readonly turnIndex: number;
    readonly periodEndsAtMs: number;
    readonly offers: readonly PackOfferData[];
    readonly freeGift?: PackFreeGiftData;
}

export interface PacksState {
    readonly roleId: string;
    readonly periods: readonly PackPeriodData[];
}

export interface PackChangeData<T> {
    readonly roleId: string;
    readonly status: T;
}

export interface PackClaimReceipt<T> extends PackChangeData<T> {
    readonly receiptId: string;
    readonly notice: RewardNotice;
}

export interface PackClaimArgs {
    readonly periodKey: string;
    readonly requestId: string;
}

export interface DailyPurchaseClaimArgs extends PackClaimArgs {
    readonly tierId: number;
}

export interface DailyPurchaseArgs {
    readonly openItemInfo: (owner: BaseView, itemId: number, quantity: number) => void;
    readonly openPacks: () => void;
}

export interface CommercePacksPageArgs {
    readonly periodType: PackPeriodType;
    readonly openItemInfo: (owner: BaseView, itemId: number, quantity: number) => void;
}
