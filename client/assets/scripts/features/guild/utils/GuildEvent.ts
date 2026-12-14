/** 公会主页面和各子玩法的状态刷新及首领时间通知。 */
export const GuildEvent = {
    Updated: "guild.updated",
    ShopUpdated: "guild.shop.updated",
    DonationUpdated: "guild.donation.updated",
    RankingUpdated: "guild.ranking.updated",
    HistoryUpdated: "guild.history.updated",
    DungeonUpdated: "guild.dungeon.updated",
    TechnologyUpdated: "guild.technology.updated",
    WarUpdated: "guild.war.updated",
    WorldBossUpdated: "guild.worldboss.updated",
    WorldBossSchedule: "guild.worldboss.schedule",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [GuildEvent.Updated]: undefined;
        [GuildEvent.ShopUpdated]: undefined;
        [GuildEvent.DonationUpdated]: undefined;
        [GuildEvent.RankingUpdated]: undefined;
        [GuildEvent.HistoryUpdated]: undefined;
        [GuildEvent.DungeonUpdated]: void;
        [GuildEvent.TechnologyUpdated]: undefined;
        /** 公会战地图、战况或宝箱的权威数据与加载状态已变化。 */
        [GuildEvent.WarUpdated]: void;
        [GuildEvent.WorldBossUpdated]: void;
        /** 区服倒计时的权威窗口更新，主城仅刷新活动入口。 */
        [GuildEvent.WorldBossSchedule]: void;
    }
}
