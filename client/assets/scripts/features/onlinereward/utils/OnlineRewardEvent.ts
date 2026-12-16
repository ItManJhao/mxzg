/** 在线奖励控制器通知主线入口和弹窗，从同一份角色状态刷新显示。 */
export const OnlineRewardEvent = {
    Changed: "onlineReward.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [OnlineRewardEvent.Changed]: undefined;
    }
}
