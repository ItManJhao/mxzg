/** 时光神殿选将投影。材料只认服务端可用 ID，配方与目标阵营读取导表结果，不自行推断占用。 */
import { TIME_TEMPLE_RULES as rules } from "../../../game/config/TimeTempleRules.generated";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
import type { TimeTempleOverview, TimeTempleRow, TimeTempleTab } from "../data/TimeTempleData";

export class TimeTempleUtils {
    private constructor() {}

    /** 源列表保留不可用的高星英雄，按当前操作显示各自的限制。 */
    public static sources(state: TimeTempleOverview, heroes: readonly OwnedHeroData[], tab: TimeTempleTab): TimeTempleRow[] {
        const roster = new Map(heroes.map(hero => [hero.id, hero]));
        const rows: TimeTempleRow[] = [];
        for (const source of state.sources) {
            const hero = roster.get(source.heroId);
            if (hero) {
                const { templateId, star, level, id } = hero;
                const blocked = hero.resonance !== undefined ? "MAGIC_CUBE_IN_SLOT"
                    : tab === "switch" ? source.switchBlock : source.rollbackBlock;
                rows.push({ id, templateId, star, level, blocked });
            }
        }
        return rows.sort((a, b) => +!!a.blocked - +!!b.blocked || b.star - a.star || b.level - a.level);
    }

    /** 置换的消耗和目标组由源模板的阵营与当前星级共同索引。 */
    public static recipe(source: OwnedHeroData) {
        const element = rules.templates.find(row => row.templateId === source.templateId)?.element;
        return rules.switches.find(row => row.element === element && row.star === source.star);
    }

    /** 先展示材料充足的目标。列表传递真实实例 ID，材料确认页可在同模可用实例间替换。 */
    public static targets(state: TimeTempleOverview, heroes: readonly OwnedHeroData[], source: OwnedHeroData): TimeTempleRow[] {
        const recipe = this.recipe(source);
        if (!recipe) {
            return [];
        }
        const eligible = new Set(state.materialIds);
        const materials = heroes.filter(hero => hero.resonance === undefined && eligible.has(hero.id));
        const elements: readonly number[] = recipe.targets;
        return rules.templates.filter(row => elements.includes(row.element) && row.templateId !== source.templateId)
            .map(({ templateId }) => {
                const materialIds = materials.filter(hero => hero.templateId === templateId).map(hero => hero.id);
                return { templateId, id: "", star: source.star, level: source.level, materialIds,
                    blocked: materialIds.length < recipe.count ? "TIME_TEMPLE_MATERIAL" : "" };
            }).sort((a, b) => b.materialIds.length - a.materialIds.length);
    }
}
