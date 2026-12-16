/** 在线奖励控制器。统一认证通道交付查询、领取和月卡推送，未决领取沿用原请求编号恢复。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import type { OnlineRewardClaimReceipt, OnlineRewardState, OnlineRewardTrack } from "./data/OnlineRewardData";
import { OnlineRewardModel } from "./OnlineRewardModel";
import { OnlineRewardEvent } from "./utils/OnlineRewardEvent";
import { OnlineRewardUtils } from "./utils/OnlineRewardUtils";

type Command =
    | { name: typeof Protocol.ONLINE_REWARD_STATUS; body: object }
    | { name: typeof Protocol.ONLINE_REWARD_CLAIM; body: { requestId: string; tierId: number; track: OnlineRewardTrack } };

export class OnlineRewardController extends BaseController {
    public static readonly instance = new OnlineRewardController();
    public readonly model = OnlineRewardModel.instance;

    private readonly gate = new SerialRequestGate<Command>();
    private operations?: Pick<AccountOperations, "deliver">;
    private ready = false;
    private readRequested = false;
    private attempt = 0;
    private retryTimer?: ReturnType<typeof setTimeout>;

    /** 自动重试耗尽时允许再次点击，但守卫仍只接受原命令。 */
    public get busy(): boolean {
        return this.gate.inFlight || this.retryTimer !== undefined || (!this.ready && this.gate.busy);
    }

    /** 场景启动时注入认证通道，奖励展示由应用统一接收发奖推送。 */
    public configure(operations: Pick<AccountOperations, "deliver">): void {
        this.operations = operations;
    }

    /** 登录、重连及回前台鉴权通过后，先恢复未决领取，再查询一次登记新连接推送。 */
    public sync(): void {
        this.ready = true;
        this.status();
    }

    /** 失联时停止推算秒数并保留未确认的领取，状态查询由下次鉴权重发。 */
    public pause(): void {
        if (!this.ready) {
            return;
        }
        this.ready = false;
        this.model.pause();
        this.gate.fail(this.gate.pending?.name === Protocol.ONLINE_REWARD_CLAIM, true);
        this.cancelRetry();
        this.emit(OnlineRewardEvent.Changed, undefined);
    }

    /** 主线进入或月卡到期时校准。同一笔操作期间的多次刷新合并为一次补读。 */
    public status(): void {
        if (this.ready) {
            this.readRequested = true;
            this.drain();
        }
    }

    /** 允许跳领，各档共用一个领取通道。导购、未达标和已领状态不发请求。 */
    public claim(tierId: number, track: OnlineRewardTrack): boolean {
        const state = this.model.state;
        if (!this.ready || this.busy || !state || state.completed) {
            return false;
        }
        const pending = this.gate.pending;
        if (pending?.name === Protocol.ONLINE_REWARD_CLAIM) {
            if (pending.body.tierId !== tierId || pending.body.track !== track) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("onlineReward.retryOriginal"));
                return false;
            }
            this.drain();
            return true;
        }
        const tier = state.tiers.find(row => row.tierId === tierId);
        const action = tier && OnlineRewardUtils.action(tier, this.model.onlineSeconds, state.hasActiveMonthCard);
        if (action !== (track === 1 ? "normal" : "double")) {
            return false;
        }
        this.gate.enqueue({
            name: Protocol.ONLINE_REWARD_CLAIM,
            body: { requestId: RequestIdUtils.create(), tierId, track },
        });
        this.drain();
        this.emit(OnlineRewardEvent.Changed, undefined);
        return true;
    }

    /** 推送与请求可能同秒交错。保留已接纳的推送，重放或交错时补查，绝不用冻结回执回滚进度。 */
    public onNotify(protocol: ProtocolName, body: unknown): void {
        if (!this.ready) {
            return;
        }
        if (protocol === Protocol.ONLINE_REWARD_CHANGED) {
            const state = body as OnlineRewardState;
            if (this.model.state && state.serverTimeSeconds < this.model.state.serverTimeSeconds) {
                return;
            }
            this.model.replace(state);
            if (this.gate.inFlight) {
                this.readRequested = true;
            }
        } else {
            const replayed = this.gate.complete();
            if (protocol === Protocol.ONLINE_REWARD_CLAIM) {
                const receipt = body as OnlineRewardClaimReceipt;
                // 普通档全部完成是不可逆终态，补查期间也应立即收起入口。
                if (receipt.state.completed || (!replayed && !this.readRequested)) {
                    this.model.replace(receipt.state);
                }
                if (receipt.bonusMailQueued) {
                    GlobalUI.instance.toast(GlobalI18n.instance.t("onlineReward.mailQueued"));
                }
            } else if (!this.readRequested) {
                this.model.replace(body as OnlineRewardState);
            }
            this.drain();
        }
        this.emit(OnlineRewardEvent.Changed, undefined);
    }

    /** 状态回包和月卡变更推送使用同一份服务端状态。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.ONLINE_REWARD_STATUS, Protocol.ONLINE_REWARD_CLAIM, Protocol.ONLINE_REWARD_CHANGED,
        ]));
    }

    /** 换角或退出时，旧命令、延迟查询与计时样本同时清空。 */
    protected onResetSession(): void {
        this.ready = false;
        this.readRequested = false;
        this.cancelRetry();
        this.gate.reset();
        this.model.reset();
        this.emit(OnlineRewardEvent.Changed, undefined);
    }

    /** 场景关闭后释放应用注入的通道。 */
    protected onDispose(): void {
        this.operations = undefined;
    }

    /** 离线或换号时撤销繁忙退避，新连接由鉴权重新安排请求。 */
    private cancelRetry(): void {
        clearTimeout(this.retryTimer);
        this.retryTimer = undefined;
    }

    /** 重放沿用原命令，但每次发送单独关联回调，避免旧连接的迟到失败中止新连接。 */
    private drain(retry = false): void {
        if (!this.ready || !this.operations || !this.isInitialized || this.busy) {
            return;
        }
        if (this.gate.pending) {
            this.gate.begin();
        } else if (this.readRequested) {
            this.readRequested = false;
            this.gate.begin({ name: Protocol.ONLINE_REWARD_STATUS, body: {} });
        }
        const command = this.gate.pending;
        if (!command) {
            return;
        }
        const attempt = ++this.attempt;
        const current = () => this.gate.inFlight && attempt === this.attempt;
        void this.operations.deliver(command.name, command.body, frame => {
            if (current()) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (current()) {
                this.failed(command, error, retry);
            }
        });
    }

    /** 重放遇到 BUSY 只表示本次未执行，原领取结果仍未知。自动重试一次后等玩家点击或下次校准。 */
    private failed(command: Command, error: unknown, retry: boolean): void {
        const failure = error instanceof SocketFailure ? error : undefined;
        if (failure?.interrupted) {
            this.pause();
            return;
        }
        const replayBusy = failure?.code === "BUSY" && this.gate.reloadAfterReplay;
        this.gate.fail(command.name === Protocol.ONLINE_REWARD_CLAIM, replayBusy);
        if (failure?.unauthorized) {
            this.pause();
            return;
        }
        if (failure?.code === "BUSY" && (replayBusy || command.name === Protocol.ONLINE_REWARD_STATUS)) {
            this.readRequested = replayBusy || !retry;
            if (!retry) {
                this.retryTimer = setTimeout(() => {
                    this.retryTimer = undefined;
                    this.drain(true);
                }, 500);
            } else if (replayBusy) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("onlineReward.retryOriginal"));
            }
        } else if (command.name === Protocol.ONLINE_REWARD_CLAIM) {
            GlobalUI.instance.toast(failure?.message ?? GlobalI18n.instance.t("commerce.feedback.requestFailed"));
            this.status();
        } else if (this.readRequested) {
            this.drain();
        } else {
            GlobalLog.shared.classified("MODULE", "warn", "OnlineRewardController", "查询在线奖励失败：" + (failure?.code ?? "UNKNOWN"));
        }
        this.emit(OnlineRewardEvent.Changed, undefined);
    }
}
