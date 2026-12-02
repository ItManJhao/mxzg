/**
 * 根据现有出阵草稿预览元素克制和队伍光环，对齐服务端实战的同源配表。
 * 仅返回展示投影，不写玩家数据，不将对敌克制当成固定队伍加成。
 */
import type {
    FormationBonusData,
    FormationElementGroup,
    FormationElementPreview,
    FormationElementRelationData,
} from "../data/HeroUtilityData";
import { ConfigTextUtils } from "../../../kernel/config/ConfigTextUtils";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import type { FormationState } from "../data/FormationData";
import { FormationConfigUtils } from "./FormationConfigUtils";
import { HeroCatalog } from "./HeroCatalog";

/** 旧 heroelemmul 表各守方列，依次对应元素 1 至 5。 */
const ELEMENT_COLUMNS = ["fire", "water", "wood", "light", "dark"] as const;
/** 旧混合光环和对应组合图的编号。 */
const ALL_ELEMENTS_GROUP = 6;
/** 主线实战读取的最后一个普通参战位，9 号仍归助战。 */
const LAST_BATTLE_POSITION = 8;
/** 配表中无增减时的命中和伤害倍率。 */
const NEUTRAL_MULTIPLIER = 10000;

/** 光环说明的一档已解析配置，用于匹配与文案计算。 */
interface ElementTierConfig {
    /** 原光环编号。 */
    readonly id: number;
    /** 可包含重复元素，每一项需要一名对应元素的英雄。 */
    readonly elements: readonly number[];
    /** 描述条件的语言键。 */
    readonly language: number;
    /** 本档属性原值。 */
    readonly bonuses: readonly FormationBonusData[];
}

/** 出阵元素展示工具，不建立额外的配置或玩家模型。 */
export class FormationElementUtils {
    /** 纯投影工具不创建实例。 */
    private constructor() { }

    /**
     * 使用草稿开放的普通参战格和实际英雄元素预览队伍，关闭弹窗不会改变原草稿。
     * @throws 克制表、光环表或实际英雄元素不完整时，返回可定位的配置错误。
     */
    public static forDraft(
        state: Pick<FormationState, "heroes" | "lineup" | "openPositions">,
        config: ProjectConfigStore = ProjectConfigStore.instance,
    ): FormationElementPreview {
        const counts = this.countDraftElements(state, config);
        const totals = new Map<number, number>();
        const groups: FormationElementGroup[] = [];
        for (const [type, rules] of this.readTiers(config)) {
            // 当前战斗按表序保留同类最后命中的档，真实旧表的高档位排在同组后面。
            let selected: ElementTierConfig | undefined;
            for (const rule of rules) {
                if (this.matches(rule.elements, counts)) {
                    selected = rule;
                }
            }
            for (const { attribute, value } of selected?.bonuses ?? []) {
                totals.set(attribute, (totals.get(attribute) ?? 0) + value);
            }
            groups.push({
                type,
                name: FormationConfigUtils.text(config, 49100 + type),
                active: selected !== undefined,
                tiers: rules.map(rule => ({
                    id: rule.id,
                    condition: this.condition(config, type, rule),
                    bonus: rule.bonuses.map(bonus => FormationConfigUtils.formatBonus(config, bonus)).join(" "),
                    active: rule === selected,
                })),
            });
        }
        groups.sort((a, b) => Number(b.active) - Number(a.active) || a.type - b.type);
        const bonuses = Array.from(totals, ([attribute, value]) => ({ attribute, value }));
        const summary = bonuses.length
            ? FormationConfigUtils.text(config, 49153)
                + bonuses.map(bonus => FormationConfigUtils.formatBonus(config, bonus)).join(" ")
            : "";
        const relations = this.readRelations(config);
        return {
            icon: this.icon(groups),
            summary,
            bonuses,
            restraint: this.describeRestraint(config, relations),
            relations,
            groups,
        };
    }

    /** 只统计草稿中有效参战的已持有实例，和现有战斗输入一样排除助战与敌方。 */
    private static countDraftElements(
        state: Pick<FormationState, "heroes" | "lineup" | "openPositions">,
        config: ProjectConfigStore,
    ): ReadonlyMap<number, number> {
        const openPositions = new Set(state.openPositions ?? []);
        const occupied = new Set(state.lineup.slots.filter(slot =>
            slot.position >= 1 && slot.position <= LAST_BATTLE_POSITION && openPositions.has(slot.position),
        ).map(slot => slot.heroId));
        const counts = new Map<number, number>();
        for (const hero of state.heroes) {
            if (!occupied.has(hero.id)) {
                continue;
            }
            const element = HeroCatalog.find(hero.templateId, config)?.elem;
            if (element === null || element === undefined) {
                throw new Error("出阵英雄元素缺失：" + hero.templateId);
            }
            counts.set(element, (counts.get(element) ?? 0) + 1);
        }
        return counts;
    }

    /** 按表序分组解析各元素和混合光环，不补造缺失门槛。 */
    private static readTiers(config: ProjectConfigStore): ReadonlyMap<number, readonly ElementTierConfig[]> {
        const groups = new Map<number, ElementTierConfig[]>();
        const ids = new Set<number>();
        for (const row of FormationConfigUtils.rows(config, "config/elementaddition")) {
            const id = FormationConfigUtils.id(row.idx, "elementaddition.idx");
            const type = FormationConfigUtils.id(row.type, "elementaddition.type");
            const elements = FormationConfigUtils.array(row.elements, "elementaddition.elements " + id)
                .map(value => this.elementId(value, "elementaddition.elements " + id));
            if (ids.has(id) || type > ALL_ELEMENTS_GROUP || !elements.length) {
                throw new Error("elementaddition 出阵光环配置无效或重复：" + id);
            }
            ids.add(id);
            const rules = groups.get(type) ?? [];
            rules.push({
                id,
                elements,
                language: FormationConfigUtils.id(row.lan, "elementaddition.lan"),
                bonuses: FormationConfigUtils.bonuses(row.ability, "elementaddition " + id),
            });
            groups.set(type, rules);
        }
        return groups;
    }

    /** 每个门槛元素消耗一名对应英雄，重复元素不能重复使用同一名英雄。 */
    private static matches(elements: readonly number[], counts: ReadonlyMap<number, number>): boolean {
        const remaining = new Map(counts);
        for (const element of elements) {
            const count = remaining.get(element) ?? 0;
            if (!count) {
                return false;
            }
            remaining.set(element, count - 1);
        }
        return true;
    }

    /** 单元素条件依旧版顺序填入人数和元素名，混合光环直接展示配置中的完整条件。 */
    private static condition(config: ProjectConfigStore, type: number, rule: ElementTierConfig): string {
        const template = FormationConfigUtils.text(config, rule.language);
        if (type === ALL_ELEMENTS_GROUP) {
            return template;
        }
        const elementName = FormationConfigUtils.text(config, 51000 + type);
        return ConfigTextUtils.format(template, rule.elements.length, elementName);
    }

    /** 复用旧组合图编码，混合光环优先，否则把激活类别按降序拼接。 */
    private static icon(groups: readonly FormationElementGroup[]): string {
        const activeTypes = groups.filter(group => group.active).map(group => group.type).sort((a, b) => b - a);
        if (activeTypes[0] === ALL_ELEMENTS_GROUP) {
            return String(ALL_ELEMENTS_GROUP);
        }
        return activeTypes.join("") || "10000";
    }

    /** 读取五元素攻守完整配对，只将有实际优势的方向交给界面。 */
    private static readRelations(config: ProjectConfigStore): readonly FormationElementRelationData[] {
        const seen = new Set<number>();
        const relations: FormationElementRelationData[] = [];
        for (const row of FormationConfigUtils.rows(config, "config/heroelemmul")) {
            const attacker = this.elementId(row.idx, "heroelemmul.idx");
            if (seen.has(attacker)) {
                throw new Error("heroelemmul 元素克制攻方重复：" + attacker);
            }
            seen.add(attacker);
            ELEMENT_COLUMNS.forEach((column, index) => {
                const pair = FormationConfigUtils.array(row[column], "heroelemmul " + attacker + "/" + column);
                const [damage, hit] = pair;
                if (pair.length !== 2 || typeof damage !== "number" || !Number.isSafeInteger(damage)
                        || typeof hit !== "number" || !Number.isSafeInteger(hit)) {
                    throw new Error("heroelemmul 伤害和命中倍率无效：" + attacker + "/" + column);
                }
                if (damage > NEUTRAL_MULTIPLIER || hit > NEUTRAL_MULTIPLIER) {
                    relations.push({ attacker, defender: index + 1, damage, hit });
                }
            });
        }
        if (seen.size !== ELEMENT_COLUMNS.length) {
            throw new Error("heroelemmul 元素克制配置不完整");
        }
        return relations;
    }

    /** 五向优势一致时沿用一行提升说明，有差异时逐对标明对应数值。 */
    private static describeRestraint(config: ProjectConfigStore, relations: readonly FormationElementRelationData[]): string {
        const values = relations.map(({ damage, hit }) => [
            FormationConfigUtils.formatBonus(config, { attribute: 221, value: damage - NEUTRAL_MULTIPLIER }),
            FormationConfigUtils.formatBonus(config, { attribute: 226, value: hit - NEUTRAL_MULTIPLIER }),
        ].join(" "));
        if (!values.length) {
            return "";
        }
        const heading = FormationConfigUtils.text(config, 49152);
        if (values.every(value => value === values[0])) {
            return heading + values[0];
        }
        return heading + relations.map(({ attacker, defender }, index) =>
            FormationConfigUtils.text(config, 51000 + attacker) + " → "
            + FormationConfigUtils.text(config, 51000 + defender) + " " + values[index],
        ).join(" · ");
    }

    /** 战斗元素来自同源五类，不将未知配置按中性处理。 */
    private static elementId(value: unknown, field: string): number {
        const id = FormationConfigUtils.id(value, field);
        if (id > ELEMENT_COLUMNS.length) {
            throw new Error(field + "：未知元素 " + id);
        }
        return id;
    }
}
