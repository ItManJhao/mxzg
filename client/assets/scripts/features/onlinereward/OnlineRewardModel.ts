/** 保存在线奖励的服务端快照。主线和弹窗按公共时钟读取秒数，失联时保留最后的显示值。 */
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { OnlineRewardState } from "./data/OnlineRewardData";

export class OnlineRewardModel extends BaseModel {
    public static readonly instance = new OnlineRewardModel();

    private snapshot: OnlineRewardState | null = null;
    private paused = true;
    private elapsedSeconds = 0;

    public get state(): OnlineRewardState | null {
        return this.snapshot;
    }

    /** 只累加本次快照后的在线时间，重连校准前不把离线时长算入奖励。 */
    public get onlineSeconds(): number {
        const state = this.snapshot;
        if (state && !this.paused) {
            const now = GlobalClock.instance.nowSeconds();
            if (now !== null) {
                this.elapsedSeconds = state.onlineSeconds + Math.max(0, now - state.serverTimeSeconds);
            }
        }
        return this.elapsedSeconds;
    }

    /** 接纳新样本，允许重连后采样秒数回退。全部领完的角色不会再次开放。 */
    public replace(state: OnlineRewardState): void {
        if (this.snapshot?.completed && !state.completed) {
            return;
        }
        this.snapshot = state;
        this.elapsedSeconds = state.onlineSeconds;
        this.paused = state.completed;
        this.incrementVersion();
    }

    /** 断线和进入后台时冻结，等待新连接收到权威状态。 */
    public pause(): void {
        this.paused = true;
    }

    /** 换号后不保留原角色的奖励和计时。 */
    protected onReset(): void {
        this.snapshot = null;
        this.elapsedSeconds = 0;
        this.paused = true;
    }
}
