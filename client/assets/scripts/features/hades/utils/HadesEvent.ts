/** 冥域页面显示期、主阵确认和跨模块来源意图，跳转由应用统一装配。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";

export const HadesEvent = {
    Updated: "hades.updated",
    RankFailed: "hades.rankFailed",
    Challenge: "hades.challenge",
    Formation: "hades.formation",
    Guide: "hades.guide",
    STALL: "hades.stall",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [HadesEvent.Updated]: void;
        [HadesEvent.RankFailed]: number;
        [HadesEvent.Challenge]: void;
        [HadesEvent.Formation]: { owner: BaseView; complete: (confirmed: boolean) => void };
        [HadesEvent.Guide]: "ancient" | "formation" | "diamonds" | 22 | 23;
        [HadesEvent.STALL]: number;
    }
}
