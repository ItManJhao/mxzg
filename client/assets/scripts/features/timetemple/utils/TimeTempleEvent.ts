/** 时光神殿刷新、结算与跨模块跳转意图。商店与物品来源由应用层装配。 */
import type { TimeTempleArgs } from "../data/TimeTempleData";

export const TimeTempleEvent = {
    OPEN: "timeTemple.open",
    WATCH: "timeTemple.watch",
    UPDATED: "timeTemple.updated",
    SETTLED: "timeTemple.settled",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [TimeTempleEvent.OPEN]: TimeTempleArgs;
        [TimeTempleEvent.WATCH]: void;
        [TimeTempleEvent.UPDATED]: void;
        [TimeTempleEvent.SETTLED]: void;
    }
}
