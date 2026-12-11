/**
 * 从已同步库存和配置投影精灵素材点数与神装升星预览。
 * 计算只服务于铁匠铺的选择草稿，成交规则及属性仍由服务端确认。
 */
import type { SpiritDisplayRow } from "../../../game/config/GlobalConfig";
import type { BagSpiritItem } from "../../bag/data/BagItemData";
import type { GodEquipmentItem, GodEquipmentUpgradeData } from "../../hero/data/HeroUtilityData";
import type { SmithGodEquipmentAffixChoice, SmithGodEquipmentSelection, SmithSpiritSelection } from "../data/SmithViewData";

export class SmithUpgradeUtils {
    private constructor() {}

    /** 从当前背包实例重建精灵草稿，已穿戴实例不会进入当前快照。 */
    public static spiritSelection(inventory: readonly BagSpiritItem[], rows: readonly SpiritDisplayRow[],
                                  baseId: string | null, materialIds: readonly string[]): SmithSpiritSelection {
        const base = inventory.find(item => item.instanceId === baseId);
        const definitions = new Map(rows.map(row => [row.idx, row]));
        const recipe = definitions.get(base?.itemId ?? 0);
        const choices: Array<BagSpiritItem & { materialPoints: number }> = [];
        if (recipe?.combineTarget) {
            for (const item of inventory) {
                const definition = definitions.get(item.itemId);
                if (item.instanceId !== baseId && definition && definition.materialPoints <= recipe.materialPoints) {
                    choices.push({ ...item, materialPoints: definition.materialPoints });
                }
            }
        }
        const selectedIds = new Set(materialIds);
        const materials = choices.filter(item => selectedIds.has(item.instanceId));
        const points = materials.reduce((sum, item) => sum + item.materialPoints, 0);
        return { base, recipe, choices, materials, points };
    }

    /** 保留手动已选项，按积分由高到低补到需求，积分相同沿用库存顺序。 */
    public static addSpiritMaterials(selection: SmithSpiritSelection): readonly string[] {
        const ids = new Set(selection.materials.map(item => item.instanceId));
        const candidates = selection.choices.slice().sort((left, right) => right.materialPoints - left.materialPoints);
        let points = selection.points;
        const need = selection.recipe?.combineNeedPoints ?? 0;
        for (const item of candidates) {
            if (points >= need) {
                break;
            }
            if (!ids.has(item.instanceId)) {
                ids.add(item.instanceId);
                points += item.materialPoints;
            }
        }
        return Array.from(ids);
    }

    /** 只投影合法的升星素材，已穿戴与封顶装备由当前快照和配置共同排除。 */
    public static godCandidates(inventory: readonly GodEquipmentItem[], catalog: GodEquipmentUpgradeData | undefined): GodEquipmentItem[] {
        const upgradeable = new Set(catalog?.definitions.filter(row => row.combineTarget).map(row => row.templateId));
        return inventory.filter(item => item.heroId === undefined && item.star < 5 && upgradeable.has(item.templateId));
    }

    /** 优先选模板最小的完整组，无完整组时返回模板最小的非空组。 */
    public static autoGodMaterials(candidates: readonly GodEquipmentItem[]): readonly string[] {
        const templates = new Map<number, string[]>();
        const sorted = candidates.slice().sort((left, right) =>
            left.templateId - right.templateId || left.instanceId.localeCompare(right.instanceId));
        for (const item of sorted) {
            const ids = templates.get(item.templateId);
            if (!ids) {
                templates.set(item.templateId, [item.instanceId]);
            } else if (ids.length < 3) {
                ids.push(item.instanceId);
            }
        }
        const groups = Array.from(templates.values());
        return groups.find(ids => ids.length === 3) ?? groups[0] ?? [];
    }

    /** 取三件同模板的合法素材，保持玩家选择顺序及词条在每件神装上的真实位置。 */
    public static godSelection(candidates: readonly GodEquipmentItem[], catalog: GodEquipmentUpgradeData | undefined,
                               ids: readonly string[]): SmithGodEquipmentSelection {
        const byId = new Map(candidates.map(item => [item.instanceId, item]));
        const selected = ids.map(id => byId.get(id)).filter((item): item is GodEquipmentItem => !!item);
        const materials = selected.filter(item => item.templateId === selected[0]?.templateId).slice(0, 3);
        const recipe = catalog?.definitions.find(row => row.templateId === materials[0]?.templateId);
        const next = catalog?.definitions.find(row => row.templateId === recipe?.combineTarget);
        const quota = catalog?.qualities.find(row => row.quality === recipe?.quality)?.count ?? 0;
        const affixes: SmithGodEquipmentAffixChoice[] = [];
        if (next && catalog) {
            materials.forEach((item, index) => {
                item.modifiers.forEach((modifier, position) => {
                    const values = (star: number) => catalog.modifiers.find(row => row.slot === item.slot && row.star === star
                        && row.type === modifier.type && row.level === modifier.level)?.attributes ?? [];
                    affixes.push({
                        sourceInstanceId: item.instanceId,
                        position: position + 1,
                        materialIndex: index + 1,
                        type: modifier.type,
                        before: values(item.star),
                        after: values(next.star),
                    });
                });
            });
        }
        return { materials, recipe, next, quota, affixes };
    }
}
