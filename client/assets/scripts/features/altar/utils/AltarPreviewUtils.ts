/** 按已同步英雄、配置和锁定数据生成选人列表及返还预览，不修改资产。 */
import { ALTAR_REBORN_RULES, ALTAR_STAR_RULES, ALTAR_VIP_BONUSES } from "../../../game/config/AltarRules.generated";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
import { HeroLevelQuoteUtils } from "../../hero/utils/HeroLevelQuoteUtils";
import { ALTAR_CURRENCY_ITEM_ID, ALTAR_MAX_SELECTION } from "../data/AltarData";
import type {
    AltarCandidateData,
    AltarItemData,
    AltarRebornPreviewData,
    AltarSelectionData,
} from "../data/AltarData";

const GOLD_ITEM_ID = 900001;

export class AltarPreviewUtils {
    private constructor() {}

    /** 按星级和等级升序展示当前属性；手锁与在途、上阵状态均保留为不可选标记。 */
    public static candidates(
        heroes: readonly OwnedHeroData[],
        blockedHeroIds: readonly string[],
        element: number,
        config = ProjectConfigStore.instance,
    ): readonly AltarCandidateData[] {
        const blocked = new Set(blockedHeroIds);
        return heroes.map(hero => ({
            hero,
            element: config.getConfig(GlobalConfig.HeroType, hero.templateId)?.elem ?? 0,
            blocked: hero.resonance !== undefined || hero.locked !== false || hero.deployed === true || blocked.has(hero.id),
        })).filter(row => element === 0 || row.element === element)
            .sort((left, right) => left.hero.star - right.hero.star || left.hero.level - right.hero.level);
    }

    /** 重生选择器仅展示已配置的 7 星和 8 星英雄。 */
    public static rebornCandidates(candidates: readonly AltarCandidateData[]): readonly AltarCandidateData[] {
        return candidates.filter(candidate => this.rebornRule(candidate.hero));
    }

    /** 计算当前名册还能选几名，必须保留至少一名英雄。 */
    public static selectionLimit(rosterCount: number): number {
        return Math.max(0, Math.min(ALTAR_MAX_SELECTION, rosterCount - 1));
    }

    /** 用当前排序补满可选英雄；跳过锁定或占用的格子。 */
    public static autoSelect(
        candidates: readonly AltarCandidateData[],
        rosterCount: number,
    ): readonly string[] {
        return candidates.filter(candidate => !candidate.blocked).slice(0, this.selectionLimit(rosterCount))
            .map(candidate => candidate.hero.id);
    }

    /** 切换一项已经核对可选的英雄，支持取消选中和单次选取上限。 */
    public static toggleSelection(ids: readonly string[], heroId: string, rosterCount: number): readonly string[] {
        if (ids.includes(heroId)) {
            return ids.filter(id => id !== heroId);
        }
        return ids.length < this.selectionLimit(rosterCount) ? [...ids, heroId] : ids;
    }

    /** 切换属性即清除旧草稿；重复点选当前属性保留已选项。 */
    public static selectElement(element: number, nextElement: number, heroIds: readonly string[]): AltarSelectionData {
        return { element: nextElement, heroIds: element === nextElement ? heroIds : [] };
    }

    /** 遣散按批次汇总已投入材料，稍后只对灵魂石碎片的合计数量计算并向下取整 VIP 加成。 */
    public static sacrifice(
        heroes: readonly OwnedHeroData[],
        vipLevel: number,
        config = ProjectConfigStore.instance,
    ): readonly AltarItemData[] {
        const totals = new Map<number, number>();
        for (const hero of heroes) {
            for (const row of ALTAR_STAR_RULES.find(rule => rule.star === hero.star)?.sacrificeItemRefund ?? []) {
                this.add(totals, row.itemId, row.quantity);
            }
            this.addGrowth(totals, hero, config);
        }
        const bonus = ALTAR_VIP_BONUSES[vipLevel] ?? 0;
        const currency = totals.get(ALTAR_CURRENCY_ITEM_ID) ?? 0;
        this.add(totals, ALTAR_CURRENCY_ITEM_ID, Math.floor(currency * bonus / 100));
        return this.items(totals);
    }

    /** 重生读该英雄的材料和碎片组合，预览两格并提供完整的返还总量。 */
    public static reborn(hero: OwnedHeroData, config = ProjectConfigStore.instance): AltarRebornPreviewData | null {
        const rule = this.rebornRule(hero);
        if (!rule) {
            return null;
        }
        const totals = new Map<number, number>();
        for (const row of rule.rewards) {
            this.add(totals, row.itemId, row.quantity);
        }
        this.addGrowth(totals, hero, config);
        return { cost: rule.cost, rewards: this.items(totals), shards: rule.rewards.slice(0, 2) };
    }

    /** 用模板和现有星级定位叶子消耗与碎片行。 */
    private static rebornRule(hero: OwnedHeroData) {
        if (hero.star !== 7 && hero.star !== 8) {
            return undefined;
        }
        return ALTAR_REBORN_RULES.find(rule => rule.templateId === hero.templateId && rule.star === hero.star);
    }

    /** 累加当前等级以下、当前阶级以下和 6 星起的既有养成消耗。 */
    private static addGrowth(totals: Map<number, number>, hero: OwnedHeroData, config: ProjectConfigStore): void {
        const level = hero.resonance?.rawLevel ?? hero.level;
        const stage = hero.resonance?.rawStage ?? hero.stage ?? 0;
        for (const row of config.getConfig(GlobalConfig.HeroLevel)) {
            if (row.level >= 1 && row.level < level) {
                this.add(totals, GOLD_ITEM_ID, row.gold_need);
                this.add(totals, HeroLevelQuoteUtils.EXPERIENCE_ITEM_ID, row.exp_need);
            }
        }
        for (const row of config.getConfig(GlobalConfig.HeroUpgrade)) {
            if (row.grade >= 0 && row.grade < stage) {
                this.add(totals, GOLD_ITEM_ID, row.gold);
                this.add(totals, HeroLevelQuoteUtils.STAGE_STONE_ITEM_ID, row.soul);
            }
        }
        for (const row of ALTAR_STAR_RULES) {
            if (row.star >= 6 && row.star < hero.star) {
                for (const item of [...row.upstarCost, ...row.needItem]) {
                    this.add(totals, item.itemId, item.quantity);
                }
            }
        }
    }

    private static add(totals: Map<number, number>, itemId: number, quantity = 0): void {
        if (quantity > 0) {
            totals.set(itemId, (totals.get(itemId) ?? 0) + quantity);
        }
    }

    private static items(totals: Map<number, number>): readonly AltarItemData[] {
        return Array.from(totals, ([itemId, quantity]) => ({ itemId, quantity }));
    }
}
