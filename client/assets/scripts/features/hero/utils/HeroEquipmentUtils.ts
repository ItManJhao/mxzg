/**
 * 英雄普通装备的只读数据边界，依据旧 HeroResponse 与 equipmenttype。
 * 统一快照校验实际槽位，选择窗和红点只读同一份背包，穿脱由服务端处理。
 */
import type { HeroEquipmentData, WearCandidate } from "../data/HeroUtilityData";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import type { BagItemData } from "../../bag/data/BagItemData";
import { EquipmentDetailUtils } from "../../bag/utils/EquipmentDetailUtils";

/** 英雄装备快照校验工具：核对四槽实例与可选配置约束，返回冻结只读装备，不执行穿脱或背包写入。 */
export class HeroEquipmentUtils {
    /** 纯展示或数据转换入口，无需创建工具类实例。 */
    private constructor() { }

    /** 取同部位的库存，排除当前已穿同模板，沿用旧稀有度和模板编号降序。 */
    public static candidates(items: readonly BagItemData[], slot: number, equippedTemplate?: number): WearCandidate[] {
        const config = ProjectConfigStore.instance;
        const rarity = (id: number) => config.getConfig(GlobalConfig.Item, id)?.rare_mark ?? 0;
        return items.filter((item): item is WearCandidate => !!item.instanceId && item.itemId !== equippedTemplate
            && config.getConfig(GlobalConfig.EquipmentType, item.itemId)?.place === slot)
            .sort((left, right) => rarity(right.itemId) - rarity(left.itemId) || right.itemId - left.itemId);
    }

    /** 红点只显示有装备可填的空槽或能严格提高原评分的槽，实际择装仍归服务端。 */
    public static betterSlots(items: readonly BagItemData[], worn: readonly HeroEquipmentData[]): Set<number> {
        return new Set(HeroEquipmentUtils.improvableSlots(HeroEquipmentUtils.bestAvailableScores(items), worn));
    }

    /** 一次扫描可穿戴库存，记录每个部位最好的评分，供同名册的英雄共同使用。 */
    public static bestAvailableScores(items: readonly BagItemData[]): ReadonlyMap<number, number> {
        const config = ProjectConfigStore.instance;
        const best = new Map<number, number>();
        for (const item of items) {
            const slot = config.getConfig(GlobalConfig.EquipmentType, item.itemId)?.place;
            if (!slot || !item.instanceId) {
                continue;
            }
            const score = EquipmentDetailUtils.score(item.itemId, config);
            if (!best.has(slot) || score > best.get(slot)!) {
                best.set(slot, score);
            }
        }
        return best;
    }

    /** 返回有装备可填的空槽，或可替换成严格更高评分装备的现有槽位。 */
    public static improvableSlots(scores: ReadonlyMap<number, number>, worn: readonly HeroEquipmentData[]): number[] {
        const config = ProjectConfigStore.instance;
        const equipped = new Map(worn.map(item => [item.slot, EquipmentDetailUtils.score(item.templateId, config)]));
        const better: number[] = [];
        for (const [slot, candidate] of scores) {
            const current = equipped.get(slot);
            if (current === undefined || candidate > current) {
                better.push(slot);
            }
        }
        return better;
    }

    /**
     * 校验一个英雄完整的普通装备列表并冻结副本；空列表表示明确未穿戴。
     * 缺失数据必须由调用方保留“未同步”，本函数拒绝将 undefined 转为空列表。
     * 同一实例不得占多个槽，同槽不得放多件；详情提供已加载配置时额外校验槽位匹配。
     * 快照首包不加载配置，配置一致性由服务端读取时校验。
     */
    public static readHeroEquipment(value: unknown, config?: ProjectConfigStore): readonly HeroEquipmentData[] {
        if (!Array.isArray(value)) {
            throw new Error("英雄装备未同步或格式无效");
        }
        const slots = new Set<number>();
        const instances = new Set<string>();
        return Object.freeze(value.map(raw => {
            if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
                throw new Error("英雄装备格式无效");
            }
            const row = raw as Record<string, unknown>;
            if (typeof row.instanceId !== "string" || !row.instanceId.trim() || row.instanceId !== row.instanceId.trim() || row.instanceId === "0") {
                throw new Error("英雄装备实例 ID 无效");
            }
            if (!Number.isSafeInteger(row.templateId) || Number(row.templateId) <= 0 ||
                !Number.isSafeInteger(row.slot) || Number(row.slot) < 1 || Number(row.slot) > 4 ||
                !Number.isSafeInteger(row.soulLevel) || Number(row.soulLevel) < 0) {
                throw new Error("英雄装备配置、槽位或附魂等级无效");
            }
            const templateId = row.templateId as number;
            const slot = row.slot as number;
            const template = config?.requireConfig(GlobalConfig.EquipmentType, templateId);
            if (template && template.place !== slot) {
                throw new Error("英雄装备槽位与配置不符");
            }
            if (slots.has(slot) || instances.has(row.instanceId)) {
                throw new Error("英雄装备槽位或实例重复");
            }
            slots.add(slot);
            instances.add(row.instanceId);
            let soulSkill: HeroEquipmentData["soulSkill"];
            if (row.soulSkill !== undefined) {
                const skill = row.soulSkill as Record<string, unknown>;
                if (!skill || typeof skill !== "object" || Array.isArray(skill) || !Number.isSafeInteger(skill.skillId) || Number(skill.skillId) <= 0 || !Number.isSafeInteger(skill.level) || Number(skill.level) <= 0 || Number(row.soulLevel) <= 0) {
                    throw new Error("附魂技能资料无效");
                }
                soulSkill = Object.freeze({ skillId: skill.skillId as number, level: skill.level as number });
            }
            return Object.freeze({ soulSkill, instanceId: row.instanceId, templateId, slot, soulLevel: row.soulLevel as number });
        }));
    }
}
