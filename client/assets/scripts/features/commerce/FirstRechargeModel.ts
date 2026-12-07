/** 保存当前角色的超值首充状态，由 Controller 提交，主城入口与弹窗共同读取。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { FirstRechargeState } from "./data/FirstRechargeData";

export class FirstRechargeModel extends BaseModel {
    public static readonly instance = new FirstRechargeModel();

    private state: FirstRechargeState | null = null;

    public get snapshot(): FirstRechargeState | null {
        return this.state;
    }

    public get entryVisible(): boolean {
        return this.state !== null && this.state.unlocked && !this.state.completed;
    }

    /** 提交当前角色的完整状态，供页面和主城入口更新。 */
    public replace(state: FirstRechargeState): void {
        this.state = state;
        this.incrementVersion();
    }

    /** 在退出或换号时使前一角色的状态失效。 */
    protected onReset(): void {
        this.state = null;
    }
}
