/** 庇护所页面共用的格子、目标和名册展示规则。所有结算仍读服务端回执。 */
import { GlobalTimeUtils } from "../../../kernel/core/GlobalTimeUtils";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
import type { ShelterFighter, ShelterState } from "../data/ShelterData";

export class ShelterDisplayUtils {
    private constructor() {}

    /** 表中 100 是空格，110–114 保留各自的奇遇名称与提示。 */
    public static eventKey(eventId: number): string {
        return "shelter.event" + eventId;
    }

    public static percent(rate: number): string {
        return rate / 100 + "%";
    }

    public static countdown(endsAt: number, now: number): string {
        return GlobalTimeUtils.formatHoursMinutesSeconds(Math.max(0, endsAt - now));
    }

    public static healing(fighter: ShelterFighter): number {
        return fighter.hp > 0 ? Math.min(fighter.maxHp - fighter.hp, Math.floor(fighter.maxHp / 2)) : 0;
    }

    public static centerLocked(state: ShelterState): boolean {
        return state.bosses.some(boss => boss.slot !== 5 && boss.hp > 0);
    }

    /** 只按已下发的个人战力排序，保留同模板候选供玩家自己挑选。 */
    public static roster(heroes: readonly OwnedHeroData[]): OwnedHeroData[] {
        return heroes.slice().sort((a, b) => (b.panelStats?.power ?? 0) - (a.panelStats?.power ?? 0)
            || b.star - a.star || b.level - a.level);
    }

    /** 以排序后的名册为输入。同模板只取最强者，最多六名。 */
    public static recommend(sorted: readonly OwnedHeroData[]): OwnedHeroData[] {
        const result: OwnedHeroData[] = [];
        for (const hero of sorted) {
            if (!result.some(value => value.templateId === hero.templateId)) {
                result.push(hero);
                if (result.length === 6) {
                    break;
                }
            }
        }
        return result;
    }
}
