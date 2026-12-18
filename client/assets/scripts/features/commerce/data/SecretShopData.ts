/** 福利秘境商城的只读货架、购买请求和页面参数。持有数量由背包快照提供。 */
import type { PromotionShellArgs } from "./PromotionData";

export interface SecretShopOffer {
    readonly productId: number;
    readonly itemId: number;
    readonly quantity: number;
    readonly costItemId: number;
    readonly costQuantity: number;
    readonly buyLimit: number;
}

export interface SecretShopState {
    readonly roleId: string;
    readonly currencyItemId: number;
    readonly offers: readonly SecretShopOffer[];
}

export interface SecretShopBuyRequest {
    readonly requestId: string;
    readonly productId: number;
    readonly count: number;
}

/** 商城只消费原订单标识与新货架，到账展示由全局发奖推送负责。 */
export interface SecretShopBuyReceipt extends SecretShopBuyRequest {
    readonly roleId: string;
    readonly receiptId: string;
    readonly assetRevision: number;
    readonly state: SecretShopState;
}

export interface SecretShopBuyArgs {
    readonly offer: SecretShopOffer;
    readonly openItemInfo: PromotionShellArgs["openItemInfo"];
}

export type SecretShopTrack = "rechargeDaysLow" | "rechargeDaysHigh";

export interface SecretShopSourceArgs {
    readonly goToRetention: (track: SecretShopTrack) => void;
}

export interface SecretShopPageArgs extends SecretShopSourceArgs {
    readonly openItemInfo: PromotionShellArgs["openItemInfo"];
}
