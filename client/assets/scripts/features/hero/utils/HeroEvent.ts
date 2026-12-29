/** 英雄养成的装备、升星、宝石、神器与神装变更通知及分享入口。 */
import type { EquipmentReceipt, HeroStarReceipt, JewelReceipt } from "../data/HeroControllerData";

export const HeroEvent = {
    ArtifactUpdated: "hero.artifact.updated",
    EquipmentUpdated: "hero-equipment:updated",
    GodEquipmentUpdated: "hero-god-equipment:updated",
    JewelUpdated: "hero-jewel:updated",
    ShareRequested: "hero.shareRequested",
    StarUpdated: "hero.star.updated",
    AwakenUpdated: "hero.awaken.updated",
    StarResultClosed: "hero.star.resultClosed",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        /** 交易等待状态变化，实际穿戴仍由名册通知更新。 */
        [HeroEvent.ArtifactUpdated]: undefined;
        /** 按钮等待状态变化或收到本次装备操作结果。 */
        [HeroEvent.EquipmentUpdated]: EquipmentReceipt | undefined;
        /** 神装操作等待状态变化，页面仍读同一名册快照。 */
        [HeroEvent.GodEquipmentUpdated]: undefined;
        /** 宝石操作开始或失败时为空，成功时携带本次回执。 */
        [HeroEvent.JewelUpdated]: JewelReceipt | undefined;
        /** 应用层判定可选频道，有权分享时才收起设置窗。 */
        [HeroEvent.ShareRequested]: { readonly heroId: string; accepted(): void };
        [HeroEvent.StarUpdated]: HeroStarReceipt | undefined;
        [HeroEvent.AwakenUpdated]: undefined;
        [HeroEvent.StarResultClosed]: undefined;
    }
}
