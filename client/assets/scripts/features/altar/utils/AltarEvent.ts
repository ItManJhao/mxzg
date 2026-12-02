/** 祭坛货架、按钮等待与结算通知；页面依此读取当前状态或清理草稿。 */
import type { AltarRebornReceipt, AltarSacrificeReceipt } from "../data/AltarData";

export const AltarEvent = {
    Updated: "altar.updated",
    Sacrificed: "altar.sacrificed",
    Reborn: "altar.reborn",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [AltarEvent.Updated]: undefined;
        [AltarEvent.Sacrificed]: AltarSacrificeReceipt;
        [AltarEvent.Reborn]: AltarRebornReceipt;
    }
}
