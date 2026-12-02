/** 背包已有四类展示分类，由配置投影与页面共同使用，不包含库存状态。 */
export type BagTabKind = "equip" | "item" | "shard" | "spirit";

/** 背包分类的固定显示顺序；内容仍由配置和库存筛选得到。 */
export const BAG_TABS: {
    /** 配置投影使用的分类键。 */
    id: BagTabKind;
    /** 分类的显示标题。 */
    title: string;
}[] = [
    { id: "equip", title: "装备" },
    { id: "item", title: "道具" },
    { id: "shard", title: "碎片" },
    { id: "spirit", title: "精灵" },
];
