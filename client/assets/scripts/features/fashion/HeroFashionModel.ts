/** 保存当前角色已核准的皮肤状态。历史回执不修改权益或实例外观。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { HeroFashionEntry, HeroFashionState } from "./data/HeroFashionData";

export class HeroFashionModel extends BaseModel {
    public static readonly instance = new HeroFashionModel();
    private current: HeroFashionState | null = null;

    public get state(): HeroFashionState | null { return this.current; }

    /** 同一模板可能有多款外观，权益按皮肤编号查找。 */
    public find(fashionId: number): HeroFashionEntry | undefined {
        return this.current?.fashions.find(row => row.fashionId === fashionId);
    }

    /** 只接受控制器与资产版本对齐后的查询。 */
    public replace(state: HeroFashionState): void {
        this.current = state;
        this.incrementVersion();
    }

    protected onReset(): void {
        this.current = null;
    }
}
