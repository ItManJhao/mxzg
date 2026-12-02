/** 酒馆委托和派遣人选状态刷新事件，供酒馆界面订阅。 */
export const TavernEvent = {
    DispatchUpdated: "tavern.dispatch.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [TavernEvent.DispatchUpdated]: undefined;
    }
}
