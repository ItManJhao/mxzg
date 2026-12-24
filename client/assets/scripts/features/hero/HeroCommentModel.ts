/** 当前打开的英雄模板评论列表。仅提交服务端当前列表，不合并历史写回执。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { HeroCommentState } from "./data/HeroCommentData";

export class HeroCommentModel extends BaseModel {
    public static readonly instance = new HeroCommentModel();
    private current: HeroCommentState | null = null;

    public get state(): HeroCommentState | null { return this.current; }

    /** 保留服务端排序和热评标志，整组替换个人互动状态。 */
    public commit(state: HeroCommentState): void {
        this.current = state;
        this.incrementVersion();
    }

    /** 退出评论窗或切换角色时清除上次浏览记录。 */
    protected onReset(): void {
        this.current = null;
    }
}
