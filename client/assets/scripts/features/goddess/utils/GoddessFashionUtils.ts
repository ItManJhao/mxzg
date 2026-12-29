/** 按同源配方及任务状态投影按钮、属性和红点，不本地模拟任务进度或发奖。 */
import { GODDESS_FASHION_RULES as rules } from "../../../game/config/GoddessFashionRules.generated";
import type { GoddessFashionState, GoddessFashionTask } from "../data/GoddessFashionData";

export class GoddessFashionUtils {
    private constructor() {}

    /** 以份数做步进，产出不可超出服务端有符号整数上界。 */
    public static smeltLimit(hearts: number): number {
        return Math.min(Math.floor(hearts / rules.recipe.costQuantity), Math.floor(2147483647 / rules.recipe.rewardQuantity));
    }

    /** 两项常驻加成同值，万分点转百分数，和当前穿戴无关。 */
    public static bonus(state: GoddessFashionState): number {
        return rules.fashions.reduce((sum, row) => state.activeTypes.includes(row.type)
            ? sum + row.attributes[201] : sum, 0) / 100;
    }

    public static claimable(task: GoddessFashionTask): boolean {
        return !task.claimed && task.progress >= task.target;
    }

    /** 首款须领齐全部任务，另两款仅看灵力，三款均不要求先解锁前一款。 */
    public static canActivate(state: GoddessFashionState, type: number, spirit: number): boolean {
        const row = rules.fashions.find(entry => entry.type === type);
        if (!row || !state.allGoddessesUnlocked || state.activeTypes.includes(type)) {
            return false;
        }
        return row.unlockType === 1
            ? state.tasks.length === rules.tasks.length && state.tasks.every(task => task.claimed)
            : spirit >= row.costQuantity;
    }

    /** 仅提示可领奖、可激活。角色与世界门槛由控制器统一判断。 */
    public static hasReminder(state: GoddessFashionState | undefined, spirit: number): boolean {
        return !!state?.allGoddessesUnlocked && (state.tasks.some(GoddessFashionUtils.claimable)
            || rules.fashions.some(row => GoddessFashionUtils.canActivate(state, row.type, spirit)));
    }
}
