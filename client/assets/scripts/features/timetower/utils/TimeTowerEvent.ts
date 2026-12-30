/** 时空魔塔的状态、战斗和跳转意图。布阵、背包来源与黑市由应用层接线。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";

export const TimeTowerEvent = {
    Updated: "timetower.updated",
    RankFailed: "timetower.rankFailed",
    Challenge: "timetower.challenge",
    Formation: "timetower.formation",
    Open: "timetower.open",
    Shop: "timetower.shop",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [TimeTowerEvent.Updated]: void;
        [TimeTowerEvent.RankFailed]: void;
        [TimeTowerEvent.Challenge]: void;
        [TimeTowerEvent.Formation]: { owner: BaseView; complete: (confirmed: boolean) => void };
        [TimeTowerEvent.Open]: void;
        [TimeTowerEvent.Shop]: void;
    }
}
