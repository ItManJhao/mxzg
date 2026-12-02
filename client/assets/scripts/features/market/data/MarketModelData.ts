/** 状态、快照和展示数据，供模块逻辑和装配入口共享。 */
/** 普通市场的货架与刷新次数，由 MarketController 接收服务端数据后整份替换。 */

/** 货架上的一档交易，数量和价格均为每次购买的实际值。 */
export interface MarketOffer {
    readonly productId: number;
    readonly itemId: number;
    readonly quantity: number;
    readonly costItemId: number;
    readonly costQuantity: number;
    readonly purchaseLimit: number;
    readonly purchased: number;
    readonly discount: number;
    readonly purchasable: boolean;
}

/** 服务器当前货架及刷新资格，时间均为 Unix 秒，0 表示未安排对应刷新。 */
export interface MarketState {
    readonly shelfVersion: number;
    readonly offers: readonly MarketOffer[];
    readonly freeRefreshes: number;
    readonly paidRefreshes: number;
    readonly freeRefreshLimit: number;
    readonly paidRefreshLimit: number;
    readonly nextFreeRefreshAt: number;
    readonly nextPaidResetAt: number;
    readonly refreshCostItemId: number;
    readonly refreshCostQuantity: number;
}
