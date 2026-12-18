/** 成长礼包控制器提交当前角色的完整快照，供页面与充值入口读取。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { GrowthGiftState } from "./data/GrowthGiftData";

export class GrowthGiftModel extends BaseModel {
    public static readonly instance = new GrowthGiftModel();

    private snapshot: GrowthGiftState | null = null;

    public get state(): GrowthGiftState | null {
        return this.snapshot;
    }

    /** 仅至尊月卡的当日额外奖励点亮入口。 */
    public get canClaimDaily(): boolean {
        return !!this.snapshot?.supremeCardActive && !this.snapshot.dailyClaimed;
    }

    /** 查询、购买及日奖回执均整份替换。 */
    public replace(state: GrowthGiftState): void {
        this.snapshot = state;
        this.incrementVersion();
    }

    /** 切换角色时撤销上一角色的资格和商品状态。 */
    protected onReset(): void {
        this.snapshot = null;
    }
}
