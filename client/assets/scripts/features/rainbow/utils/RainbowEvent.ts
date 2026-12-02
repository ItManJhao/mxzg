/** 元素之境的状态刷新事件，供玩法界面和挑战窗口订阅。 */
export const RainbowEvent = {
    Updated: "rainbow.updated",
} as const;

declare module "../../../framework/EventDispatcher" {
    interface EventPayloads {
        [RainbowEvent.Updated]: void;
    }
}
