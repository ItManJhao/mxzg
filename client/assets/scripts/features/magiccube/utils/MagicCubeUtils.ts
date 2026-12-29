/** 共鸣魔方界面共用的启用条件、候选排序与倒计时。时间由调用处传入服务器秒。 */
import { MAGIC_CUBE_RULES as rules } from "../../../game/config/MagicCubeRules.generated";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
import type { MagicCubeSlot, MagicCubeState } from "../data/MagicCubeData";

export class MagicCubeUtils {
    private constructor() {}

    /** 榜尾未进阶也可共鸣，阶段零不是停用标记。 */
    public static active(state: MagicCubeState): boolean {
        return state.guardians.length >= rules.guardianCount && state.anchorLevel > 0;
    }

    /** 只按实例排除供奉、已共鸣及置换待决源，保留同模板的不同英雄。 */
    public static candidates(state: MagicCubeState, heroes: readonly OwnedHeroData[], pending: string): OwnedHeroData[] {
        const excluded = new Set(state.guardians);
        excluded.add(pending);
        for (const slot of state.slots) {
            if (slot.heroId) {
                excluded.add(slot.heroId);
            }
        }
        // 有效槽员按实例剔除，剩余英雄的等级均为真实等级。
        return heroes.filter(hero => !excluded.has(hero.id) && hero.resonance === undefined)
            .sort((a, b) => b.level - a.level || b.star - a.star || b.templateId - a.templateId
                || a.id.localeCompare(b.id));
    }

    public static remaining(slot: MagicCubeSlot, now: number): number {
        return Math.max(0, slot.cooldownUntilSeconds - now);
    }

    /** 末尾的扩槽格没有槽数据；空槽在到期当秒即可重新放入。 */
    public static kind(slot: MagicCubeSlot | undefined, now: number): "occupied" | "cooldown" | "empty" | "locked" {
        if (!slot) {
            return "locked";
        }
        if (slot.heroId) {
            return "occupied";
        }
        return MagicCubeUtils.remaining(slot, now) > 0 ? "cooldown" : "empty";
    }

    /** 保留完整小时数，刚取下时显示 24:00:00。 */
    public static countdown(seconds: number): string {
        return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
            .map(part => String(part).padStart(2, "0")).join(":");
    }
}
