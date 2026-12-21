/** 等待态与快照变化重绘页面，只有当前操作的首次成功回执驱动表现。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import type { HeroAstrolabeReceipt } from "../data/HeroAstrolabeData";

export const HeroAstrolabeEvent = {
    OpenRequested: "astrolabe.openRequested",
    Updated: "astrolabe.updated",
    Settled: "astrolabe.settled",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [HeroAstrolabeEvent.OpenRequested]: BaseView;
        [HeroAstrolabeEvent.Updated]: undefined;
        [HeroAstrolabeEvent.Settled]: HeroAstrolabeReceipt;
    }
}
