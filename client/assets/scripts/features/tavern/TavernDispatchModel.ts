/**
 * 酒馆派遣当前角色的任务快照。Controller 提交服务端结果，窗口读取任务与派遣占用。
 * 余额、结束时间和奖励显示来自同一快照，换号时一并清空。
 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { TavernDispatchState } from "../../game/protocol/Protocol";

export class TavernDispatchModel extends BaseModel {
    /** 应用唯一酒馆派遣快照，跨打开窗口复用。 */
    public static readonly instance = new TavernDispatchModel();

    /** 最近一次已接纳的服务器任务列表，首次打开或换号后为空。 */
    private state: TavernDispatchState | null = null;

    /** 返回已提交快照供当前角色的酒馆窗口渲染。 */
    public get snapshot(): TavernDispatchState | null {
        return this.state;
    }

    /** 旧版本回执不覆盖新版状态，当前或更新版本按服务端回包替换。 */
    public commit(next: TavernDispatchState): void {
        if (!this.state || this.state.assetRevision <= next.assetRevision) {
            this.state = next;
            this.incrementVersion();
        }
    }

    /** 退出角色时清空前一会话的任务、点数与占用关系。 */
    protected onReset(): void {
        this.state = null;
    }
}
