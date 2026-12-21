/** 状态、快照和展示数据，供模块逻辑和装配入口共享。 */
export type ChatHistoryMode = "latest" | "newer" | "older" | "read";

/** 与服务端 ChatChannel.SYSTEM 的保留条数一致，封顶后新公告不再增加未读数。 */
export const SYSTEM_HISTORY_LIMIT = 10;
