/** 聊天列表和交互状态刷新事件，供聊天页面和应用红点订阅。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import type { ChatMessage } from "../data/ChatData";

export const ChatEvent = {
    SystemMessages: "chat.systemMessages",
    Updated: "chat.updated",
    ShareRequested: "chat.shareRequested",
    ShareVerdict: "chat.shareVerdict",
    SharesRefresh: "chat.sharesRefresh",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [ChatEvent.Updated]: undefined;
        /** 点击时传原频道与分享凭据，应用装配负责重查权限并打开对应内容。 */
        [ChatEvent.ShareRequested]: { owner: BaseView; shareId: string; shareType: string; senderName: string; channel: 2 | 3 };
        /** 只为列表可见的战报卡补齐胜负，回调由格子复核当前分享编号。 */
        [ChatEvent.ShareVerdict]: { shareId: string; show: (won: boolean) => void; active?: () => boolean };
        /** 连接恢复后仅重试当前可见卡片缺失的胜负。 */
        [ChatEvent.SharesRefresh]: undefined;
        /** 仅通知实际接收的系统频道新消息，翻旧页与已读回包不重复触发。 */
        [ChatEvent.SystemMessages]: readonly ChatMessage[];
    }
}
