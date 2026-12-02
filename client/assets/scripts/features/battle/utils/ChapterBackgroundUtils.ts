import type { MainChapterState } from "../data/BattleModelData";
import type { ChapterBackgroundPlan } from "../data/BattleUtilityData";
/**
 * 主线背景的同源配置查询：按已完成结算的全局关卡取得正式地图或挂机前后景地址。
 * 由MainChapterView在进度或演出模式变化时使用，不加载资源、不另存地图清单或推测开放范围。
 */

export class ChapterBackgroundUtils {
    /** 只做纯配置投影，不创建有状态地图管理器。 */
    private constructor() {}

    /**
     * 沿旧ChapterData.getChapterMap/getChapterHangMap取map。
     * 新版模拟胜利先推进maxCleared，尚有pending时减去这笔未结算关，保持旧chapterEnd后才换景。
     * 缺失或损坏行明确拒绝，不回退成另一个已存在地图。
     */
    public static resolve(table: unknown, state: Pick<MainChapterState, "maxCleared" | "pendingBattleId"> | null,
        formal: boolean): ChapterBackgroundPlan {
        const rows = (table as { rows?: unknown } | null)?.rows;
        const cleared = state?.maxCleared ?? 0;
        if (!Array.isArray(rows) || !Number.isSafeInteger(cleared) || cleared < 0) {
            throw new Error("主线背景配置或权威进度无效");
        }
        const stage = Math.max(1, cleared - (state?.pendingBattleId ? 1 : 0));
        const matches = rows.filter(row => row?.idx === stage);
        const map = matches[0]?.map;
        if (matches.length !== 1 || typeof map !== "string" || !/^map[0-9]+$/.test(map)) {
            throw new Error("主线背景配置缺失或重复：chapterreward/" + stage);
        }
        return Object.freeze({
            key: (formal ? "battle:" : "idle:") + map,
            stage,
            map,
            background: formal ? "chapter/ui/" + map + "/spriteFrame"
                : "chapter/ui/hang/" + map + "_B/spriteFrame",
            floor: formal ? null : "chapter/ui/hang/" + map + "_F/spriteFrame",
        });
    }
}
