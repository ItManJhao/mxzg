/** 将权威档位状态投影为首充弹窗的默认选档和主按钮。 */
import type { FirstRechargeTierData } from "../data/FirstRechargeData";

export class FirstRechargeDisplayUtils {
    private constructor() {
    }

    /** 开窗优先选择可领档位，其次是首个未领完的档位。 */
    public static defaultTier(tiers: readonly FirstRechargeTierData[]): FirstRechargeTierData | undefined {
        return tiers.find(tier => tier.hasClaimable) ?? tiers.find(tier => tier.days.some(day => day.status !== "CLAIMED"));
    }

    /** 主按钮随服务端资格、可领取标记及已领取的日奖励切换。 */
    public static action(tier: FirstRechargeTierData): "recharge" | "claim" | "tomorrow" | "claimed" {
        if (!tier.qualified) {
            return "recharge";
        }
        if (tier.hasClaimable) {
            return "claim";
        }
        return tier.days.every(day => day.status === "CLAIMED") ? "claimed" : "tomorrow";
    }
}
