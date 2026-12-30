/** 当前角色的时空魔塔进度与周榜。已通层数永久保留，录像与原单回执由战斗通道持有。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { TimeTowerRankState, TimeTowerState } from "./data/TimeTowerData";

export class TimeTowerModel extends BaseModel {
    public static readonly instance = new TimeTowerModel();
    private progress: TimeTowerState | null = null;
    private ranking: TimeTowerRankState | null = null;

    public get state(): TimeTowerState | null { return this.progress; }
    public get rank(): TimeTowerRankState | null { return this.ranking; }

    /** 周一重置周榜和周通关数，迟到的旧周、旧阶段或旧资产不能覆盖当前进度。 */
    public commit(next: TimeTowerState): boolean {
        const previous = this.progress;
        if (previous && (previous.roleId !== next.roleId || next.assetRevision < previous.assetRevision
            || next.currentLayer < previous.currentLayer || next.stageEndAtSeconds < previous.stageEndAtSeconds
            || next.seasonWeek < previous.seasonWeek)) {
            return false;
        }
        if (next.seasonWeek !== previous?.seasonWeek) {
            this.ranking = null;
        }
        this.progress = next;
        this.incrementVersion();
        return true;
    }

    /** 榜单与进度独立读取，跨周后丢弃上周榜单。 */
    public commitRank(next: TimeTowerRankState | null): void {
        if (!next || (next.roleId === this.progress?.roleId && next.seasonWeek === this.progress.seasonWeek)) {
            this.ranking = next;
            this.incrementVersion();
        }
    }

    protected onReset(): void {
        this.progress = this.ranking = null;
    }
}
