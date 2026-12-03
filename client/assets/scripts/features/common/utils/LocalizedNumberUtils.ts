/** 公共货币栏的地区化缩写，从当前语种选择显示单位。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";

export class LocalizedNumberUtils {
    private constructor() {}

    /** 按绝对值选择单位，截到一位小数，避免显示额高于实际余额。 */
    public static formatCompact(amount: number, i18n: Pick<GlobalI18n, "locale" | "t"> = GlobalI18n.instance): string {
        if (!i18n.locale) {
            return String(amount);
        }
        const units: readonly (readonly [divisor: number, suffix: string])[] = i18n.locale.startsWith("en")
            ? [[1_000_000_000, "B"], [1_000_000, "M"], [1_000, "K"]]
            : [[100_000_000, i18n.t("commonUi.hundredMillion")], [10_000, i18n.t("commonUi.tenThousand")]];
        const magnitude = Math.abs(amount);
        const unit = units.find(([divisor]) => magnitude >= divisor);
        if (!unit) {
            return String(amount);
        }
        const [divisor, suffix] = unit;
        const compact = Math.floor(magnitude / (divisor / 10)) / 10;
        return (amount < 0 ? "-" : "") + compact + suffix;
    }
}
