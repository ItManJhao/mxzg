/** 七日目标的动态表文案、金额与子签红点。资格和价格以本轮快照为准。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { SevenDayTargetTaskData } from "../data/SevenDayTargetData";
import { CommerceDisplayUtils } from "./CommerceDisplayUtils";

export class SevenDayTargetUtils {
    private constructor() {}

    public static title(task: SevenDayTargetTaskData): string {
        return GlobalI18n.instance.t(task.tabTitleKey);
    }

    /** 原表含旧版富文本颜色，截断的日文及内置币种使用本活动专属译文。 */
    public static description(task: SevenDayTargetTaskData): string {
        const i18n = GlobalI18n.instance;
        const key = "commerce.sevenTarget.desc." + task.descKey;
        return i18n.t(i18n.text(key) ? key : task.descKey, this.amount(task, task.target), task.condition)
            .replace(/<\/?font\b[^>]*>/gi, "");
    }

    public static progress(task: SevenDayTargetTaskData): string {
        return this.amount(task, task.progress) + "/" + this.amount(task, task.target);
    }

    public static tabRed(tasks: readonly SevenDayTargetTaskData[]): boolean {
        return tasks.some(task => task.state === "CLAIMABLE" && (task.tab !== 4 || task.diamondCost === 0));
    }

    private static amount(task: SevenDayTargetTaskData, value: number): string {
        return task.metric === "TOTAL_RECHARGE"
            ? CommerceDisplayUtils.formatPrice("CNY", value, GlobalI18n.instance.locale)
            : LocalizedNumberUtils.formatCompact(value);
    }
}
