/** 保存当前角色的双月卡状态，由控制器提交，福利入口和月卡弹窗共同读取。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { MonthCardState, MonthCardStatusData } from "./data/MonthCardData";

export class MonthCardModel extends BaseModel {
    public static readonly instance = new MonthCardModel();

    private state: MonthCardState | null = null;

    public get snapshot(): MonthCardState | null {
        return this.state;
    }

    public get hasClaimable(): boolean {
        return this.state?.cards.some(card => card.active && card.claimableDays > 0) ?? false;
    }

    /** 首次开窗优先选中可领卡，两张都不可领时选荣耀月卡。 */
    public defaultCard(): MonthCardStatusData | undefined {
        const cards = this.state?.cards;
        return cards?.find(card => card.active && card.claimableDays > 0) ?? cards?.find(card => card.cardType === 1);
    }

    /** 提交服务端完整状态，供当前角色的入口和弹窗读取。 */
    public replace(state: MonthCardState): void {
        this.state = state;
        this.incrementVersion();
    }

    /** 退出或换号时清空上一角色的月卡状态。 */
    protected onReset(): void {
        this.state = null;
    }
}
