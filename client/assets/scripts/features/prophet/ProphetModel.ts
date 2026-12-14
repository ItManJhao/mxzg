/** 先知之树只保存当前角色的四池进度和待确认置换，名册与库存由统一快照维护。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { ProphetState } from "./data/ProphetData";

export class ProphetModel extends BaseModel {
    public static readonly instance = new ProphetModel();

    private state: ProphetState | null = null;

    public get snapshot(): ProphetState | null {
        return this.state;
    }

    /** 已冻结的历史回执不得覆盖当前角色的新进度。 */
    public replace(state: ProphetState, roleId: string | undefined): boolean {
        if (state.roleId !== roleId || (this.state && state.revision <= this.state.revision)) {
            return false;
        }
        this.state = state;
        this.incrementVersion();
        return true;
    }

    protected onReset(): void {
        this.state = null;
    }
}
