/** 先知窗口在请求状态或权威进度变化时刷新。 */
export const ProphetEvent = {
    Updated: "prophet.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [ProphetEvent.Updated]: undefined;
    }
}
