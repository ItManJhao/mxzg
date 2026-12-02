/** 好友列表和搜索结果刷新事件，供好友页面及应用红点订阅。 */
export const FriendEvent = {
    Updated: "friend.updated",
    SearchUpdated: "friend.search.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [FriendEvent.Updated]: undefined;
        [FriendEvent.SearchUpdated]: undefined;
    }
}
