/** 皮肤状态、单笔回执及跳转意图。黑市入口由应用层绑定。 */
import type { HeroFashionReceipt } from "../data/HeroFashionData";

export const HeroFashionEvent = {
    UPDATED: "heroFashion.updated",
    ENTITLEMENTS: "heroFashion.entitlements",
    SETTLED: "heroFashion.settled",
    STALL: "heroFashion.stall",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [HeroFashionEvent.UPDATED]: void;
        [HeroFashionEvent.ENTITLEMENTS]: undefined;
        [HeroFashionEvent.SETTLED]: HeroFashionReceipt;
        [HeroFashionEvent.STALL]: 100800 | 101500;
    }
}
