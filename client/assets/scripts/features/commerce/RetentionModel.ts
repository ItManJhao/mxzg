/** 当前角色四项留存福利共用同一份快照，版本只随服务端状态前进。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { RetentionStatusState } from "./data/RetentionData";

export class RetentionModel extends BaseModel {
    public static readonly instance = new RetentionModel();

    private snapshot?: RetentionStatusState;

    public get state(): RetentionStatusState | undefined {
        return this.snapshot;
    }

    /** 状态查询、提交后推送和原单重放可能交错，旧回执不能覆盖较新的进度。 */
    public replace(state: RetentionStatusState): boolean {
        const current = this.snapshot;
        if (current && (state.roleId !== current.roleId || state.revision <= current.revision)) {
            return false;
        }
        this.snapshot = state;
        this.incrementVersion();
        return true;
    }

    protected onReset(): void {
        this.snapshot = undefined;
    }
}
