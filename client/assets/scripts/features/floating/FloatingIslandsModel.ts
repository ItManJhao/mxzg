/** 当前账号的浮空岛快照。关闭期可回看上场，战报和结算独立由战斗管家持有。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { FloatingIslandsRankState, FloatingIslandsState } from "./data/FloatingIslandsData";

export class FloatingIslandsModel extends BaseModel {
    public static readonly instance = new FloatingIslandsModel();
    private progress: FloatingIslandsState | null = null;
    private ranking: FloatingIslandsRankState | null = null;

    public get state(): FloatingIslandsState | null { return this.progress; }
    public get rank(): FloatingIslandsRankState | null { return this.ranking; }

    /** 阶段截止秒单调递增，跨零点 3 → 1 可以回看最近有结算的旧日期。 */
    public commit(next: FloatingIslandsState): boolean {
        const previous = this.progress;
        if (previous && (previous.roleId !== next.roleId || next.assetRevision < previous.assetRevision
            || next.stageEndAtSeconds < previous.stageEndAtSeconds
            || (next.sessionDay < previous.sessionDay && next.stage !== 1))) {
            return false;
        }
        if (next.sessionDay !== previous?.sessionDay) {
            this.ranking = null;
        } else if (next.serverTotalDamage < previous.serverTotalDamage) {
            // 榜单与主状态并行到达，较旧的主状态只能更新次数、阶段等独立字段。
            next = { ...next, serverTotalDamage: previous.serverTotalDamage, topThree: previous.topThree };
        }
        this.progress = next;
        this.incrementVersion();
        return true;
    }

    /** 榜单按活动日隔离，避免换场后显示旧名次。 */
    public commitRank(next: FloatingIslandsRankState | null): void {
        if (!next || (next.roleId === this.progress?.roleId && next.sessionDay === this.progress.sessionDay)) {
            // 同场他人挑战会改变达标档和前三名。本人次数、资产和战果仅取主状态。
            if (next && next.serverTotalDamage > this.progress.serverTotalDamage) {
                this.progress = { ...this.progress, serverTotalDamage: next.serverTotalDamage,
                    topThree: next.entries.slice(0, 3) };
            }
            this.ranking = next;
            this.incrementVersion();
        }
    }

    protected onReset(): void {
        this.progress = this.ranking = null;
    }
}
