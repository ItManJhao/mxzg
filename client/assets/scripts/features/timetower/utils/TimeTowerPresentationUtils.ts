/** 时空魔塔的只读展示换算。跳关区只取本次实发，评分保留服务端顺序。 */
import type { TimeTowerChallengeReceipt } from "../data/TimeTowerData";

const grades = ["", "SSS", "SS", "S", "A", "B"];

export class TimeTowerPresentationUtils {
    private constructor() {}

    /** 组内无评分时显示短横线，首领关不生成额外标记。 */
    public static marks(values: readonly number[]): string {
        return values.map(value => grades[value]).join(" · ") || "—";
    }

    /** 首领无评分，败战只有扣心提示。 */
    public static result(receipt: Pick<TimeTowerChallengeReceipt, "won" | "mark" | "jumpedCount">) {
        return {
            title: receipt.won ? "timetower.win" : "timetower.loss",
            grade: grades[receipt.mark],
            jump: receipt.won && receipt.jumpedCount > 0,
        };
    }
}
