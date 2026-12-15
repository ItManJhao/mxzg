/** 018 七日目标的唯一角色快照。轮内按版本前进，休整时撤下过期入口。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { SevenDayTargetState } from "./data/SevenDayTargetData";

export class SevenDayTargetModel extends BaseModel {
    public static readonly instance = new SevenDayTargetModel();
    private state?: SevenDayTargetState;

    public get snapshot(): SevenDayTargetState | undefined {
        return this.state;
    }

    /** 服务端决定解锁资格，到期后即使补读未完成也不再接受领取。 */
    public availableAt(nowSeconds: number): SevenDayTargetState | undefined {
        const state = this.state;
        return state?.active && state.visible && state.startsAtSeconds <= nowSeconds && nowSeconds < state.endsAtSeconds
            ? state : undefined;
    }

    public hasClaimableAt(nowSeconds: number): boolean {
        return !!this.availableAt(nowSeconds)?.redDot;
    }

    /** 仅由认证通道同角色的后继快照覆盖。 */
    public replace(state: SevenDayTargetState): boolean {
        if (this.state && !this.isNewer(this.state, state)) {
            return false;
        }
        this.state = state;
        this.incrementVersion();
        return true;
    }

    protected onReset(): void {
        this.state = undefined;
    }

    /** 休整态的轮号和版本均为零，用下轮起点排序。起点为零表示不再开轮。 */
    private isNewer(previous: SevenDayTargetState, state: SevenDayTargetState): boolean {
        if (state.roleId !== previous.roleId) {
            return false;
        }
        if (previous.active && state.active) {
            return state.roundId > previous.roundId
                || (state.roundId === previous.roundId && state.revision > previous.revision);
        }
        const start = previous.active ? previous.startsAtSeconds : previous.nextStartsAtSeconds;
        if (!start) {
            return false;
        }
        return state.active ? state.startsAtSeconds >= start
            : !state.nextStartsAtSeconds || state.nextStartsAtSeconds > start;
    }
}
