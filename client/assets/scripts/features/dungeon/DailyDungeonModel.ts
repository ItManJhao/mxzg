/** 日常副本的数据入口，按副本类型保存权威关卡和每日次数，战报单独由战斗会话管理。 */
import type { DailyDungeonStage, DailyDungeonState } from "./data/DungeonModelData";
import type { DailyDungeonKind } from "./data/DailyDungeonData";
export class DailyDungeonModel {
    /** 单个应用只维护一份按类型索引的副本状态。 */
    public static readonly instance = new DailyDungeonModel();

    /** 各类型最近一次服务端确认的状态，第一次读取完成前无条目。 */
    private readonly states = new Map<DailyDungeonKind, DailyDungeonState>();

    /** 返回指定副本的权威状态，尚未同步时返回 null。 */
    public stateFor(kind: DailyDungeonKind): DailyDungeonState | null {
        return this.states.get(kind) ?? null;
    }

    /** 刷新指定副本的关卡列表和当日次数。 */
    public applyState(kind: DailyDungeonKind, state: DailyDungeonState): void {
        this.states.set(kind, state);
    }

    /** 返回服务器交付的可见关卡，历史首关回执只投影已有状态。 */
    public stagesFor(kind: DailyDungeonKind): readonly DailyDungeonStage[] {
        const state = this.stateFor(kind);
        if (!state) {
            return [];
        }
        if (state.stages?.length) {
            return state.stages;
        }
        return [{
            stageId: state.stageId,
            titleLanguageId: state.titleLanguageId,
            minimumLevel: 0,
            requiredPower: state.requiredPower,
            cleared: state.cleared,
            unlocked: state.unlocked,
            canChallenge: state.canChallenge,
            ribbon: 1,
            rewardPreview: state.rewardPreview,
        }];
    }

    /** 身份变化由应用通知，清空原角色的副本状态。 */
    public reset(): void {
        this.states.clear();
    }
}
