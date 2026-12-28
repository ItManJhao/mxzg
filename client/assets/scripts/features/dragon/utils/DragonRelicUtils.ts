/** 圣物展示投影。主面板、图鉴与背包详情只读取同源规则、配置和当前库存。 */
import { DRAGON_RULES } from "../../../game/config/DragonRules.generated";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";

export class DragonRelicUtils {
    private constructor() {}

    /** 物品名称键与圣物编号相同，各星级共用同种的一星物品图。 */
    public static title(relicId: number): string {
        return GlobalI18n.instance.text(relicId) ?? "";
    }

    public static icon(relicId: number): string {
        return GameAssetPathUtils.item(DRAGON_RULES.relics[relicId].iconId)!;
    }

    /** 技能表的 type 为技能编号，level 为当前星级，不能按表主键取值。 */
    public static skill(relicId: number) {
        const rule = DRAGON_RULES.relics[relicId];
        const row = ProjectConfigStore.instance.getConfig(GlobalConfig.HeroSkill)
            .find(skill => skill.type === rule.skill && skill.level === rule.star);
        const i18n = GlobalI18n.instance;
        return {
            icon: GameAssetPathUtils.skill(rule.skill),
            name: row && i18n.text(row.lan_name) || i18n.t("bag.skillMissing"),
            description: row && i18n.text(row.lan_describe) || i18n.t("bag.noSkillDescription", rule.skill, rule.star),
        };
    }

    /** 当前槽可换同种不同星，其他槽已占用的种类全部隐藏。 */
    public static choices(worn: readonly number[], slot: number, count: (id: number) => number): number[] {
        const occupied = new Set(worn.filter((id, i) => id && i + 1 !== slot)
            .map(id => DRAGON_RULES.relics[id].kind));
        return Object.values(DRAGON_RULES.relics)
            .filter(row => row.id !== worn[slot - 1] && !occupied.has(row.kind) && count(row.id) > 0)
            .sort((a, b) => b.star - a.star || a.kind - b.kind)
            .map(row => row.id);
    }

    /** 图鉴按当前星级列出十五种，点击行可对比同种各星技能。 */
    public static gallery(star: number): number[] {
        return Object.values(DRAGON_RULES.relics)
            .filter(row => row.star === star)
            .sort((a, b) => a.kind - b.kind)
            .map(row => row.id);
    }

    /** 每四回合轮转一次，第十五回合封顶。 */
    public static rounds(slot: number): string {
        const values = [];
        for (let round = slot; round <= 15; round += 4) {
            values.push(round);
        }
        return values.join("/");
    }
}
