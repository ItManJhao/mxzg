/** 提供当前角色的殿堂快照给主城红点和殿堂页面，只有控制器提交状态。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { HeroPalaceState } from "./data/HeroPalaceData";

export class HeroPalaceModel extends BaseModel {
    public static readonly instance = new HeroPalaceModel();
    private snapshot: HeroPalaceState | null = null;

    public get state(): HeroPalaceState | null {
        return this.snapshot;
    }

    /** 查询与操作回包均整份替换，避免各原服榜单和个人资格错位。 */
    public replace(state: HeroPalaceState): void {
        this.snapshot = state;
        this.incrementVersion();
    }

    /** 退出角色后不再展示其名次和今日膜拜记录。 */
    protected onReset(): void {
        this.snapshot = null;
    }
}
