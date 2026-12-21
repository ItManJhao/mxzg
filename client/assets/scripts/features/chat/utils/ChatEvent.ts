/** 聊天列表和交互状态刷新事件，供聊天页面和应用红点订阅。 */
import type { ChatMessage } from "../data/ChatData";

export const ChatEvent = {
    SystemMessages: "chat.systemMessages",
    Updated: "chat.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [ChatEvent.Updated]: undefined;
        /** 仅通知实际接收的系统频道新消息，翻旧页与已读回包不重复触发。 */
        [ChatEvent.SystemMessages]: readonly ChatMessage[];
    }
}
