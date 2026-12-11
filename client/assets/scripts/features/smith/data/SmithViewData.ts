/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { SpiritDisplayRow } from "../../../game/config/GlobalConfig";
import type { AccountModel } from "../../account/AccountModel";
import type { BagSpiritItem } from "../../bag/data/BagItemData";
import type { GodEquipmentAttribute, GodEquipmentItem, GodEquipmentUpgradeData } from "../../hero/data/HeroUtilityData";
import type { SmithGodEquipmentAffixRef } from "./SmithModelData";

export type SmithTab = "equipment" | "spirit" | "jewel" | "god";

/** 导航提供账号投影和回城、材料来源的正式跳转。 */
export interface SmithOpenArgs {
    readonly account?: AccountModel;
    readonly backToCity?: () => void;
    readonly openFeature?: (atom: string) => boolean;
    readonly tab?: SmithTab;
}

/** 列表行的显示数据，使用配置 ID，独立实例选择另由列表携带。 */
export interface SmithItemFaceData {
    readonly itemId: number;
    readonly quantity: number;
    readonly selected?: boolean;
    readonly ready?: boolean;
    readonly stars?: number;
    /** 宝石法阵自带底座时显示裸图标和星级，隐藏通用物品品质边框。 */
    readonly plainIcon?: boolean;
}

/** 选格的字符串键始终保留为持久实例 ID。 */
export interface SmithPickerChoice extends SmithItemFaceData {
    readonly instanceId: string;
    readonly group?: number;
    /** 最高阶精灵仍可在本体列表辨认，点选时给出封顶提示。 */
    readonly blockedKey?: string;
}

/** 本体配方、可用素材和已选积分均来自当前展示投影。 */
export interface SmithSpiritSelection {
    readonly base: BagSpiritItem | undefined;
    readonly recipe: SpiritDisplayRow | undefined;
    readonly choices: readonly (BagSpiritItem & { readonly materialPoints: number })[];
    readonly materials: readonly (BagSpiritItem & { readonly materialPoints: number })[];
    readonly points: number;
}

/** 一条真实候选词条及其升星前后属性，其中 position 是素材词条的稳定序号。 */
export interface SmithGodEquipmentAffixChoice extends SmithGodEquipmentAffixRef {
    readonly materialIndex: number;
    readonly type: number;
    readonly before: readonly GodEquipmentAttribute[];
    readonly after: readonly GodEquipmentAttribute[];
}

export interface SmithGodEquipmentSelection {
    readonly materials: readonly GodEquipmentItem[];
    readonly recipe: GodEquipmentUpgradeData["definitions"][number] | undefined;
    readonly next: GodEquipmentUpgradeData["definitions"][number] | undefined;
    readonly quota: number;
    readonly affixes: readonly SmithGodEquipmentAffixChoice[];
}
