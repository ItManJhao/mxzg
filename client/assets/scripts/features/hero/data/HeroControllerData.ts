/** 请求、回执与操作契约，供模块逻辑和装配入口共享。 */
/** 与服务端圣器操作一一对应。 */
export type HeroArtifactAction = "ACTIVATE" | "EQUIP" | "UNEQUIP" | "UPGRADE" | "TRANSFORM";

/** 请求只包含界面选择到的英雄、实例和素材，成本由服务端查表。 */
export interface HeroArtifactRequest {
    readonly action: HeroArtifactAction;
    readonly heroId: string;
    readonly slot: number;
    readonly instanceId?: string;
    readonly expectedInstanceId?: string;
    readonly targetTemplateId?: number;
    readonly materialInstanceIds?: readonly string[];
    readonly materialHeroIds?: readonly string[];
    readonly replacementItemIds?: readonly number[];
}

/** 用户提交原配方行与实际材料，替代品成本在服务端按配方计算。 */
export interface HeroStarMaterialsData {
    readonly row: number;
    readonly heroIds: readonly string[];
    readonly useReplacement: boolean;
}

/** 成功回执中的升星步骤，实际英雄数据需等统一快照。 */
export interface HeroStarReceipt {
    readonly requestId: string;
    readonly heroId: string;
    readonly fromStar: number;
    readonly toStar: number;
    readonly refunded: readonly { itemId: number; quantity: number }[];
    readonly assetRevision: number;
}

/** 指令数据中的装备编号取自库存或当前已穿槽位。 */
export type EquipmentChange = { heroId: string } & (
    { action: "EQUIP"; equipmentId: string }
    | { action: "UNEQUIP"; equipmentId: string; slot: number; expectedTemplateId: number }
    | { action: "EQUIP_ALL" | "UNEQUIP_ALL" }
);

/** 只用于请求结束和反馈，实际资产由原 Model 持有。 */
export type EquipmentReceipt = EquipmentChange & { readonly changed: boolean };

/** 发给服务端的实际操作，单槽提交选择时的原宝石配置。 */
export type JewelRequest =
    { action: "EQUIP"; heroId: string; itemId: number; slot: number; expectedItemId?: number }
    | { action: "UNEQUIP"; heroId: string; slot: number; expectedItemId: number }
    | { action: "EQUIP_ALL" | "UNEQUIP_ALL"; heroId: string }
    | { action: "COMBINE"; itemId: number; count: number }
    | { action: "COMBINE_ALL"; slot: number; expectedRevision?: number };

/** 本次回执供按钮与提示使用；资产仍由统一快照持有。 */
export type JewelReceipt = JewelRequest & {
    readonly changed: boolean;
    readonly rewards: readonly { itemId: number; quantity: number }[];
};
