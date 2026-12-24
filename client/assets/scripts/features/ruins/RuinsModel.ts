/** 遗迹进度与本服排行的会话快照。旧幂等回执不能倒退日界或资产版本。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { RuinsRankState, RuinsState } from "./data/RuinsData";

export class RuinsModel extends BaseModel {
    public static readonly instance = new RuinsModel();
    private progress: RuinsState | null = null;
    private ranking: RuinsRankState | null = null;

    public get state(): RuinsState | null {
        return this.progress;
    }

    public get rank(): RuinsRankState | null {
        return this.ranking;
    }

    /** 只接受当前角色且不早于已显示状态的进度。 */
    public commit(state: RuinsState): boolean {
        const previous = this.progress;
        if (previous && (previous.roleId !== state.roleId || previous.assetRevision > state.assetRevision
            || previous.resetAtSeconds > state.resetAtSeconds)) {
            return false;
        }
        this.progress = state;
        this.incrementVersion();
        return true;
    }

    public commitRank(rank: RuinsRankState): void {
        this.ranking = rank;
        this.incrementVersion();
    }

    /** 换号注销清除上一角色名次与领取标志。 */
    protected onReset(): void {
        this.progress = null;
        this.ranking = null;
    }
}
