/** 独立通关奖励的配置与状态投影：完整展示旧目录，只有服务器可领集合才能启用领取。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { MainChapterState } from "../data/BattleModelData";
import type {
    ChapterClearRewardConfig,
    ChapterClearRewardRow,
    ChapterClearRewardStatus,
} from "../data/BattleUtilityData";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import type { MainChapterFirstRewardProgress } from "../data/MainChapterFirstRewardData";

export class ChapterClearRewardUtils {
    /** 无状态配置与进度转换，不建立第二份状态。 */
    private constructor() {
    }

    /** 从统一配置取全目录，按原配置序号保留显示顺序及原物品数量。 */
    public static config(table: unknown): readonly ChapterClearRewardConfig[] {
        const rows = (table as { rows?: unknown } | null)?.rows;
        if (!Array.isArray(rows) || rows.length === 0) {
            throw new Error("通关奖励配置缺少 rows");
        }
        const seenChapters = new Set<number>();
        const seenIds = new Set<number>();
        return Object.freeze(rows.map(raw => {
            const idx = this.id(raw?.idx);
            const chapter = this.id(raw?.chapter);
            if (seenIds.has(idx) || seenChapters.has(chapter)) {
                throw new Error("通关奖励配置和关卡不可重复：" + idx + "/" + chapter);
            }
            seenChapters.add(chapter);
            seenIds.add(idx);
            const rewards: unknown = typeof raw.reward === "string" ? JSON.parse(raw.reward) : raw.reward;
            if (!Array.isArray(rewards) || !rewards.length) {
                throw new Error("通关奖励物品缺失：" + chapter);
            }
            return Object.freeze({
                idx, chapter,
                items: Object.freeze(rewards.map(item => Object.freeze({
                    itemId: this.id(item?.item_type),
                    quantity: this.id(item?.item_num),
                }))),
            });
        }).sort((left, right) => left.idx - right.idx));
    }

    /** 快照两组关卡互斥且唯一，可领关卡已通关，历史已领在开发回退关卡后仍然有效。 */
    public static readProgress(value: unknown, maxCleared: number): MainChapterFirstRewardProgress | undefined {
        if (value === undefined) {
            return undefined;
        }
        const data = value as Partial<MainChapterFirstRewardProgress> | null;
        if (!data || data.schemaVersion !== 1 || !Array.isArray(data.claimedChapters) || !Array.isArray(data.eligibleChapters)) {
            throw new Error("通关奖励权威进度无效");
        }
        const used = new Set<number>();
        const group = (values: readonly number[], requireCleared: boolean): readonly number[] => Object.freeze(values.map(value => {
            const chapter = this.id(value);
            if ((requireCleared && chapter > maxCleared) || used.has(chapter)) {
                throw new Error("通关奖励权威进度冲突：" + chapter);
            }
            used.add(chapter);
            return chapter;
        }).sort((left, right) => left - right));
        return Object.freeze({
            schemaVersion: 1 as const,
            claimedChapters: group(data.claimedChapters, false),
            eligibleChapters: group(data.eligibleChapters, true),
        });
    }

    /** 按服务器资格渲染短按钮文案；分子保留实际通关关卡，等待回包时只更新按钮。 */
    public static rows(
        config: readonly ChapterClearRewardConfig[],
        state: MainChapterState | null,
        activeChapter: number | null = null,
    ): readonly ChapterClearRewardRow[] {
        const progress = state?.firstRewardProgress;
        const rank: Record<ChapterClearRewardStatus, number> = { claim: 0, battle: 1, unavailable: 2, claimed: 3 };
        return config.map((row): ChapterClearRewardRow => {
            let status: ChapterClearRewardStatus = "unavailable";
            let actionText = progress ? GlobalI18n.instance.t("battle.unavailable") : GlobalI18n.instance.t("battle.syncPending");
            let enabled = false;
            if (progress?.claimedChapters.includes(row.chapter)) {
                status = "claimed";
                actionText = GlobalI18n.instance.t("battle.claimed");
            } else if (progress?.eligibleChapters.includes(row.chapter)) {
                status = "claim";
                enabled = activeChapter === null;
                actionText = activeChapter === row.chapter ? GlobalI18n.instance.t("battle.confirming") : GlobalI18n.instance.t("battle.claim");
            } else if (state && progress && state.challengeLimit !== undefined && row.chapter <= state.challengeLimit
                && row.chapter > state.maxCleared) {
                status = "battle";
                enabled = true;
                actionText = GlobalI18n.instance.t("battle.go");
            }
            return Object.freeze({ ...row, status, enabled,
                progress: state?.maxCleared ?? null, actionText });
        }).sort((left, right) => rank[left.status] - rank[right.status] || left.idx - right.idx);
    }

    /** 读取此窗口装备图标的金星数；当前奖励目录只含一至四星，缺行或超出金星组时隐藏。 */
    public static equipmentStars(itemId: number, config = ProjectConfigStore.instance): number {
        const stars = config.getConfig(GlobalConfig.EquipmentType, itemId)?.star ?? 0;
        return Number.isSafeInteger(stars) && stars > 0 && stars <= 5 ? stars : 0;
    }

    /** 配置和协议都使用正且无符号32位安全整数。 */
    public static id(value: unknown): number {
        if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0 || value > 0xffffffff) {
            throw new Error("通关奖励关卡或配置整数无效");
        }
        return value;
    }
}
