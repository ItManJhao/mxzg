/** 祈福池状态和已到账抽奖的订阅入口；页面用抽奖回执播放本轮转盘。 */
import type { BlessingDrawReceipt } from "../data/BlessingPoolData";

export const BlessingPoolEvent = {
    Updated: "blessingPool.updated",
    Drawn: "blessingPool.drawn",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [BlessingPoolEvent.Updated]: undefined;
        [BlessingPoolEvent.Drawn]: BlessingDrawReceipt;
    }
}