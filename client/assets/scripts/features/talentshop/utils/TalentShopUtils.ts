/** 技能店的恢复时间、刷新按钮与已领悟标记，全部从当次服务端快照计算。 */
import type { HeroRosterState } from "../../hero/data/HeroModelData";
import { HeroTalentUtils } from "../../hero/utils/HeroTalentUtils";
import type { TalentShopState } from "../data/TalentShopData";

export class TalentShopUtils {
    private constructor() {}

    /** 返回下次免费恢复剩余秒数，满额或时钟未校准时隐藏。 */
    public static remaining(state: TalentShopState, now: number | null): number | null {
        return now === null || state.freeRefreshCount >= state.freeRefreshLimit
            ? null : Math.max(0, state.nextFreeRefreshAtSeconds - now);
    }

    /** 免费次数优先使用，不受当天付费上限影响。 */
    public static refreshKey(state: TalentShopState): string {
        if (state.freeRefreshCount > 0) {
            return "talentShop.refreshFree";
        }
        return state.paidRefreshUsed < state.paidRefreshLimit ? "talentShop.refreshCost" : "talentShop.refreshLimit";
    }

    /** 只有主线阵容中已学的技能才标记对应魔石，任意等级共用同一石头。 */
    public static learnedStones(roster: HeroRosterState): ReadonlySet<number> {
        const deployed = new Set(roster.mainFormation?.slots.map(slot => slot.heroId));
        const learned = new Set<number>();
        for (const hero of roster.heroes) {
            if (deployed.has(hero.id)) {
                for (const slot of hero.talents?.slots ?? []) {
                    const row = HeroTalentUtils.get(slot.skillType, slot.level);
                    if (row) {
                        learned.add(row.stoneItemId);
                    }
                }
            }
        }
        return learned;
    }
}
