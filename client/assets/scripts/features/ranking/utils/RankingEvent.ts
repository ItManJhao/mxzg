/** 排行榜总览及详情刷新事件，供排行界面和应用红点订阅。 */
export const RankingEvent = {
    Updated: "ranking.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [RankingEvent.Updated]: undefined;
    }
}
