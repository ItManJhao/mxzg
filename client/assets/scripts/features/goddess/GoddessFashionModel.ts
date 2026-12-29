/** 幻化窗口和入口红点共享当前角色的权威状态，换号清空。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { GoddessFashionState } from "./data/GoddessFashionData";

export class GoddessFashionModel extends BaseModel {
    public static readonly instance = new GoddessFashionModel();
    private snapshot?: GoddessFashionState;

    public get state(): GoddessFashionState | undefined {
        return this.snapshot;
    }

    /** 保留最新的资产版本，旧请求的冻结回执不能覆盖新状态。 */
    public replace(state: GoddessFashionState): void {
        if (!this.snapshot || state.assetRevision >= this.snapshot.assetRevision) {
            this.snapshot = state;
            this.incrementVersion();
        }
    }

    protected onReset(): void {
        this.snapshot = undefined;
    }
}
