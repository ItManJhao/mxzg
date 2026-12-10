/** 通用奖励队列的进度通知与召唤奖励窗口的再次召唤请求。 */
import type { RepeatSummonData } from "../data/RewardData";
import type { RewardNotice, RewardProgress } from "../data/RewardNoticeData";

export const RewardEvent = {
    Updated: "reward.updated",
    SummonRepeat: "summon.repeat",
    DisplayClosed: "reward.display.closed",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        /** 已提交的奖励队列和展示进度，角色资产仍由统一快照更新。 */
        [RewardEvent.Updated]: RewardProgress;
        [RewardEvent.DisplayClosed]: RewardNotice;
        /** 点再次召唤时交给召唤页面，照常复查消耗和确认。 */
        [RewardEvent.SummonRepeat]: RepeatSummonData;
    }
}
