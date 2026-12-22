/** 录像馆当前角色的列表、收藏和只读分享镜像。退出登录时释放全部缓存。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { HeroShareDetailState } from "./data/HeroShareData";
import type { VideoHallState, VideoPersonalState, VideoSummary } from "./data/VideoData";

export class VideoModel extends BaseModel {
    public static readonly instance = new VideoModel();
    private readonly lists = new Map<number, readonly VideoSummary[]>();
    private types: readonly number[] = [];
    private records: readonly VideoSummary[] = [];
    private kept: readonly VideoSummary[] = [];
    private snapshot: HeroShareDetailState | null = null;
    private readonly results = new Map<string, boolean>();

    public get hallByType(): ReadonlyMap<number, readonly VideoSummary[]> { return this.lists; }
    public get enabledTypes(): readonly number[] { return this.types; }
    public get history(): readonly VideoSummary[] { return this.records; }
    public get favorites(): readonly VideoSummary[] { return this.kept; }
    public get detail(): HeroShareDetailState | null { return this.snapshot; }

    /** 不同列表入口可能指向同一场战斗。 */
    public isFavorite(replayId: string): boolean {
        return this.kept.some(row => row.replayId === replayId);
    }

    /** 分类之间允许独立回包，不借用其他签的数据填空。 */
    public commitHall(state: VideoHallState): void {
        this.types = state.enabledTypes;
        this.lists.set(state.videoType, state.entries);
        this.incrementVersion();
    }

    /** 个人记录与收藏分开持有。 */
    public commitPersonal(state: VideoPersonalState): void {
        if (state.kind === 1) {
            this.records = state.entries;
        } else {
            this.kept = state.entries;
        }
        this.incrementVersion();
    }

    /** 仅按服务端确认的收藏条目更新选中态，随后由最新列表校正顺序及裁尾。 */
    public confirmFavorite(entryId: string, row?: VideoSummary): void {
        const rest = this.kept.filter(item => item.entryId !== entryId && item.replayId !== row?.replayId);
        this.kept = row ? [{ ...row, entryId }, ...rest].slice(0, 30) : rest;
        this.incrementVersion();
    }

    /** 只保存当前展开的镜像，绝不合入自己的英雄名册。 */
    public setDetail(detail: HeroShareDetailState | null): void {
        this.snapshot = detail;
        this.incrementVersion();
    }

    /** 可见聊天行只缓存胜负，卡片点击始终重新按分享编号鉴权。 */
    public verdict(shareId: string): boolean | undefined {
        return this.results.get(shareId);
    }

    public rememberVerdict(shareId: string, won: boolean): void {
        this.results.set(shareId, won);
        if (this.results.size > 100) {
            this.results.delete(this.results.keys().next().value!);
        }
    }

    /** 会籍变化或断线时释放所有分享读缓存。 */
    public forgetShares(): void {
        this.results.clear();
        this.setDetail(null);
    }

    protected onReset(): void {
        this.lists.clear();
        this.types = [];
        this.records = [];
        this.kept = [];
        this.snapshot = null;
        this.results.clear();
    }
}
