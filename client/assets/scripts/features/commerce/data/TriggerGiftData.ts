/** 限时触发礼包的权威报价与会话推送，毫秒时间来自服务端。 */
export const TRIGGER_GIFT_PRODUCT_PREFIX = "trigger_gift_";

export interface TriggerGiftOffer {
    readonly offerId: string;
    readonly productId: string;
    readonly skuId: number;
    readonly kind: number;
    readonly tabGroup: number;
    readonly sortOrder: number;
    readonly priceMinor: number;
    readonly currency: string;
    readonly remaining: number;
    readonly triggeredAtMs: number;
    readonly expiresAtMs: number;
    readonly rewards: readonly { itemId: number; quantity: number }[];
}

export interface TriggerGiftState {
    readonly roleId: string;
    readonly unlocked: boolean;
    readonly unlockLevel: number;
    readonly offers: readonly TriggerGiftOffer[];
}

export interface TriggerGiftChangedData {
    readonly roleId: string;
    readonly newlyTriggeredOfferIds: readonly string[];
    readonly status: TriggerGiftState;
}
