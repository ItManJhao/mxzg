/** 当前角色的日记状态和浏览时的截止时间投影。 */
import type { AdventureDiaryState, AdventureDiaryTaskData } from "./data/AdventureDiaryData";

export class AdventureDiaryModel {
    public static readonly instance = new AdventureDiaryModel();
    private state?: AdventureDiaryState;

    public get snapshot(): AdventureDiaryState | undefined {
        return this.state;
    }

    public availableAt(nowMs: number): AdventureDiaryState | undefined {
        const state = this.state;
        return state?.active && state.unlocked && nowMs > 0 && nowMs < state.endsAtMs! ? state : undefined;
    }

    /** 午夜先撤下旧任务，保留本轮的经验、充值和奖励档。 */
    public tasksAt(nowMs: number): readonly AdventureDiaryTaskData[] {
        const state = this.availableAt(nowMs);
        if (!state || nowMs >= state.dayEndsAtMs!) {
            return [];
        }
        // 原版先陈列可领，再陈列待完成和已领。同组保留配置编号顺序。
        return state.tasks.slice().sort((a, b) => this.taskOrder(a) - this.taskOrder(b) || a.taskId - b.taskId);
    }

    public canClaim(task: AdventureDiaryTaskData): boolean {
        return !task.claimed && task.progress >= task.goal;
    }

    public hasClaimableAt(nowMs: number): boolean {
        const state = this.availableAt(nowMs);
        return !!state && (state.hasClaimableLevel || state.hasClaimableRecharge
            || (nowMs < state.dayEndsAtMs! && state.hasClaimableTask));
    }

    public nextRefreshAt(): number | undefined {
        const state = this.state;
        return state?.active ? state.dayEndsAtMs : state?.nextStartsAtMs;
    }

    public replace(state: AdventureDiaryState): void {
        this.state = state;
    }

    public reset(): void {
        this.state = undefined;
    }

    private taskOrder(task: AdventureDiaryTaskData): number {
        if (task.claimed) {
            return 2;
        }
        return this.canClaim(task) ? 0 : 1;
    }
}
