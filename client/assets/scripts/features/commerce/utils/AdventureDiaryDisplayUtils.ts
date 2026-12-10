/** 按冒险日记的真实计量条件格式化玩家可见任务文案。 */
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { AdventureDiaryTaskData } from "../data/AdventureDiaryData";

export class AdventureDiaryDisplayUtils {
    private constructor() {}

    public static taskCopy(task: AdventureDiaryTaskData): { key: string; values: Array<string | number> } {
        const key = "commerce.adventureDiary.task." + task.kind;
        const goal = LocalizedNumberUtils.formatCompact(task.goal);
        const values = task.kind === "ACCEPT_TAVERN_TASK_STAR_HIGH" || task.kind === "GET_HERO"
            ? [task.target, goal] : [goal];
        return { key, values };
    }
}
