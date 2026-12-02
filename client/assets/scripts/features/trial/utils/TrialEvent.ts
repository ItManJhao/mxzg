/** 试炼之路与试炼商店的状态刷新事件，供各自界面订阅。 */
export const TrialEvent = {
    Updated: "trial.updated",
    ShopUpdated: "trial.shop.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [TrialEvent.Updated]: void;
        [TrialEvent.ShopUpdated]: void;
    }
}
