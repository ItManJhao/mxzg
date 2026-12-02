/**
 * 公会战的客户端快照，供主城入口、地图、战况和宝箱共享。
 * 只有控制器提交服务端回包，失去当前会籍或换号时清空。
 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type {
    GuildWarActiveRoad, GuildWarBattleResults, GuildWarChestState, GuildWarMemberFormation, GuildWarState,
} from "../../game/protocol/Protocol";

export class GuildWarModel extends BaseModel {
    /** 应用内唯一的公会战快照。 */
    public static readonly instance = new GuildWarModel();
    /** 最近一次通过校验的赛程和配对，暂未读取时为空。 */
    private current: GuildWarState | null = null;
    /** 本会已读取的各路线战况，键为 1 至 3 的路号，切换会籍时清空。 */
    private readonly routeHistory = new Map<number, GuildWarBattleResults>();
    /** 开战时的双方队列，键为路号；进入新轮次或结束对抗时清空。 */
    private readonly activeRoads = new Map<number, GuildWarActiveRoad>();
    /** 本会已读取的冻结阵容，键为成员角色编号；新轮次或编队变化时过期。 */
    private readonly memberFormations = new Map<string, GuildWarMemberFormation>();
    /** 最近一次宝箱查询或领取后公布的权威奖池。 */
    private rewards: GuildWarChestState | null = null;

    /** 返回当前赛程、匹配和成员资格，页面只能读取。 */
    public get snapshot(): GuildWarState | null {
        return this.current;
    }

    /** 返回当前本会的宝箱盘面。 */
    public get rewardState(): GuildWarChestState | null {
        return this.rewards;
    }

    /** 返回指定道路的已确认战况，首次读取前为空。 */
    public history(road: number): GuildWarBattleResults | null {
        return this.routeHistory.get(road) ?? null;
    }

    /** 返回指定道路的实时候战队列，首次读取或战斗结束后为空。 */
    public activeRoad(road: number): GuildWarActiveRoad | null {
        return this.activeRoads.get(road) ?? null;
    }

    /** 返回该成员的已确认完整队伍，首次读取前为空。 */
    public memberDetail(roleId: string): GuildWarMemberFormation | null {
        return this.memberFormations.get(roleId) ?? null;
    }

    /** 提交当前公会地图，并按赛程和布阵版本废弃过期详情。 */
    public commit(state: GuildWarState): void {
        if (this.current?.battle?.roundStartSeconds !== state.battle?.roundStartSeconds) {
            this.routeHistory.clear();
            this.activeRoads.clear();
        }
        if (state.battle?.status !== "FIGHTING") {
            this.activeRoads.clear();
        }
        if (state.roundStartSeconds !== this.current?.roundStartSeconds
            || state.lineup?.revision !== this.current?.lineup?.revision) {
            this.memberFormations.clear();
        }
        if (!state.rewardAvailable || state.roundStartSeconds !== this.rewards?.roundStartSeconds) {
            this.rewards = null;
        }
        this.current = state;
        this.incrementVersion();
    }

    /** 保存经过认证控制器核对的各路历史。 */
    public commitHistory(road: number, state: GuildWarBattleResults): void {
        this.routeHistory.set(road, state);
        this.incrementVersion();
    }

    /** 保存服务器返回的本路双方队列及当前一场战斗。 */
    public commitActiveRoad(state: GuildWarActiveRoad): void {
        this.activeRoads.set(state.road, state);
        this.incrementVersion();
    }

    /** 保存本会一个已确认成员的完整冻结阵容。 */
    public commitMemberDetail(state: GuildWarMemberFormation): void {
        this.memberFormations.set(state.roleId, state);
        this.incrementVersion();
    }

    /** 保存本会当前轮的宝箱盘面。 */
    public commitRewards(state: GuildWarChestState): void {
        this.rewards = state;
        this.incrementVersion();
    }

    /** 换号或会籍变化时丢弃当前公会的所有展示数据。 */
    protected onReset(): void {
        this.current = null;
        this.routeHistory.clear();
        this.activeRoads.clear();
        this.memberFormations.clear();
        this.rewards = null;
    }
}
