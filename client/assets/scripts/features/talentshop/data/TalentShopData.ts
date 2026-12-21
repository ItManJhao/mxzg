/** 技能店只读货架契约。格位和版本来自服务端，金额为实际扣款值。 */
interface TalentShopPrice {
    readonly itemId: number;
    readonly quantity: number;
}

export interface TalentShopItem {
    readonly slotIndex: number;
    readonly configId: number;
    readonly itemId: number;
    readonly quantity: number;
    readonly price: TalentShopPrice;
    readonly discount: number;
    readonly purchased: boolean;
}

export interface TalentShopState {
    readonly roleId: string;
    readonly shelfVersion: number;
    readonly freeRefreshCount: number;
    readonly freeRefreshLimit: number;
    readonly nextFreeRefreshAtSeconds: number;
    readonly paidRefreshUsed: number;
    readonly paidRefreshLimit: number;
    readonly paidRefreshCost: TalentShopPrice;
    readonly items: readonly TalentShopItem[];
}

/** 只投影刷新货架所需字段，实际奖励由统一推送处理。 */
export interface TalentShopReceipt {
    readonly requestId: string;
    readonly state: TalentShopState;
}
