/** 殿堂页面、奖励窗和控制器共用的原服选择、个人名次与页签红点计算。 */
import type { HeroPalaceBoard, HeroPalaceServer, HeroPalaceState } from "../data/HeroPalaceData";

export class HeroPalaceDisplayUtils {
    private constructor() {}

    /** 首次进入或原服列表变化时回到本人原服。 */
    public static server(state: HeroPalaceState, originServerId = state.originServerId): HeroPalaceServer {
        return state.servers.find(server => server.originServerId === originServerId)
            ?? state.servers.find(server => server.originServerId === state.originServerId)!;
    }

    /** 按榜号取当前原服的榜，切服时沿用原选中的属性。 */
    public static board(server: HeroPalaceServer, type: number): HeroPalaceBoard {
        return server.boards.find(board => board.palaceType === type)!;
    }

    /** 同一榜号每日只能膜拜一次，跨原服共享进度。 */
    public static canWorship(state: HeroPalaceState, board: HeroPalaceBoard): boolean {
        return board.seats.length > 0 && !state.worshippedTypes.includes(board.palaceType);
    }

    /** 仅本人原服上榜可领，已领取仍保留原名次以显示领取状态。 */
    public static claimRank(state: HeroPalaceState, server: HeroPalaceServer, board: HeroPalaceBoard): number {
        if (server.originServerId !== state.originServerId) {
            return 0;
        }
        return board.seats.find(seat => seat.roleId === state.roleId)?.rankNo ?? 0;
    }

    /** 页签合并本榜永久名次奖励和当日膜拜两种提示。 */
    public static hasDot(state: HeroPalaceState, server: HeroPalaceServer, board: HeroPalaceBoard): boolean {
        return this.canWorship(state, board)
            || (!state.claimedTypes.includes(board.palaceType) && this.claimRank(state, server, board) > 0);
    }
}
