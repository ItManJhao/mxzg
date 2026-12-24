/** 遗迹展示只读配置包。关卡 ID 按原表连续编号，目标用原多语言表。 */
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import type { RuinsMission, RuinsRules, RuinsState } from "../data/RuinsData";

export class RuinsRulesUtils {
    private constructor() {}

    public static read(): RuinsRules {
        return ProjectConfigStore.instance.getFileByPath("config/god-relic-rules") as RuinsRules;
    }

    public static mission(missionId: number): RuinsMission {
        return this.read().missions[missionId - 1];
    }

    public static targetKey(id: number): number {
        return this.read().targets[id - 1].language;
    }

    /** 星箱按本章逐关最佳成绩计星，与跨章总星门槛分开。 */
    public static hasReminder(state: RuinsState): boolean {
        if (state.canChallengeCount > 0) {
            return true;
        }
        const stars = new Map<number, number>();
        for (const level of state.levels) {
            const chapter = this.mission(level.missionId).chapter;
            stars.set(chapter, (stars.get(chapter) ?? 0) + level.bestTargets.length);
        }
        return this.read().chests.some(chest => !state.claimedRewardIds.includes(chest.rewardId)
            && (stars.get(chest.chapter) ?? 0) >= chest.needStar);
    }
}
