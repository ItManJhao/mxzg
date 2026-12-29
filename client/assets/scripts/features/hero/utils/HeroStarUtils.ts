/**
 * 把旧升星配方投影为材料行、替代品与只读消费文案。
 * 英雄详情用已同步名册筛选素材，最终角色归属与扣费由服务器复核。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { HeroStarMaterialRow, HeroStarRecipeData } from "../data/HeroUtilityData";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig, type HeroTypeRow } from "../../../game/config/GlobalConfig";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { OwnedHeroData } from "../data/HeroSnapshotData";
import { HeroAwakenRules } from "../../../game/config/HeroAwakenRules.generated";
import { HeroCatalog } from "./HeroCatalog";

/** 来自英雄模板原表的单行材料。 */
interface RawStarMaterial {
    readonly type: number;
    readonly elem: number;
    readonly star: number;
    readonly num: number;
    readonly replace_item?: number;
}

/** 配方与候选均由当前已安装配置和名册计算，切换区服或英雄不保留旧数据。 */
export class HeroStarUtils {
    /** 元素索引与 HeroType 对应，0 是通配。 */
    private static readonly elementKeys = ["heroGrowth.star.anyElement", "heroGrowth.star.fireElement",
        "heroGrowth.star.waterElement", "heroGrowth.star.woodElement", "heroGrowth.star.lightElement", "heroGrowth.star.darkElement"] as const;

    /** 配方与选择计算不需要创建工具实例。 */
    private constructor() {}

    /** 遇到第一个空配方时停止，以连续可达星级决定详情页签和符文显示。 */
    public static highestStar(hero: OwnedHeroData, config = ProjectConfigStore.instance): number {
        const template = config.getConfig(GlobalConfig.HeroType, hero.templateId);
        let star = hero.star;
        while (this.materialsAt(template, star + 1).length > 0) {
            star++;
        }
        return star;
    }

    /** 已升满星且列入同源英雄名单，方可在原升星位置展示觉醒。 */
    public static canAwaken(hero: OwnedHeroData): boolean {
        return hero.star === 14 && HeroAwakenRules.templates.includes(hero.templateId);
    }

    /** 旧模板表负责到十二星；后两段只从觉醒生成物中的白名单取配方。 */
    private static materialsAt(template: HeroTypeRow | undefined, star: number): readonly RawStarMaterial[] {
        if (star > 12) {
            if (!template || !HeroAwakenRules.templates.includes(template.type)) {
                return [];
            }
            return star === 13 ? HeroAwakenRules.to_13_star : star === 14 ? HeroAwakenRules.to_14_star : [];
        }
        const source = template?.[`to_${star}_star` as keyof HeroTypeRow];
        return typeof source === "string" && source ? JSON.parse(source) as RawStarMaterial[] : [];
    }

    /** 按当前实例或图鉴中的模板和星级读取真实配方，没有后续配方则返回 null。 */
    public static recipe(hero: Pick<OwnedHeroData, "templateId" | "star">, config = ProjectConfigStore.instance): HeroStarRecipeData | null {
        const template = config.getConfig(GlobalConfig.HeroType, hero.templateId);
        const toStar = hero.star + 1;
        const materials = this.materialsAt(template, toStar);
        if (!materials.length) {
            return null;
        }
        const rank = config.requireConfig(GlobalConfig.HeroStar, hero.star);
        const costs = new Map<number, number>();
        for (const items of [rank.upstar_cost, rank.need_item]) {
            const rows: Array<{ item_type: number; item_num: number }> = JSON.parse(items || "[]");
            for (const item of rows) {
                costs.set(item.item_type, (costs.get(item.item_type) ?? 0) + item.item_num);
            }
        }
        const [minimumOwnedStar, minimumOwnedHeroes] = toStar === 14 ? this.ownedRequirement(config) : [0, 0];
        return {
            fromStar: hero.star,
            toStar,
            roleLevel: rank.role_level_require ?? 0,
            worldLevel: rank.world_level_require ?? 0,
            minimumOwnedStar,
            minimumOwnedHeroes,
            costs: Array.from(costs, ([itemId, quantity]) => ({ itemId, quantity })),
            rows: materials.map((material, row) => {
                const i18n = GlobalI18n.instance;
                const replacement = material.replace_item || null;
                const group = material.elem === -1 ? "heroGrowth.star.sameElement" : this.elementKeys[material.elem];
                const name = material.type > 0 ? HeroCatalog.find(material.type, config)?.name ?? String(material.type)
                    : i18n.t(material.type === -1 ? "heroGrowth.star.sameHero" : group);
                const line = i18n.t("heroGrowth.star.material", material.star, name, material.num);
                const replacementName = replacement ? BagItemCatalog.face(replacement, 1, config).title : "";
                return {
                    row,
                    templateId: material.type,
                    element: material.elem,
                    star: material.star,
                    count: material.num,
                    replacementItemId: replacement,
                    label: replacementName ? i18n.t("heroGrowth.star.replacement", line, replacementName) : line,
                };
            }),
        };
    }

    /** 按模板和原配方筛选实际素材，主英雄未选时 id 可省略，已选时始终排除本体。 */
    public static candidates(target: Pick<OwnedHeroData, "templateId"> & { readonly id?: string },
        row: HeroStarMaterialRow, owned: readonly OwnedHeroData[],
        selectedHeroIds: Iterable<string>, config = ProjectConfigStore.instance): readonly OwnedHeroData[] {
        const selected = new Set(selectedHeroIds);
        const type = row.templateId === -1 ? target.templateId : row.templateId;
        const element = row.element === -1 ? config.requireConfig(GlobalConfig.HeroType, target.templateId).elem : row.element;
        return owned.filter(hero => hero.id !== target.id && hero.resonance === undefined
            && hero.locked === false && hero.deployed === false
            && !selected.has(hero.id) && hero.star === row.star
            && (type === 0 || hero.templateId === type)
            && (element === 0 || config.requireConfig(GlobalConfig.HeroType, hero.templateId).elem === element));
    }

    /** 按服务端规则核对角色或世界等级，以及升 14 星时必须拥有的高星英雄数。 */
    public static eligible(recipe: HeroStarRecipeData, owned: readonly OwnedHeroData[], roleLevel: number, worldLevel: number): boolean {
        if (roleLevel < recipe.roleLevel && worldLevel < recipe.worldLevel) {
            return false;
        }
        return recipe.minimumOwnedHeroes === 0 || this.ownedCount(recipe, owned) >= recipe.minimumOwnedHeroes;
    }

    /** 以消耗前整份名册计数，包含本体和同模板实例，已升到更高星也计入。 */
    public static ownedCount(recipe: HeroStarRecipeData, owned: readonly OwnedHeroData[]): number {
        return owned.filter(hero => hero.star >= recipe.minimumOwnedStar).length;
    }

    /**
     * 从已提交的名册和库存判断是否有一组合法升星材料。
     * @param hero 当前待升星本体；材料复用原选择窗的星级、上阵和锁定筛选。
     * @param recipe 当前实例的下一星配方；替代物和固定费用使用同一份库存预算。
     * @returns 是否能备齐所有行，提示不预留或扣除材料。
     */
    public static canPrepareMaterials(hero: OwnedHeroData, recipe: HeroStarRecipeData, owned: readonly OwnedHeroData[],
        quantity: (itemId: number) => number, config = ProjectConfigStore.instance): boolean {
        const costs = new Map(recipe.costs.map(cost => [cost.itemId, cost.quantity]));
        if (recipe.costs.some(cost => quantity(cost.itemId) < cost.quantity)) {
            return false;
        }
        const choices: string[][] = [];
        for (const row of recipe.rows) {
            const candidates = this.candidates(hero, row, owned, [], config).map(candidate => `hero:${candidate.id}`);
            const substitute = row.replacementItemId;
            if (substitute !== null && row.count === 1) {
                const remaining = quantity(substitute) - (costs.get(substitute) ?? 0);
                // 一行最多用一件替代品，可参与分配的份数不会超过配方总行数。
                for (let index = 0; index < Math.min(remaining, recipe.rows.length); index++) {
                    candidates.push(`item:${substitute}:${index}`);
                }
            }
            if (candidates.length < row.count) {
                return false;
            }
            for (let index = 0; index < row.count; index++) {
                choices.push(candidates);
            }
        }
        const assigned = new Map<string, number>();
        return choices.every((_, slot) => this.assignMaterial(slot, choices, assigned, new Set()));
    }

    /** 尝试给当前材料位分配唯一素材。通用与指定材料重叠时可替换先前分配。 */
    private static assignMaterial(slot: number, choices: readonly string[][], assigned: Map<string, number>,
        tried: Set<string>): boolean {
        for (const material of choices[slot]) {
            if (tried.has(material)) {
                continue;
            }
            tried.add(material);
            const previous = assigned.get(material);
            if (previous === undefined || this.assignMaterial(previous, choices, assigned, tried)) {
                assigned.set(material, slot);
                return true;
            }
        }
        return false;
    }

    /** 与旧 14 星条件共用系统策划规则，值依次是最低星级及要求数量。 */
    private static ownedRequirement(config: ProjectConfigStore): readonly [number, number] {
        const table = config.getFileByPath("config/system") as { rows: readonly { key: string; value: unknown }[] } | null;
        const value = table?.rows.find(row => row.key === "need_star_num")?.value;
        if (typeof value !== "string") {
            throw new Error("缺少 14 星名册条件");
        }
        return JSON.parse(value) as [number, number];
    }
}
