/** 冥域规则展示。预览关卡和累计扫荡使用同源导表，后者只接收服务端已通关层。 */
import { HADES_RULES } from "../../../game/config/HadesRules.generated";
import type { HadesFloor, HadesReward } from "../data/HadesData";

export class HadesRulesUtils {
    private constructor() {}

    /** 取域内真实层；1–6 和 7–12 两组拥有相同的显示层号。 */
    public static floor(domain: number, floor: number): HadesFloor {
        return HADES_RULES.floors.find(row => row.domain === domain && row.floor === floor)!;
    }

    /** 按首次出现顺序归并同种物品，显示整段通关奖励。 */
    public static sweepRewards(domain: number, passFloor: number): HadesReward[] {
        const rewards = new Map<number, number>();
        for (const row of HADES_RULES.floors) {
            if (row.domain === domain && row.floor <= passFloor) {
                for (const reward of row.sweepReward) {
                    rewards.set(reward.itemId, (rewards.get(reward.itemId) ?? 0) + reward.quantity);
                }
            }
        }
        return Array.from(rewards, ([itemId, quantity]) => ({ itemId, quantity }));
    }
}
