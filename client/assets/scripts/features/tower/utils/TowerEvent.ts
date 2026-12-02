/** 幻境之塔的状态刷新事件，供主界面和楼层窗口订阅。 */
export const TowerEvent = {
    Updated: "tower.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [TowerEvent.Updated]: void;
    }
}
