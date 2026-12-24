/** 背包与英雄详情共用的神装报价和候选对照。只读同源配置，扣发与随机结果由服务端决定。 */
import type { GodEquipmentAmount, GodEquipmentAttribute, GodEquipmentItem, GodEquipmentModifier } from "../data/HeroUtilityData";
import { HeroGodEquipmentCatalogUtils } from "./HeroGodEquipmentCatalogUtils";

export class GodEquipmentImproveUtils {
    public static readonly recycleLimit = 200;

    private constructor() {}

    /** 费用按锁定槽的总数查档，双锁取一档，不累加单锁费用。 */
    public static washCost(item: GodEquipmentItem, lockCount: number): readonly GodEquipmentAmount[] {
        const rules = HeroGodEquipmentCatalogUtils.read()?.upgrade;
        const quality = rules?.qualities.find(row => row.quality === item.quality);
        return rules && quality?.count ? [...quality.washCost, ...rules.washLockCosts[lockCount]] : [];
    }

    /** 全锁时任一生效或候选词条已到本组上限即禁止再次付费。 */
    public static washCapped(item: GodEquipmentItem, lockCount: number): boolean {
        if (!lockCount || lockCount !== item.modifiers.length) {
            return false;
        }
        const rows = HeroGodEquipmentCatalogUtils.read()?.upgrade.modifiers;
        return !!rows && [...item.modifiers, ...item.washModifiers ?? []].some(modifier =>
            !rows.some(row => row.slot === item.slot && row.star === item.star && row.type === modifier.type
                && row.level > modifier.level));
    }

    /** 升星只继承生效词条，重置洗次后新候选可能降级，须按原位置比较。 */
    public static downgrades(item: GodEquipmentItem): boolean {
        return item.washModifiers?.some((modifier, i) => modifier.level < item.modifiers[i].level) ?? false;
    }

    /** 读取单条属性，候选值不混入穿戴中的合计面板。 */
    public static modifierAttributes(item: GodEquipmentItem, modifier: GodEquipmentModifier): readonly GodEquipmentAttribute[] {
        return HeroGodEquipmentCatalogUtils.read()?.upgrade.modifiers.find(row => row.slot === item.slot
            && row.star === item.star && row.type === modifier.type && row.level === modifier.level)?.attributes ?? [];
    }

    /** 五星只能在单件详情出售，锁词条和未保存候选均不影响筛选。 */
    public static batch(items: readonly GodEquipmentItem[], star: number, quality: number): readonly GodEquipmentItem[] {
        return items.filter(item => !item.heroId && item.star === star && star >= 1 && star <= 4 && item.quality === quality);
    }

    /** 仅退每次基础洗费，含未保存洗次，不计锁钻。多件按物品合并。 */
    public static recycleRewards(items: readonly GodEquipmentItem[]): readonly GodEquipmentAmount[] {
        const rules = HeroGodEquipmentCatalogUtils.read()?.upgrade;
        if (!rules) {
            return [];
        }
        const totals = new Map<number, number>();
        const add = (row: GodEquipmentAmount, count: number) => {
            totals.set(row.itemId, (totals.get(row.itemId) ?? 0) + row.quantity * count);
        };
        for (const item of items) {
            const template = rules.definitions.find(row => row.templateId === item.templateId);
            const quality = rules.qualities.find(row => row.quality === item.quality);
            if (!template || !quality) {
                return [];
            }
            template.recoverReward.forEach(row => add(row, 1));
            if (item.washNum) {
                for (const row of quality.washCost) {
                    add(row, item.washNum);
                }
            }
        }
        return Array.from(totals, ([itemId, quantity]) => ({ itemId, quantity }));
    }
}
