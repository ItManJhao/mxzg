/** 当前角色的英雄战令赛季，只保存经认证通道交付的服务器投影。 */
import { HERO_PASS_PERIODS, type HeroPassPeriod, type HeroPassState, type HeroPassTaskData } from "./data/HeroPassData";

export class HeroPassModel {
    public static readonly instance = new HeroPassModel();
    private state?: HeroPassState;

    public get snapshot(): HeroPassState | undefined {
        return this.state;
    }

    /** 到期后立即隐藏上期入口，等待新的权威报价和任务。 */
    public availableAt(nowMs: number): HeroPassState | undefined {
        const state = this.state;
        return state?.active && state.unlocked && nowMs < state.endsAtMs! ? state : undefined;
    }

    public taskDeadline(period: HeroPassPeriod): number {
        const state = this.state;
        return (period === "daily" ? state?.dailyEndsAtMs : period === "weekly" ? state?.weeklyEndsAtMs : state?.endsAtMs) ?? 0;
    }

    /** 已跨日或跨周的任务停止展示，等服务端新周期状态替换。 */
    public tasksAt(period: HeroPassPeriod, nowMs: number): readonly HeroPassTaskData[] {
        const state = this.availableAt(nowMs);
        if (!state || nowMs >= this.taskDeadline(period)) {
            return [];
        }
        return period === "daily" ? state.dailyTasks : period === "weekly" ? state.weeklyTasks : state.seasonTasks;
    }

    public canClaim(task: HeroPassTaskData): boolean {
        return !task.claimed && task.progress >= task.goal;
    }

    public hasClaimableTaskAt(nowMs: number): boolean {
        return HERO_PASS_PERIODS.some(period => this.tasksAt(period, nowMs).some(task => this.canClaim(task)));
    }

    public replace(state: HeroPassState): void {
        this.state = state;
    }

    public reset(): void {
        this.state = undefined;
    }
}
