/** 圣龙唯一会话快照。重放的旧回执不得覆盖更新后的资产版本和同版本的跨日信息。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { DragonState } from "./data/DragonData";

export class DragonModel extends BaseModel {
    public static readonly instance = new DragonModel();
    private data: DragonState | null = null;

    public get state(): DragonState | null { return this.data; }
    public get assetRevision(): number { return this.data?.assetRevision ?? 0; }

    /** 只提交当前角色的非回退快照。 */
    public commit(state: DragonState): boolean {
        const previous = this.data;
        if (previous && (previous.roleId !== state.roleId || previous.assetRevision > state.assetRevision
            || (previous.assetRevision === state.assetRevision && previous.serverTimeSeconds > state.serverTimeSeconds))) {
            return false;
        }
        this.data = state;
        this.incrementVersion();
        return true;
    }

    /** 退出或换号清空进度和版本。 */
    protected onReset(): void {
        this.data = null;
    }
}
