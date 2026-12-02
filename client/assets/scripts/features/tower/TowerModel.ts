/** 幻境之塔 Model，保存服务端确认的层数、体力、专用阵容和待播放战报。 */
import type { SettledBattleData } from "../battle/data/BattleViewData";
import type { TowerState } from "./data/TowerModelData";
import type { MainFormation } from "../hero/data/HeroSnapshotData";

export class TowerModel {
    /** 当前应用的唯一幻境之塔状态。 */
    public static readonly instance = new TowerModel();
    /** 进入页面查询成功后置入，身份重置时移除。 */
    public state: TowerState | null = null;
    /** 最新结算等待原塔界面播放，取走或退出时清空。 */
    private battle: SettledBattleData | null = null;

    /** 接收一次已结算的塔层战斗；领取与扫荡没有战报。 */
    public setBattle(battle: SettledBattleData): void {
        this.battle = battle;
    }

    /** 消费一次播放意图，播放本身不影响层数或奖励。 */
    public takeBattle(): SettledBattleData | null {
        const battle = this.battle;
        this.battle = null;
        return battle;
    }

    /** 当前角色离开时释放塔状态和残留演出。 */
    public reset(): void {
        this.state = null;
        this.battle = null;
    }
}
