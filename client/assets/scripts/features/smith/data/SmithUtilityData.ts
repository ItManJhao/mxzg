/** 计算、查询和展示数据契约，供模块逻辑和装配入口共享。 */
/** 原版一件普通装备对应的单材料和金币消耗。 */
export interface SmithEquipmentRecipeData {
    readonly itemId: number;
    readonly materialId: number;
    readonly materialCount: number;
    readonly goldCost: number;
}

/** 图鉴格及详情共用的一档技能，字段来自同一配置等级。 */
export interface SmithSpiritSkillFaceData {
    readonly level: number;
    readonly tag: number;
    readonly name: string;
    readonly type: string;
    readonly icon: string;
    readonly description: string;
    readonly cooldown: string;
}
