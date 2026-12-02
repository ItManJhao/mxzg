/**
 * 竞技场 Model 保存对手、攻防记录、积分榜、赛季和专用防守阵容。
 * ArenaController 提交服务端结果，页面读取同一份状态，切换角色时整体清空。
 */
import type { SettledBattleData } from "../battle/data/BattleViewData";
import type {
    ArenaDefenseData,
    ArenaRankings,
    ArenaSeasonData,
    ArenaShopState,
    ArenaState,
} from "./data/ArenaModelData";
import type { FormationSaveRequest } from "../hero/data/FormationData";

export class ArenaModel {
    /** 当前应用的唯一竞技场状态。 */
    public static readonly instance = new ArenaModel();
    /** 上次服务器交付的对手和历史，换号时清空。 */
    public state: ArenaState | null = null;
    /** 最近提交的本服积分榜，换号重置。 */
    public ranking: ArenaRankings | null = null;
    /** 最近提交的赛季和周箱状态，换号重置。 */
    public season: ArenaSeasonData | null = null;
    /** 读写专用防守阵容的权威视图，换号重置。 */
    public defense: ArenaDefenseData | null = null;
    /** 当前竞技商店目录，换号重置。 */
    public shop: ArenaShopState | null = null;
    /** 本次结算或点选历史交给当前竞技场页播放，取走或换号后清空。 */
    private battle: SettledBattleData | null = null;

    /** 接收已冻结的原战报和对应展示参数。 */
    public setBattle(battle: SettledBattleData): void {
        this.battle = battle;
    }

    /** 取走一次待展示战报，不改变服务器结果。 */
    public takeBattle(): SettledBattleData | null {
        const battle = this.battle;
        this.battle = null;
        return battle;
    }

    /** 当前角色离开时释放竞技场状态和残留演出。 */
    public reset(): void {
        this.state = null;
        this.ranking = null;
        this.season = null;
        this.defense = null;
        this.shop = null;
        this.battle = null;
    }
}
