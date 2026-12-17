/** 充值商城接收的强类型报价、订单及真实到账回执。金额单位见游戏协议。 */
import type { RewardNotice } from "../../reward/data/RewardNoticeData";

export const HERO_PRAYER_PRODUCT = "hero_prayer_30d";

/** 续付仅复用首次下单的非敏感参数，沙盒凭证始终由服务端重发。 */
export interface HeroPrayerOrderArgs {
    readonly productId: typeof HERO_PRAYER_PRODUCT;
    readonly catalogVersion: string;
    readonly requestId: string;
}

export interface CommerceProductData {
    readonly productId: string;
    readonly category: string;
    readonly currency: string;
    readonly priceMinor: number;
    readonly baseDiamonds: number;
    readonly firstBonusDiamonds: number;
    readonly firstBonusAvailable: boolean;
    readonly rechargeCredit: number;
    readonly minLevel: number;
}

export interface CommerceCatalogData {
    readonly catalogVersion: string;
    readonly products: readonly CommerceProductData[];
    readonly totalRecharge: number;
    readonly sandboxEnabled: boolean;
}

export type CommerceOrderStatus = "PENDING" | "PAID" | "FULFILLED" | "FAILED" | "CANCELLED";
export type CommerceSandboxOutcome = "SUCCESS" | "FAILED" | "CANCELLED";

export interface CommerceOrderData {
    readonly orderId: string;
    readonly productId: string;
    readonly currency: string;
    readonly priceMinor: number;
    readonly baseDiamonds: number;
    readonly status: CommerceOrderStatus;
}

export interface CommerceReceipt {
    readonly orderId: string;
    readonly receiptId: string;
    readonly roleId: string;
    readonly serverId: string;
    readonly productId: string;
    readonly category?: string;
    readonly actualBaseDiamonds: number;
    readonly actualBonusDiamonds: number;
    readonly rechargeCredit: number;
    readonly totalRecharge: number;
    readonly assetRevision: number;
    readonly notice?: RewardNotice;
}

export interface CommerceCreatedData {
    readonly order: CommerceOrderData;
    readonly sandboxToken?: string;
}

export interface CommerceConfirmedData {
    readonly order: CommerceOrderData;
    readonly receipt?: CommerceReceipt;
}

export interface CommerceSyncData {
    readonly orders: readonly CommerceOrderData[];
    readonly receipts: readonly CommerceReceipt[];
    readonly totalRecharge: number;
}

export interface CommerceState {
    readonly catalog: CommerceCatalogData | null;
    readonly totalRecharge: number;
    readonly sandboxOrder: CommerceOrderData | null;
    readonly hasPaidOrder: boolean;
    readonly paidPrayerOrderId?: string;
}

export interface CommerceProgressData {
    readonly current: number;
    readonly next: number | null;
    readonly fraction: number;
}
