/** 保存已经接纳的祭坛货架和英雄占用快照，背包余额和英雄名册由各自模块持有。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { AltarShopState } from "./data/AltarData";

export class AltarModel extends BaseModel {
    public static readonly instance = new AltarModel();

    private state: AltarShopState | null = null;

    public get snapshot(): AltarShopState | null {
        return this.state;
    }

    /** 提交同一角色的货架；已知更高货架版本时丢弃历史回执。 */
    public replace(state: AltarShopState): void {
        if (this.state && state.shelfVersion < this.state.shelfVersion) {
            return;
        }
        this.state = state;
        this.incrementVersion();
    }

    /** 切换角色时撤销该角色的货架和占用缓存。 */
    protected onReset(): void {
        this.state = null;
    }
}
