/** 保存当前角色唯一的排行总览及已读详情。数据由 RankingController 提交，换号时清空。 */
import type { RankingBoardData, RankingBoardKind, RankingDetail, RankingEntry, RankingOverviewData } from "./data/RankingData";

export class RankingModel {
    /** 同一场景的总览和详情共用该实例。 */
    public static readonly instance = new RankingModel();
    /** 最近一次提交的总览，首次读取前和换号后为 null。 */
    private overview: RankingOverviewData | null = null;
    /** 当前会话读取过的榜单，按榜种索引。 */
    private readonly details = new Map<RankingBoardKind, RankingDetail>();

    /** 大厅按钮、页签和主城红点共用此条件。竞技场只在自己的玩法内点赞。 */
    public static canLike(board: RankingBoardData): board is RankingBoardData & { leader: RankingEntry } {
        return board.kind !== "ARENA" && !!board.leader && !board.liked;
    }

    /** 主城聚合本服与已开放的跨服榜单。 */
    public get hasPendingLike(): boolean {
        return this.overview?.boards.some(RankingModel.canLike) ?? false;
    }

    /** 获取已提交的榜首与点赞状态。 */
    public get state(): RankingOverviewData | null {
        return this.overview;
    }

    /** 切换榜单时返回同榜最近一次已提交的详情。 */
    public detailFor(kind: RankingBoardKind): RankingDetail | null {
        return this.details.get(kind) ?? null;
    }

    /** 整体替换总览，通知由控制器在提交后发送。 */
    public setOverview(overview: RankingOverviewData): void {
        this.overview = overview;
    }

    /** 替换对应榜单的详情。 */
    public setDetail(detail: RankingDetail): void {
        this.details.set(detail.kind, detail);
    }

    /** 角色离开时清空所有排行榜状态。 */
    public reset(): void {
        this.overview = null;
        this.details.clear();
    }
}
