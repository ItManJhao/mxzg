/** 分享镜像的只读展示投影。仅借静态配置取得双语名称、单位和图标，数值均取自发送时的回包。 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { HeroShareDetailState } from "../data/HeroShareData";

export interface HeroShareRow {
    readonly category: string;
    readonly title: string;
    readonly value: string;
    readonly icon?: string | null;
    readonly frame?: string;
}

const MAIN_STATS = [223, 220, 224, 101];

/** 四维顺序与镜像页的生命、攻击、防御、速度对应。 */
export class HeroShareDisplayUtils {
    private constructor() {}

    /** 顶部给出最终四维。缺失时保留未知状态，不用基础值冒充。 */
    public static stats(detail: HeroShareDetailState): string[] {
        const stats = detail.hero.panelStats?.values;
        const values = [stats?.hp, stats?.atk, stats?.def, stats?.spd];
        return MAIN_STATS.map((type, i) => this.statName(type) + "  " + (values[i] ?? "—"));
    }

    /** 技能等级以有效列表为准。附加属性保留百分比单位，基础成长单列。 */
    public static abilities(detail: HeroShareDetailState): HeroShareRow[] {
        const i18n = GlobalI18n.instance;
        const rows = detail.skills.map(skill => this.skill(skill.skillId, skill.level));
        const extra = detail.attributes.filter(attr => !MAIN_STATS.includes(attr.type));
        const bonus = i18n.t("video.detail.extra");
        if (!extra.length) {
            rows.push(this.empty(bonus));
        }
        for (const attr of extra) {
            rows.push({ category: bonus, title: this.statName(attr.type), value: this.statValue(attr) });
        }
        const base = detail.hero.baseStats;
        if (base) {
            const values = [base.hp, base.atk, base.def, base.spd];
            MAIN_STATS.forEach((type, i) => rows.push({
                category: i18n.t("video.detail.base"), title: this.statName(type), value: String(values[i]),
            }));
        }
        return rows;
    }

    /** 每个类别保留空态。已激活而未穿戴的圣器槽单列，避免误读为未激活。 */
    public static equipment(detail: HeroShareDetailState): HeroShareRow[] {
        const rows: HeroShareRow[] = [];
        const i18n = GlobalI18n.instance;
        const { hero, godEquipment, artifacts, artifactSlots } = detail;
        const equipment = hero.equipment?.items ?? [];
        const gems = hero.gems?.items ?? [];
        const talents = hero.talents?.slots.filter(rank => rank.skillType) ?? [];
        const gear = i18n.t("video.detail.gear");
        for (const item of equipment) {
            rows.push(this.item(gear, item.templateId, i18n.t("video.detail.soul", item.soulLevel)));
            if (item.soulSkill) {
                rows.push(this.skill(item.soulSkill.skillId, item.soulSkill.level, i18n.t("video.detail.soulSkill")));
            }
        }
        if (!equipment.length) {
            rows.push(this.empty(gear));
        }
        const gem = i18n.t("video.detail.gem");
        for (const item of gems) {
            rows.push(this.item(gem, item.templateId, i18n.t("video.detail.slot", item.slot)));
        }
        if (!gems.length) {
            rows.push(this.empty(gem));
        }
        const divine = i18n.t("video.detail.divine");
        for (const item of godEquipment) {
            rows.push(this.item(divine, item.templateId, i18n.t("video.detail.star", item.star), item.quality));
            for (const mod of item.modifiers) {
                rows.push({ category: i18n.t("video.detail.modifier"), title: this.statName(mod.type),
                    value: i18n.t("video.detail.level", mod.level) });
            }
            for (const attr of item.attributes) {
                rows.push({ category: divine, title: this.statName(attr.type), value: this.statValue(attr) });
            }
        }
        if (!godEquipment.length) {
            rows.push(this.empty(divine));
        }
        const artifact = i18n.t("video.detail.artifact");
        for (const item of artifacts) {
            rows.push(this.item(artifact, item.templateId, i18n.t("video.detail.slot", item.slot)));
        }
        for (const slot of artifactSlots) {
            if (!artifacts.some(item => item.slot === slot.slot)) {
                rows.push({ category: artifact, title: i18n.t("video.detail.openSlot"),
                    value: i18n.t("video.detail.slot", slot.slot) });
            }
        }
        if (!artifacts.length && !artifactSlots.length) {
            rows.push(this.empty(artifact));
        }
        const talent = i18n.t("video.detail.talent");
        for (const rank of talents) {
            rows.push(this.skill(rank.skillType, rank.level, talent));
        }
        if (!talents.length) {
            rows.push(this.empty(talent));
        }
        return rows;
    }

    /** 普攻使用公共攻击图标。天赋的各等级共用技能类型，图标则逐级递增。 */
    private static skill(id: number, level: number, category?: string): HeroShareRow {
        const config = ProjectConfigStore.instance;
        const i18n = GlobalI18n.instance;
        const info = config.getConfig(GlobalConfig.HeroSkill).find(row => row.type === id && row.level === level);
        const name = info && config.getConfig(GlobalConfig.Language, info.lan_name)?.value;
        const basic = info?.active_type === 2;
        const iconId = id >= 150000000 && id < 151000000 ? id + level - 1 : id;
        return {
            category: category ?? i18n.t("video.detail.skill"),
            title: name || i18n.t("video.detail.unknownSkill", id),
            value: i18n.t("video.detail.level", level),
            icon: basic ? GameAssetPathUtils.sharedControl("res-icon_attack-1") : GameAssetPathUtils.skill(iconId),
        };
    }

    private static item(category: string, templateId: number, value: string, quality?: number): HeroShareRow {
        const face = BagItemCatalog.face(templateId, 1);
        return { category, title: face.title, value, icon: face.icon,
            frame: quality === undefined ? face.frame : GameAssetPathUtils.qualityFrame(quality) };
    }

    private static empty(category: string): HeroShareRow {
        return { category, title: GlobalI18n.instance.t("video.detail.none"), value: "" };
    }

    private static statName(type: number): string {
        return ProjectConfigStore.instance.getConfig(GlobalConfig.Language, 2150000 + type)?.value
            || GlobalI18n.instance.t("video.detail.unknownStat", type);
    }

    private static statValue({ type, value }: HeroShareDetailState["attributes"][number]): string {
        const template = ProjectConfigStore.instance.getConfig(GlobalConfig.Language, 2160000 + type)?.value;
        return template?.includes("##p##") ? template.replace("##p##", String(value / 100)) : String(value);
    }
}
