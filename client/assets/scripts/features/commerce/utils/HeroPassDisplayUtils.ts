/** 战令清单、升级预览及周期时间的纯展示投影。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { HeroPassRewardData, HeroPassState, HeroPassTaskData } from "../data/HeroPassData";

export class HeroPassDisplayUtils {
    private constructor() {}

    public static description(task: HeroPassTaskData): string {
        const i18n = GlobalI18n.instance;
        const goal = LocalizedNumberUtils.formatCompact(task.goal);
        if (task.kind === "DUNGEON_CHALLENGE") {
            return i18n.t("commerce.heroPass.task.dungeon", i18n.t("commerce.heroPass.dungeon." + task.target), goal);
        }
        const key = "commerce.heroPass.task." + task.kind;
        if (task.kind === "ACCEPT_TAVERN_TASK" || task.kind === "GET_HERO" || task.kind === "COMBINE_HERO") {
            return i18n.t(key, task.target, goal);
        }
        return i18n.t(key, goal);
    }

    public static dates(state: HeroPassState): string {
        const date = new Intl.DateTimeFormat("en-US", {
            timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit",
        });
        const start = date.formatToParts(state.startsAtMs!);
        const end = date.formatToParts(state.endsAtMs! - 1);
        return GlobalI18n.instance.t("commerce.heroPass.seasonDates",
            start.find(part => part.type === "month")!.value, start.find(part => part.type === "day")!.value,
            end.find(part => part.type === "month")!.value, end.find(part => part.type === "day")!.value);
    }

    /** 同种奖励在升级预览里合并展示，实际到账仍以服务端回执为准。 */
    public static combine(rows: readonly HeroPassRewardData[]): HeroPassRewardData[] {
        const total = new Map<number, number>();
        for (const { itemId, quantity } of rows) {
            total.set(itemId, (total.get(itemId) ?? 0) + quantity);
        }
        return Array.from(total, ([itemId, quantity]) => ({ itemId, quantity }));
    }
}
