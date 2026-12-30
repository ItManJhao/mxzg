/** 浮空岛的状态、战斗和跳转意图。布阵、背包来源与黑市由应用层接线。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";

export const FloatingIslandsEvent = {
    Updated: "floating.updated",
    RankFailed: "floating.rankFailed",
    Challenge: "floating.challenge",
    Formation: "floating.formation",
    Open: "floating.open",
    Shop: "floating.shop",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [FloatingIslandsEvent.Updated]: void;
        [FloatingIslandsEvent.RankFailed]: void;
        [FloatingIslandsEvent.Challenge]: void;
        [FloatingIslandsEvent.Formation]: { owner: BaseView; complete: (confirmed: boolean) => void };
        [FloatingIslandsEvent.Open]: void;
        [FloatingIslandsEvent.Shop]: void;
    }
}
