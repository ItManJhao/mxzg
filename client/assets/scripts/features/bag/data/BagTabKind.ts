/** 背包展示分类，由配置投影与页面共同使用。 */
export type BagTabKind = "equip" | "item" | "shard" | "spirit" | "godEquip" | "relic";

/** 背包分类的固定显示顺序；内容仍由配置和库存筛选得到。 */
export const BAG_TABS: {
    /** 配置投影使用的分类键。 */
    id: BagTabKind;
    /** 分类的显示标题。 */
    titleKey: string;
}[] = [
    { id: "equip", titleKey: "bag.tab.equip" },
    { id: "item", titleKey: "bag.tab.item" },
    { id: "shard", titleKey: "bag.tab.shard" },
    { id: "spirit", titleKey: "bag.tab.spirit" },
    { id: "godEquip", titleKey: "bag.tab.godEquip" },
    { id: "relic", titleKey: "bag.tab.relic" },
];
