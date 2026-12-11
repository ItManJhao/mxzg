/**
 * 铁匠铺装备合成状态。保存当前角色最近一次服务端预演，供确认窗口显示。
 * 金币、道具和实际入账仍由统一资产及奖励模块持有。
 */
import type { BagSpiritItem } from "../../bag/data/BagItemData";
import type { GodEquipmentItem } from "../../hero/data/HeroUtilityData";

/** 一件实际可得的配方产物；数量按配置堆叠。 */
export interface SmithProduct {
    readonly itemId: number;
    readonly quantity: number;
}

/** 服务端按当前资产计算的同部位连续合成预演。 */
export interface SmithPreview {
    readonly slot: number;
    readonly assetRevision: number;
    readonly goldCost: number;
    readonly rewards: readonly SmithProduct[];
}

/** 带持久资产版本的成功合成记录，单次记录目标装备和份数。 */
export interface SmithReceipt extends SmithPreview {
    readonly requestId: string;
    readonly roleId: string;
    readonly itemId: number;
    readonly count: number;
}

/** 两类升级回执共享原请求身份、资产版本和实际消耗。 */
interface SmithUpgradeReceiptData {
    readonly requestId: string;
    readonly roleId: string;
    readonly assetRevision: number;
    readonly spent: readonly SmithProduct[];
}

export interface SmithSpiritCombineReceipt extends SmithUpgradeReceiptData {
    readonly result: BagSpiritItem;
    readonly refunded: readonly SmithProduct[];
}

/** 词条来源按素材实例及从 1 开始的位置传递。 */
export interface SmithGodEquipmentAffixRef {
    readonly sourceInstanceId: string;
    readonly position: number;
}

export interface SmithGodEquipmentUpgradeReceipt extends SmithUpgradeReceiptData {
    readonly result: GodEquipmentItem;
}
