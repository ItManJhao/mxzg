/** 将实际召唤池和推荐阵容配置转为公示列表，数据与抽取共享同一份策划来源。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { SummonReferenceRow } from "../data/HeroUtilityData";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { FirstSummonUtils } from "./FirstSummonUtils";
import type { SummonPool } from "../data/FirstSummonData";
import { HeroCatalog } from "./HeroCatalog";

/** 用于计算权重百分比的单条候选英雄。 */
interface Weight {
    readonly id: number;
    readonly weight: number;
}

/** 先抽星级，再按对应星级的英雄权重。 */
interface Tier {
    readonly star: number;
    readonly weight: number;
    readonly heroes: readonly Weight[];
}

/** 已在正常配置打包时生成的公示源数据。 */
interface Pools {
    readonly pools: Readonly<Record<SummonPool, readonly Tier[]>>;
    readonly groups: Readonly<Record<string, readonly Weight[]>>;
}

export class SummonReferenceUtils {
    /** 仅提供无状态投影。 */
    private constructor() {}

    /** 正常权重和保底分开展示，保底组按实际权重计算。 */
    public static rates(pool: SummonPool): SummonReferenceRow[] {
        const { rows: [data] } = ProjectConfigStore.instance.getFileByPath("config/hero-summon-pools") as { rows: [Pools] };
        const tiers = data.pools[pool];
        const total = tiers.reduce((sum, tier) => sum + tier.weight, 0);
        const rows: SummonReferenceRow[] = [];
        if (pool === "NORMAL") {
            rows.push({ text: GlobalI18n.instance.t("heroSummon.firstNormal") },
                this.hero(Number(FirstSummonUtils.system("first_ordinary_lottery"))));
        }
        if (pool === "ADVANCED") {
            rows.push({ text: GlobalI18n.instance.t("heroSummon.firstAdvanced") },
                this.hero(Number(FirstSummonUtils.system("first_senior_lottery"))),
                { text: GlobalI18n.instance.t("heroSummon.secondAdvanced") },
                this.hero(Number(FirstSummonUtils.system("second_senior_lottery"))),
                { text: GlobalI18n.instance.t("heroSummon.baseRates") });
        }
        for (const tier of [...tiers].sort((left, right) => right.star - left.star)) {
            const chance = tier.weight / total;
            rows.push({ text: GlobalI18n.instance.t("heroSummon.rateTier", tier.star, this.percent(chance)) });
            rows.push(...this.weighted(tier.heroes, chance));
        }
        if (pool === "ADVANCED") {
            for (const [key, label] of [
                ["first_adv_summon_guarantee_reward_group", GlobalI18n.instance.t("heroSummon.firstTenGuarantee")],
                ["adv_summon_guarantee_reward_group", GlobalI18n.instance.t("heroSummon.noFiveGuarantee", String(FirstSummonUtils.system("adv_summon_guarantee_times")))],
                ["adv_summon_t1_guarantee_reward_group", GlobalI18n.instance.t("heroSummon.totalGuarantee", String(FirstSummonUtils.system("adv_summon_t1_guarantee_times")))],
            ]) {
                const group = data.groups[String(FirstSummonUtils.system(key))];
                if (group?.length) {
                    rows.push({ text: label }, ...this.weighted(group, 1));
                }
            }
        }
        return rows;
    }

    /** 展示旧版推荐阵容的队名、实际英雄和配置说明。 */
    public static lineups(): SummonReferenceRow[] {
        const config = ProjectConfigStore.instance;
        const { rows } = config.getFileByPath("config/herolineupsuggestion") as {
            rows: readonly { line_up: string; name_lang: number; description_lang: number }[];
        };
        const result: SummonReferenceRow[] = [];
        for (const row of rows) {
            const line = JSON.parse(row.line_up) as { hero_type: number; star: number }[];
            const name = config.getConfig(GlobalConfig.Language, row.name_lang)?.value;
            const description = config.getConfig(GlobalConfig.Language, row.description_lang)?.value;
            const choices: SummonReferenceRow[] = line.map(hero => hero.hero_type
                ? this.hero(hero.hero_type, GlobalI18n.instance.t("heroGrowth.star", hero.star)) : { text: GlobalI18n.instance.t("heroSummon.flexSlot") });
            const paragraphs = typeof description === "string"
                ? description.replace(/<[^>]*>/g, "").split(/[\uFF0C\u3002\uFF1B;\n]|\.\s+/).map(part => part.trim()).filter(Boolean)
                : [];
            result.push({ text: typeof name === "string" ? name : GlobalI18n.instance.t("heroSummon.lineups") }, ...choices,
                ...paragraphs.map(text => ({ text })));
        }
        return result;
    }

    /** 返回内部保留足够精度的百分比，小概率仍显示有效数字。 */
    private static percent(value: number): string {
        const percent = value * 100;
        return (percent < 0.001 ? Number(percent.toPrecision(2)) : Number(percent.toFixed(3))) + "%";
    }

    /** 星级组概率乘以组内相对权重，保持源表顺序。 */
    private static weighted(entries: readonly Weight[], chance: number): SummonReferenceRow[] {
        const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
        return entries.map(entry => this.hero(entry.id, this.percent(chance * entry.weight / total)));
    }

    /** 复用英雄配置的名称及头像。 */
    private static hero(id: number, hint = ""): SummonReferenceRow {
        const face = HeroCatalog.find(id);
        return { text: hint ? `${face?.name ?? id}  ·  ${hint}` : String(face?.name ?? id), icon: face?.icon };
    }
}
