/** 黑市货架和购买状态刷新事件，界面从模块读取当前数据。 */
export const BlackMarketEvent = {
    Updated: "blackMarket.updated",
} as const;

declare module "../../../framework/EventDispatcher" {
    interface EventPayloads {
        [BlackMarketEvent.Updated]: undefined;
    }
}
