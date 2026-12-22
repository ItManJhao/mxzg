/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { AccountModel } from "../../account/AccountModel";
import type { FriendEntry } from "../../friend/data/FriendData";
import type { ChatMessage, ChatNoticeDestination, ChatScopeData, ChatShareCard } from "./ChatData";

/** 侧栏已打开会话所需的公开资料。 */
export interface ChatFriendItem {
    readonly roleId: string;
    readonly name: string;
    readonly level: number;
    readonly avatarId: number;
    readonly borderId: number;
    readonly unreadCount: number;
}

/** 单个可展示行的测量结果。宽高均为当前预制体上的设计像素。 */
export interface ChatMessageLine {
    readonly message: ChatMessage;
    readonly share?: ChatShareCard;
    readonly text: string;
    readonly width: number;
    readonly height: number;
    readonly own: boolean;
    readonly notice: boolean;
}

/** 导航提供当前角色及可选的好友会话或公会入口。 */
export interface ChatWorldViewArgs {
    readonly account: AccountModel;
    readonly initialScope?: ChatScopeData;
    readonly initialPeer?: FriendEntry;
    readonly onJoinGuild?: () => void;
    readonly onDestination?: (destination: ChatNoticeDestination) => void;
}
