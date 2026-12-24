/** 主线状态刷新和挂机领取回执通知，由主线和挂机奖励界面订阅。 */
import type { IdleClaimConfirmationData } from "../data/MainChapterIdleClaimData";

export const MainChapterEvent = {
    Updated: "main-chapter.updated",
    PlaybackReady: "main-chapter.playback-ready",
    IdleCollection: "main-chapter.idle-collection",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [MainChapterEvent.Updated]: undefined;
        [MainChapterEvent.PlaybackReady]: undefined;
        [MainChapterEvent.IdleCollection]: IdleClaimConfirmationData;
    }
}
