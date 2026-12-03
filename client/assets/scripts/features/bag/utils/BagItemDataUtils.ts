/** 背包快照解码，由统一资产入口和背包处理库存快照时调用。 */
import type { BagItemData, BagSpiritItem, BagTimedItem } from "../data/BagItemData";

/** 背包快照解码工具：校验普通库存与期限实例，返回冻结数据；由统一资产入口和背包Controller调用，不持有账号或网络状态。 */
export class BagItemDataUtils {
    /** 纯展示或数据转换入口，无需创建工具类实例。 */
    private constructor() { }

    /** 校验并复制完整库存，拒绝重复 ID、非正数和不安全整数；全部成功才返回冻结列表，空数组有效，错误时抛出异常。 */
    public static readBagItems(value: unknown): readonly BagItemData[] {
        if (!Array.isArray(value)) {
            throw new Error("背包数据无效");
        }
        const seen = new Set<number>();
        const instances = new Set<string>();
        const rows = value.map(item => {
            if (this.isIndependentSpirit(item?.itemId)) {
                throw new Error("独立精灵不能放入普通堆叠库存：" + item.itemId);
            }
            if (!item || typeof item !== "object" || !Number.isSafeInteger(item.itemId) || item.itemId <= 0 ||
                !Number.isSafeInteger(item.quantity) || item.quantity <= 0 || seen.has(item.itemId)) {
                throw new Error("背包条目无效");
            }
            if (item.instanceId !== undefined) {
                if (typeof item.instanceId !== "string" || !item.instanceId.length || item.instanceId.length > 96 || instances.has(item.instanceId)) {
                    throw new Error("库存实例 ID 无效");
                }
                instances.add(item.instanceId);
            }
            seen.add(item.itemId);
            return Object.freeze({ itemId: item.itemId as number, quantity: item.quantity as number, ...(item.instanceId === undefined ? {} : { instanceId: item.instanceId as string }) });
        });
        return Object.freeze(rows);
    }

    /** 整批校验期限快照，不合并同配置的不同实例；缺失字段代表旧协议未提供此类数据。 */
    public static readTimedItems(value: unknown): readonly BagTimedItem[] {
        if (value === undefined) {
            return Object.freeze([]);
        }
        const state = value as {
            items: unknown;
            serverTimeSeconds: number;
        };
        if (!state || !Number.isSafeInteger(state.serverTimeSeconds) || state.serverTimeSeconds < 0 || !Array.isArray(state.items)) {
            throw new Error("期限库存无效");
        }
        const seen = new Set<string>();
        return Object.freeze(state.items.map(item => {
            if (!item || typeof item.instanceId !== "string" || !item.instanceId.length || item.instanceId.length > 96 || seen.has(item.instanceId) ||
                !Number.isSafeInteger(item.itemId) || item.itemId <= 0 || !Number.isSafeInteger(item.activeAtSeconds) || item.activeAtSeconds < 0 ||
                !Number.isSafeInteger(item.expiresAtSeconds) || item.expiresAtSeconds < item.activeAtSeconds || item.expiresAtSeconds <= state.serverTimeSeconds) {
                throw new Error("期限物品无效");
            }
            seen.add(item.instanceId);
            return Object.freeze({ instanceId: item.instanceId, itemId: item.itemId, activeAtSeconds: item.activeAtSeconds, expiresAtSeconds: item.expiresAtSeconds });
        }));
    }

    /** 校验本批已恢复的精灵完整列表；缺字段是旧快照未提供，存在时版本、实例、特性和单技能必须全部有效。 */
    public static readSpiritItems(value: unknown): readonly BagSpiritItem[] {
        if (value === undefined) {
            return Object.freeze([]);
        }
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            throw new Error("精灵库存无效");
        }
        const inventory = value as { schemaVersion?: unknown; items?: unknown };
        if (inventory.schemaVersion !== 1 || !Array.isArray(inventory.items)) {
            throw new Error("精灵库存版本或列表无效");
        }
        const instances = new Set<string>();
        return Object.freeze(inventory.items.map(value => {
            if (!value || typeof value !== "object" || Array.isArray(value)) {
                throw new Error("精灵实例无效");
            }
            const item = value as Record<string, unknown>;
            if (typeof item.instanceId !== "string" || !item.instanceId.length || item.instanceId.length > 96
                || instances.has(item.instanceId) || !this.isIndependentSpirit(item.itemId)
                || !this.positiveUint32(item.abilityId) || item.abilityId > 4 || !Array.isArray(item.skills) || item.skills.length !== 1) {
                throw new Error("精灵实例、物品或特性无效");
            }
            instances.add(item.instanceId);
            const skills = item.skills.map(value => {
                if (!value || typeof value !== "object" || Array.isArray(value)) {
                    throw new Error("精灵技能无效");
                }
                const skill = value as Record<string, unknown>;
                if (skill.sort !== 1 || !this.positiveUint32(skill.skillId) || (skill.level !== 1 && skill.level !== 2)) {
                    throw new Error("精灵技能顺序、配置或等级无效");
                }
                return Object.freeze({ sort: skill.sort, skillId: skill.skillId, level: skill.level });
            });
            return Object.freeze({
                instanceId: item.instanceId,
                itemId: item.itemId,
                abilityId: item.abilityId,
                skills: Object.freeze(skills),
            });
        }));
    }

    private static isIndependentSpirit(itemId: unknown): itemId is number {
        return itemId === 2000002 || itemId === 2000003;
    }

    /** 对齐协议的正uint32字段，拒绝小数、不安全整数和零，不能用缺省零冒充已生成属性。 */
    private static positiveUint32(value: unknown): value is number {
        return Number.isInteger(value) && Number(value) > 0 && Number(value) <= 0xffffffff;
    }
}
