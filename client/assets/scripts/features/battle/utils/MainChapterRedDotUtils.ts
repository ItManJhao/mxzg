/**
 * 根据当前主线权威快照和已加载配置计算通关奖励红点。
 * 由应用红点接线提交结果，页面只订阅显示。
 */
import type { MainChapterState } from "../data/BattleModelData";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";
import { ChapterMilestoneUtils } from "./ChapterMilestoneUtils";

export class MainChapterRedDotUtils {
    /** 无状态计算，不持有主线快照或红点管理器。 */
    private constructor() {}

    /** 逐关奖励直接取可领集合，里程碑只检查卡片当前展示的最小未领配置。 */
    public static project(state: MainChapterState | null): Readonly<Record<string, boolean>> {
        const milestone = state?.milestoneProgress ? ChapterMilestoneUtils.hint(state,
            () => ProjectConfigStore.instance.getConfig(GlobalConfig.ChapterExtraReward),
            id => ProjectConfigStore.instance.getConfig(GlobalConfig.Language, id)?.value) : null;
        return {
            [GameRedDotKey.CHAPTER_CLEAR]: (state?.firstRewardProgress?.eligibleChapters.length ?? 0) > 0,
            [GameRedDotKey.CHAPTER_MILESTONE]: milestone?.kind === "target" && milestone.remaining === 0,
        };
    }
}
