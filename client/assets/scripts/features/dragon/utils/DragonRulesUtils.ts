/** 圣龙展示计算。仅给出提示与试算，扣费、占用与鉴定结果归后端。 */
import { DRAGON_RULES } from "../../../game/config/DragonRules.generated";
import type { DragonSlot, DragonState } from "../data/DragonData";

type Count = (itemId: number) => number;

export class DragonRulesUtils {
    private constructor() {}

    /** 升室时服务端已把原速度进度折入 speedPoints，余数不足一秒向上取整。 */
    public static remaining(slot: DragonSlot, speed: number, now: number): number {
        const elapsed = Math.max(0, now - slot.startedAtSeconds);
        return Math.ceil(Math.max(0, slot.targetPoints - slot.speedPoints - elapsed * speed) / speed);
    }

    public static ready(state: DragonState, now: number): boolean {
        return state.slots.some(slot => !this.remaining(slot, state.roomSpeed, now));
    }

    /** 使用库存后只给缺口报价，免费加速也传零钻。 */
    public static quote(itemId: number, quantity: number, owned: number): number {
        return Math.max(0, quantity - owned) * DRAGON_RULES.remains[itemId].price;
    }

    public static enough(costs: Readonly<Record<number, number>>, count: Count, reserve = 0): boolean {
        return Object.keys(costs).every(id => count(+id) >= costs[+id] + (+id === reserve ? 1 : 0));
    }

    /** 背包本体不能同时充作一星材料。 */
    public static canUpgrade(id: number, equipped: boolean, count: Count): boolean {
        const rule = DRAGON_RULES.relics[id];
        return !!rule?.next && this.enough(rule.costs, count, equipped ? 0 : id);
    }

    /** 可穿戴、可升星与升级各自独立，供页签和槽位复用。 */
    public static reminders(state: DragonState, count: Count) {
        const worn = state.relicIds.filter(Boolean);
        const kinds = new Set(worn.map(id => DRAGON_RULES.relics[id].kind));
        const stock = Object.values(DRAGON_RULES.relics).filter(row => count(row.id) > 0);
        const equip = worn.length < state.relicUnlock && stock.some(row => !kinds.has(row.kind));
        const upgrade = worn.some(id => this.canUpgrade(id, true, count))
            || stock.some(row => this.canUpgrade(row.id, false, count));
        const level = !!DRAGON_RULES.levels[state.levelIndex + 1]
            && this.enough(DRAGON_RULES.levels[state.levelIndex].costs, count);
        return { equip, upgrade, level };
    }

    /** 剩余小时不按自然日截断。 */
    public static duration(seconds: number): string {
        const value = Math.max(0, seconds);
        return [Math.floor(value / 3600), Math.floor(value / 60) % 60, value % 60]
            .map(part => String(part).padStart(2, "0")).join(":");
    }
}
