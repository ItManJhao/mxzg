/** 名册、背包与皮肤窗共用同源索引。仅格式化展示，不参与属性计算。 */
import { HERO_FASHION_RULES } from "../../../game/config/HeroFashionRules.generated";

export class HeroFashionUtils {
    private constructor() {}

    /** 只列出本模板已经开放的款式。 */
    public static forTemplate(templateId: number) {
        return HERO_FASHION_RULES.fashions.filter(row => row.templateId === templateId);
    }

    public static definition(id: number) {
        return HERO_FASHION_RULES.fashions.find(row => row.fashionId === id);
    }

    /** 旧服其他券保持普通物品详情。 */
    public static ticket(itemId: number) {
        for (const fashion of HERO_FASHION_RULES.fashions) {
            const ticket = fashion.tickets.find(row => row.itemId === itemId);
            if (ticket) {
                return { fashion, ticket };
            }
        }
        return undefined;
    }

    /** 百分比属性单位为万分之一，速度保持原值。等级整行生效，允许降值。 */
    public static attributes(id: number, level: number, compare: boolean) {
        const levels = HeroFashionUtils.definition(id)!.levels;
        const current = levels[level].attributes;
        const next = levels[level + 1]?.attributes;
        return [201, 102, 207 in current ? 207 : 208, 101].map(code => {
            const format = (row: Readonly<Record<number, number>>) =>
                code === 101 ? String(row[code]) : row[code] / 100 + "%";
            return { code, value: compare && next ? format(current) + " → " + format(next) : format(current) };
        });
    }

    /** 到期秒本身仍可用。 */
    public static remaining(end: number, now: number): string {
        const seconds = Math.max(0, end + 1 - now);
        return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
            .map(value => String(value).padStart(2, "0")).join(":");
    }
}
