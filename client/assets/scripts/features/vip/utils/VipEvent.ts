/** VIP 快照及领取进度刷新事件，供 VIP 系列窗口订阅。 */
export const VipEvent = {
    Updated: "vip.updated",
} as const;

declare module "../../../framework/EventDispatcher" {
    interface EventPayloads {
        [VipEvent.Updated]: undefined;
    }
}
