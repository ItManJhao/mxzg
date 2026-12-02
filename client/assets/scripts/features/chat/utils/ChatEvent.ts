/** 聊天列表和交互状态刷新事件，供聊天页面和应用红点订阅。 */
export const ChatEvent = {
    Updated: "chat.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [ChatEvent.Updated]: undefined;
    }
}
