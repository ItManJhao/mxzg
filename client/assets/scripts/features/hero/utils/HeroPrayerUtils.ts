/** 读取同源预览表，生成规则弹窗和召唤概率页共用的正权重列表。 */
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalTimeUtils } from "../../../kernel/core/GlobalTimeUtils";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { HeroPrayerPoolData } from "../data/HeroPrayerData";
import type { SummonReferenceRow } from "../data/HeroUtilityData";
import { FirstSummonUtils } from "./FirstSummonUtils";

export class HeroPrayerUtils {
    private constructor() {}

    /** 最大余数法分配百分数末位，各系显示合计恰为 100.00%，分数保留原分母。 */
    public static probabilities(pool: HeroPrayerPoolData) {
        const rows = pool.entries.filter(row => row.weight > 0).map(row => ({
            ...row, units: Math.floor(row.weight * 10000 / pool.totalWeight),
            remainder: row.weight * 10000 % pool.totalWeight,
        }));
        const extra = 10000 - rows.reduce((sum, row) => sum + row.units, 0);
        const ranked = rows.slice().sort((a, b) => b.remainder - a.remainder);
        for (let i = 0; i < extra; i++) {
            ranked[i].units++;
        }
        return rows;
    }

    public static rows(): SummonReferenceRow[] {
        const i18n = GlobalI18n.instance;
        const keys = ["heroPrayer.fire", "heroPrayer.water", "heroPrayer.wood"];
        const data = ProjectConfigStore.instance.getFileByPath("config/heroprayer") as { rows: HeroPrayerPoolData[] };
        const rows: SummonReferenceRow[] = [];
        for (const pool of data.rows) {
            rows.push({ text: i18n.t("heroPrayer.pool", i18n.t(keys[pool.element - 1])) });
            for (const row of this.probabilities(pool)) {
                const face = BagItemCatalog.face(row.itemId, row.quantity);
                const rate = `${row.weight}/${pool.totalWeight}  (${(row.units / 100).toFixed(2)}%)`;
                rows.push({ text: `${face.title}  ${rate}`, icon: face.icon });
            }
        }
        return rows;
    }

    public static rules(): string {
        const i18n = GlobalI18n.instance;
        return [
            i18n.t("heroSummon.prayerEarn"),
            i18n.t("heroSummon.prayerUnlock", Number(FirstSummonUtils.system("hero_prayer_duration"))),
            i18n.t("heroPrayer.limits"),
            i18n.t("heroPrayer.combine"),
            ...this.rows().map(row => row.icon ? row.text : "\n" + row.text),
        ].join("\n");
    }

    public static countdown(seconds: number): string {
        return GlobalTimeUtils.formatHoursMinutesSeconds(seconds % 86400);
    }
}
