/** 圣龙状态通知与导航意图，跨模块路由由应用装配。 */
import type { DragonArgs, DragonDetailArgs } from "../data/DragonData";

export const DragonEvent = {
    UPDATED: "dragon.updated",
    OPEN: "dragon.open",
    DETAIL: "dragon.detail",
    PRIVILEGE: "dragon.privilege",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [DragonEvent.UPDATED]: void;
        [DragonEvent.OPEN]: DragonArgs;
        [DragonEvent.DETAIL]: DragonDetailArgs;
        [DragonEvent.PRIVILEGE]: void;
    }
}
