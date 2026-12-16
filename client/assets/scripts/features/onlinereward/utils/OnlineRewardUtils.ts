/** 主线入口和在线奖励弹窗共用的档位展示规则，实际领取资格由服务端判定。 */
import { GlobalTimeUtils } from "../../../kernel/core/GlobalTimeUtils";
import type { OnlineRewardAction, OnlineRewardState, OnlineRewardTierData } from "../data/OnlineRewardData";

export class OnlineRewardUtils {
    private constructor() {
    }

    /** 普通奖励严格超过门槛才可领。二领需先领过普通奖励，未持卡时只展示导购。 */
    public static action(tier: OnlineRewardTierData, onlineSeconds: number, hasActiveMonthCard: boolean): OnlineRewardAction {
        if (!tier.normalClaimed) {
            return onlineSeconds > tier.requiredSeconds ? "normal" : "waiting";
        }
        if (tier.doubleEligible && !tier.doubleClaimed) {
            return hasActiveMonthCard ? "double" : "guide";
        }
        return "claimed";
    }

    /** 任意一档可实际发起领取时，主线入口显示可领取。 */
    public static claimable(state: OnlineRewardState, onlineSeconds: number): boolean {
        return !state.completed && state.tiers.some(tier => {
            const action = OnlineRewardUtils.action(tier, onlineSeconds, state.hasActiveMonthCard);
            return action === "normal" || action === "double";
        });
    }

    /** 跳过已领取和已达标的普通档，无下一档倒计时时返回 null。 */
    public static remaining(state: OnlineRewardState, onlineSeconds: number): number | null {
        const next = state.tiers.find(tier => !tier.normalClaimed && onlineSeconds <= tier.requiredSeconds);
        return next ? next.requiredSeconds + 1 - onlineSeconds : null;
    }

    /** 倒计时沿用全局总小时、分、秒格式。 */
    public static formatTime(seconds: number): string {
        return GlobalTimeUtils.formatHoursMinutesSeconds(seconds);
    }
}
