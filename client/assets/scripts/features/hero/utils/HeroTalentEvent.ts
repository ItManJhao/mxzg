/** 仅通知天赋操作完成，英雄与背包变化仍使用资产快照。 */
import type { HeroTalentReceipt } from "../data/HeroTalentData";

export const HeroTalentEvent = {
    Completed: "hero.talent.completed",
    ShopRequested: "hero.talent.shopRequested",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [HeroTalentEvent.Completed]: HeroTalentReceipt;
        [HeroTalentEvent.ShopRequested]: undefined;
    }
}
