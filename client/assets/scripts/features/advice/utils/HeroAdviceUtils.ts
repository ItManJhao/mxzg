/** 将评分与推荐配置投影成列表，保留策划行序和服务端同一条峰值记录。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { HeroIllustrationUtils } from "../../hero/utils/HeroIllustrationUtils";
import type {
    AdviceCardData, AdviceDimensionData, AdviceHeroData, AdviceJumpData, AdviceLineupData,
    AdviceResourceData, AdviceRowData, AdviceSourceData, HeroAdviceScoreData,
} from "../data/HeroAdviceData";

const dimensions: readonly (keyof HeroAdviceScoreData)[] = [
    "levelScore", "equipScore", "starScore", "gradeScore", "goddessScore", "guildTechScore", "spiritScore",
];
const stages = ["advice.early", "advice.middle", "advice.late"];

export class HeroAdviceUtils {
    private constructor() {}

    /** 日语采用日服阵容修订和窄卡短句，其余文字沿用配置。 */
    public static caption(key: number): string {
        const i18n = GlobalI18n.instance;
        return i18n.locale === "ja" ? i18n.text(`advice.caption.${key}`) ?? i18n.t(key) : i18n.t(key);
    }

    /** 分项可高于总分纪录对应分项。只截断色条，不改显示值。 */
    public static score(hero: AdviceHeroData, key: keyof HeroAdviceScoreData) {
        const current = hero.currentScore[key];
        const peak = hero.hasServerPeak ? hero.serverPeakScore?.[key] : undefined;
        return { text: `${current} / ${peak ?? "--"}`, ratio: peak ? Math.min(current / peak, 1) : 0 };
    }

    /** 维度编号与 getstrong 的主键对应。 */
    public static strength(hero: AdviceHeroData) {
        const { rows } = ProjectConfigStore.instance.getFileByPath("config/getstrong") as { rows: AdviceDimensionData[] };
        return rows.map(row => ({ row, score: this.score(hero, dimensions[row.idx - 1]) }));
    }

    /** 来源子行紧跟所选资源，跳转保留 itemsource 的原始目标。 */
    public static resources(expanded: ReadonlySet<AdviceResourceData>) {
        const table = ProjectConfigStore.instance.getFileByPath("config/getstrongsource") as AdviceSourceData;
        const rows: Array<AdviceResourceData | (AdviceJumpData & { item: number })> = [];
        for (const row of table.rows) {
            rows.push(row);
            if (expanded.has(row)) {
                rows.push(...row.source.map(id => ({ ...table.itemsource[id], item: row.item })));
            }
        }
        return rows;
    }

    /** 图鉴含只读补表。按同一元素分阶段，每阶段从左侧另起一行。 */
    public static cards(element: number): AdviceRowData[] {
        const { rows } = ProjectConfigStore.instance.getFileByPath("config/herorecommendation") as { rows: AdviceCardData[] };
        const ids = new Set(HeroIllustrationUtils.list(element).map(entry => entry.templateId));
        const result: AdviceRowData[] = [];
        stages.forEach((heading, level) => {
            const cards = rows.filter(card => card.level === level && ids.has(card.hero_type));
            for (let i = 0; i < cards.length; i += 3) {
                result.push({ heading: i === 0 ? heading : "", cards: cards.slice(i, i + 3) });
            }
        });
        return result;
    }

    /** 保留 0 号自由位。 */
    public static lineups() {
        const { rows } = ProjectConfigStore.instance.getFileByPath("config/herolineupsuggestion") as { rows: AdviceLineupData[] };
        return rows.map(row => ({
            name: row.name_lang,
            description: row.description_lang,
            heroes: (JSON.parse(row.line_up) as { hero_type: number }[]).map(slot => slot.hero_type),
        }));
    }
}
