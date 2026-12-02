/** 永恒梦境的状态刷新事件，供主页面和支援子窗口订阅。 */
export const DreamlandEvent = {
    Updated: "dreamland.updated",
} as const;

declare module "../../../framework/EventDispatcher" {
    interface EventPayloads {
        [DreamlandEvent.Updated]: void;
    }
}
