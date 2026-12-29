/** 两域进度与最近一次请求的本服榜。仅保留当前角色的权威快照。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { HadesRankState, HadesState } from "./data/HadesData";

export class HadesModel extends BaseModel {
    public static readonly instance = new HadesModel();
    private progress: HadesState | null = null;
    private ranking: HadesRankState | null = null;

    public get state(): HadesState | null { return this.progress; }
    public get rank(): HadesRankState | null { return this.ranking; }

    /** 上海日切不递增资产版本，幂等原单的旧日状态也不能倒灌。 */
    public commit(next: HadesState): boolean {
        const previous = this.progress;
        if (previous && (next.roleId !== previous.roleId || next.assetRevision < previous.assetRevision
            || next.resetAtSeconds < previous.resetAtSeconds)) {
            return false;
        }
        this.progress = next;
        this.incrementVersion();
        return true;
    }

    public commitRank(next: HadesRankState | null): void {
        this.ranking = next;
        this.incrementVersion();
    }

    protected onReset(): void {
        this.progress = this.ranking = null;
    }
}
