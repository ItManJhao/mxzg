/** 幻境之塔的状态刷新事件，供主界面和楼层窗口订阅。 */
export const TowerEvent = {
    Updated: "tower.updated",
    ReportsUpdated: "tower.reportsUpdated",
    ReportReady: "tower.reportReady",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [TowerEvent.Updated]: void;
        [TowerEvent.ReportsUpdated]: void;
        [TowerEvent.ReportReady]: void;
    }
}
