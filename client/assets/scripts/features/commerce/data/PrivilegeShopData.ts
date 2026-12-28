/** 特权目录、交易回执和面板交互参数；价格及购买资格以服务端为准。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import type { RewardStripItemData } from "../../common/data/CommonComponentData";
import type { RewardNotice } from "../../reward/data/RewardNoticeData";

export const PRIVILEGE_CASH_PRODUCT_PREFIX = "privilege_gift_";
export const GOD_EQUIPMENT_PRIVILEGE_GIFT_ID = 100210;
export const GOD_EQUIPMENT_PRIVILEGE_DAYS = 7;
export const DRAGON_PRIVILEGE_GIFT_ID = 100900;
/** 预制体图标槽位固定，独立于服务端商品排序。 */
export const PRIVILEGE_GIFT_ART_ORDER: readonly number[] = [100200, 100210, 100610, 100700, 100800, 100900];

export interface PrivilegeShopState {
    readonly serverId: string;
    readonly roleId: string;
    readonly open: boolean;
    readonly serverTimeSeconds: number;
    readonly catalogVersion: string;
    readonly cashCatalogVersion: string;
    readonly items: readonly PrivilegeShopItemData[];
    readonly hasClaimableReward: boolean;
}

export interface PrivilegeShopItemData {
    readonly giftId: number;
    readonly rank: number;
    readonly minLevel: number;
    readonly productId?: string;
    readonly currency?: string;
    readonly priceMinor?: number;
    readonly diamondCost?: number;
    readonly levelMet: boolean;
    readonly active: boolean;
    readonly permanent: boolean;
    readonly endsAtSeconds: number;
    readonly expired: boolean;
    readonly canBuy: boolean;
    readonly rewards: readonly RewardStripItemData[];
    readonly claimedDays: number;
    readonly claimable: boolean;
    readonly pendingSettlement: boolean;
}

export interface PrivilegeShopReceipt {
    readonly requestId: string;
    readonly receiptId: string;
    readonly roleId: string;
    readonly serverId: string;
    readonly giftId: number;
    readonly assetRevision: number;
    readonly rewards: RewardNotice;
}

export interface PrivilegeDiamondQuoteData {
    readonly giftId: number;
    readonly catalogVersion: string;
    readonly diamondCost: number;
}

export interface PrivilegeShopViewArgs {
    readonly owner: BaseView;
    readonly openItemInfo: (owner: BaseView, itemId: number, quantity: number) => void;
}

export type PrivilegeShopAction =
    | { readonly kind: "claim" | "owned" | "tomorrow" | "pending" | "unavailable" | "active" }
    | { readonly kind: "lock"; readonly minLevel: number }
    | { readonly kind: "remaining"; readonly days: number }
    | { readonly kind: "diamonds"; readonly cost: number }
    | { readonly kind: "cash"; readonly productId: string; readonly currency: string; readonly priceMinor: number };
