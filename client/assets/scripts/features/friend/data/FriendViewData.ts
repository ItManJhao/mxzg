/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { FriendEntry, FriendTab } from "./FriendData";

/** 一个角色卡片的界面上下文，搜索页也复用同一静态布局。 */
export type FriendCellMode = FriendTab | "search" | "remove";

/** 主城快捷栏及聊天加号可以复用好友列表，选中聊天时回到调用方。 */
export interface FriendViewArgs {
    readonly onOpenChat?: (peer: FriendEntry) => void;
}
