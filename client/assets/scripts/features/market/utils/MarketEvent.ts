/** 普通商店货架和购买状态刷新事件，供商店界面订阅。 */
export const MarketEvent = {
    Updated: "market.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [MarketEvent.Updated]: undefined;
    }
}
