/** 铁匠铺的预演、提交及重连状态刷新事件，供铁匠铺页面订阅。 */
import type { SmithGodEquipmentUpgradeReceipt, SmithSpiritCombineReceipt } from "../data/SmithModelData";

export const SmithEvent = {
    Updated: "smith:updated",
    SpiritCombined: "smith:spirit-combined",
    GodEquipmentUpgraded: "smith:god-equipment-upgraded",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        /** 预演、提交或重连改变了当前铁匠铺按钮或确认状态。 */
        [SmithEvent.Updated]: undefined;
        [SmithEvent.SpiritCombined]: SmithSpiritCombineReceipt;
        [SmithEvent.GodEquipmentUpgraded]: SmithGodEquipmentUpgradeReceipt;
    }
}
