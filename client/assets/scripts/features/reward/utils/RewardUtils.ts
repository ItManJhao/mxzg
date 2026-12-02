/**
 * 通用实际奖励明细的显示投影：保留正实际到账，保持服务端条目顺序。
 * 奖励窗调用此工具，不查询库存、不合并独立实例、不计算或补发奖励。
 */
import type {
    HeroGrantItem,
    RewardArgs,
    RewardExperienceGainData,
    RewardItem,
    RewardRow,
    RoleUpgradeData,
} from "../data/RewardData";
import type { RewardNotice, RewardNoticeMode } from "../data/RewardNoticeData";

/** 已解码的实际奖励明细中，用于展示的字段。 */
interface RewardActual {
    readonly roleId: string;
    readonly items: readonly RewardItem[];
    readonly bonuses: readonly { readonly itemId: number; readonly quantity: number }[];
    readonly experience?: readonly RewardExperienceGainData[];
    readonly heroes?: readonly HeroGrantItem[];
}

export class RewardUtils {
    /** 无状态显示工具不能实例化。 */
    private constructor() {
    }

    /** 召唤汇总中每个英雄实例独占一格，普通奖励按实际到账顺序接在后面。 */
    public static rows(args: RewardArgs): readonly RewardRow[] {
        const rows = args.items.filter(item => item.credited > 0)
            .map(item => Object.freeze({ itemId: item.itemId, quantity: item.credited }));
        if (!args.summonBatch && !args.repeatSummon) {
            return Object.freeze(rows);
        }
        const heroes = args.heroes ?? [];
        const heroTypes = new Set(heroes.map(hero => hero.templateId));
        return Object.freeze([
            ...heroes.map(hero => Object.freeze({
                itemId: hero.templateId,
                quantity: 1,
                hero: RewardUtils.freezeHero(hero),
            })),
            ...rows.filter(row => !heroTypes.has(row.itemId)),
        ]);
    }

    /**
     * 已匹配原请求的持久实际回执投影为共享反馈；完成回执和统一状态双确认后才可交付展示。
     * 默认累计items.credited及另列升级附赠；bonuses范围用于基础奖励已在原业务页展示后的独立附赠反馈。
     * 不用余额差计算，也不把理论量或实例重复计入。
     */
    public static fromActual(receiptId: string, assetRevision: number, value: unknown,
        mode: RewardNoticeMode = "POPUP", part: "all" | "bonuses" = "all"): RewardNotice | null {
        const actual = value as RewardActual;
        const quantities = new Map<number, number>();
        if (part === "all") {
            for (const { itemId, credited } of actual.items) {
                RewardUtils.mergeActual(quantities, itemId, credited);
            }
        }
        for (const { itemId, quantity } of actual.bonuses) {
            RewardUtils.mergeActual(quantities, itemId, quantity);
        }
        const roleUpgrade = RewardUtils.roleUpgrade(actual.experience);
        if (quantities.size === 0 && !roleUpgrade) {
            return null;
        }
        const heroes = part === "all" ? actual.heroes ?? [] : [];
        return Object.freeze({
            schemaVersion: 1,
            receiptId,
            roleId: actual.roleId,
            assetRevision,
            mode,
            items: Object.freeze(Array.from(quantities, ([itemId, credited]) => Object.freeze({ itemId, credited }))),
            ...(roleUpgrade ? { roleUpgrade } : {}),
            heroes: Object.freeze(heroes.map(RewardUtils.freezeHero)),
        });
    }

    /** 用真实经验明细的首尾记录投影等级变化；无经验记录或未升级时无升级展示。 */
    public static roleUpgrade(value: unknown): RoleUpgradeData | undefined {
        const gains = value as readonly RewardExperienceGainData[] | undefined;
        if (!gains?.length) {
            return undefined;
        }
        const beforeLevel = gains[0].beforeLevel;
        const afterLevel = gains[gains.length - 1].level;
        return afterLevel > beforeLevel ? Object.freeze({ beforeLevel, afterLevel }) : undefined;
    }

    /** 复制展示所需的历史英雄字段，保留实例快照给列表和详情窗。 */
    private static freezeHero(hero: HeroGrantItem): HeroGrantItem {
        return Object.freeze({
            instanceId: hero.instanceId,
            templateId: hero.templateId,
            level: hero.level,
            star: hero.star,
            stage: hero.stage,
        });
    }

    /** 同配置 ID 的正到账合计按首次出现的顺序展示。 */
    private static mergeActual(quantities: Map<number, number>, itemId: number, quantity: number): void {
        if (quantity > 0) {
            quantities.set(itemId, (quantities.get(itemId) ?? 0) + quantity);
        }
    }
}
