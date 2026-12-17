/** 召唤祈愿状态只接受当前角色的查询结果。冻结兑换回执不参与余额或资格计算。 */
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { HeroPrayerState } from "./data/HeroPrayerData";

export class HeroPrayerModel extends BaseModel {
    public static readonly instance = new HeroPrayerModel();
    private snapshot: HeroPrayerState | null = null;

    public get state(): HeroPrayerState | null {
        return this.snapshot;
    }

    /** 到期秒仍可兑换，下一秒起停止展示资格并等待重新校时。 */
    public get remaining(): number {
        const state = this.snapshot;
        return state?.active ? state.endsAtSeconds - (GlobalClock.instance.nowSeconds() ?? state.serverTimeSeconds) : -1;
    }

    public get ready(): boolean {
        return this.remaining >= 0 && this.snapshot!.points >= this.snapshot!.cost;
    }

    public replace(state: HeroPrayerState): void {
        this.snapshot = state;
        this.incrementVersion();
    }

    protected onReset(): void {
        this.snapshot = null;
    }
}
