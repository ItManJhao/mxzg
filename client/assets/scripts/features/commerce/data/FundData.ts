/** V104 基金状态、奖励与持久领取回执。金额为 CNY 分，时间为服务端 Unix 毫秒。 */
import type { RewardNotice } from "../../reward/data/RewardNoticeData";

export type MonthFundProductId = "month_fund_21" | "month_fund_22";
export type FundProductId = "growth_fund" | MonthFundProductId;

export const FUND_PRODUCT_NAMES: Readonly<Record<string, string | undefined>> = {
    growth_fund: "commerce.fund.growth.title",
    month_fund_21: "commerce.fund.month.standard",
    month_fund_22: "commerce.fund.month.premium",
};

export interface FundRewardData {
    readonly itemId: number;
    readonly quantity: number;
}

export interface GrowthFundTierState {
    readonly tierId: number;
    readonly level: number;
    readonly rewards: readonly FundRewardData[];
    readonly claimed: boolean;
    readonly claimable: boolean;
}

export interface GrowthFundState {
    readonly open: boolean;
    readonly productId: "growth_fund";
    readonly priceMinor: number;
    readonly purchased: boolean;
    readonly purchasePending: boolean;
    readonly redDot: boolean;
    readonly tiers: readonly GrowthFundTierState[];
}

export interface MonthFundDayData {
    readonly day: number;
    readonly rewards: readonly FundRewardData[];
}

export interface MonthFundProductState {
    readonly productId: MonthFundProductId;
    readonly priceMinor: number;
    readonly purchased: boolean;
    readonly purchasePending: boolean;
    readonly purchasedOn?: string;
    readonly expiresAtMs: number;
    readonly claimedDays: number;
    readonly claimableDays: number;
    readonly pendingSettlementDays: number;
    readonly redDot: boolean;
    readonly days: readonly MonthFundDayData[];
}

export interface MonthFundState {
    readonly open: boolean;
    readonly cycleId: number;
    readonly windowStartsAtMs: number;
    readonly windowEndsAtMs: number;
    readonly settlesAtMs: number;
    readonly cooldownEndsAtMs: number;
    readonly purchaseOpen: boolean;
    readonly passActive: boolean;
    readonly redDot: boolean;
    readonly products: readonly MonthFundProductState[];
}

export interface FundState {
    readonly serverId: string;
    readonly roleId: string;
    readonly serverTimeMs: number;
    readonly nextTransitionAtMs: number;
    readonly growth: GrowthFundState;
    readonly month: MonthFundState;
}

export interface FundClaimArgs {
    readonly productId: FundProductId;
    readonly cycleId?: number;
    readonly tierId?: number;
    readonly requestId: string;
}

export interface FundClaimReceipt {
    readonly requestId: string;
    readonly receiptId: string;
    readonly serverId: string;
    readonly roleId: string;
    readonly productId: FundProductId;
    readonly cycleId: number;
    readonly tierId: number;
    readonly claimedDaysDelta: number;
    readonly rewards: RewardNotice;
    readonly assetVersion: number;
    readonly state: FundState;
}
