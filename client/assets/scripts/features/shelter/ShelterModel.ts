/** 月神庇护所角色状态与本服排行。由认证 Controller 提交，窗口关闭不清空快照。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import { SHELTER_KILL_TIERS, type ShelterRankState, type ShelterState } from "./data/ShelterData";

export class ShelterModel extends BaseModel {
    public static readonly instance = new ShelterModel();

    private snapshot: ShelterState | null = null;
    private ranking: ShelterRankState | null = null;

    public get state(): ShelterState | null {
        return this.snapshot;
    }

    public get rank(): ShelterRankState | null {
        return this.ranking;
    }

    /** 击杀资格只按本轮计数和服务端已领档位投影。 */
    public get canClaim(): boolean {
        const state = this.snapshot;
        return !!state && SHELTER_KILL_TIERS.some(kills =>
            kills <= state.winTimes && !state.claimedKillRewards.includes(kills));
    }

    /** 同一次提交的推送与回执顺序不定。相同版本接受回显，但不重复刷新数据。 */
    public commit(state: ShelterState): boolean {
        const previous = this.snapshot;
        if (previous && (state.roleId !== previous.roleId || state.roundId < previous.roundId
            || (state.roundId === previous.roundId && state.revision < previous.revision))) {
            return false;
        }
        if (!previous || previous.roundId !== state.roundId || previous.revision !== state.revision) {
            this.snapshot = state;
            this.incrementVersion();
        }
        return true;
    }

    /** 排行含本服前五十与本人，不覆盖主城五榜。 */
    public commitRank(value: ShelterRankState): void {
        this.ranking = value;
        this.incrementVersion();
    }

    /** 注销及切换角色同时释放地图和排行。 */
    protected onReset(): void {
        this.snapshot = null;
        this.ranking = null;
    }
}
