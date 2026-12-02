/** 日常副本状态刷新事件，通知界面读取对应副本类型的最新状态。 */
import type { DailyDungeonKind } from "../data/DailyDungeonData";

export const DailyDungeonEvent = {
    Updated: "daily-dungeon.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [DailyDungeonEvent.Updated]: DailyDungeonKind;
    }
}
