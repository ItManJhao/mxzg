/** 通过认证通道串行提交超值首充查询与领奖；本模块拥有重放命令和跨日计时。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import { FirstRechargeModel } from "./FirstRechargeModel";
import type { FirstRechargeState } from "./data/FirstRechargeData";
import { CommerceEvent } from "./utils/CommerceEvent";

const BUSY_RETRY_DELAY_MS = 500;
const OVERDUE_UNLOCK_DELAY_MS = 2_000;

type FirstRechargeCommand =
    | { name: typeof Protocol.COMMERCE_FIRST_RECHARGE_STATUS; body: object; busyRetry: boolean }
    | { name: typeof Protocol.COMMERCE_FIRST_RECHARGE_CLAIM; body: { tierId: number; requestId: string } };

export class FirstRechargeController extends BaseController {
    public static readonly instance = new FirstRechargeController();

    private readonly request = new SerialRequestGate<FirstRechargeCommand>();
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private statusRequested = false;
    private statusRetryTimer: ReturnType<typeof setTimeout> | null = null;
    private unlockTimer: ReturnType<typeof setTimeout> | null = null;

    public get busy(): boolean {
        return this.request.busy;
    }

    /** 注入当前应用的认证交付入口。 */
    public configure(operations: Pick<AccountOperations, "deliver">): void {
        this.operations = operations;
    }

    /** 登录或重连资产就绪后补读状态；有中断的领奖时先重放原命令。 */
    public sync(): void {
        this.refresh();
    }

    /** 请求同档全部已解锁的奖励，直到有明确结果才释放本次操作编号。 */
    public claim(tierId: number): boolean {
        const model = FirstRechargeModel.instance;
        if (!this.isInitialized || !this.operations || this.busy || !model.entryVisible
            || !model.snapshot?.tiers.some(tier => tier.tierId === tierId && tier.hasClaimable)) {
            return false;
        }
        this.request.enqueue({
            name: Protocol.COMMERCE_FIRST_RECHARGE_CLAIM,
            body: { tierId, requestId: RequestIdUtils.create() },
        });
        this.drain();
        this.emit(CommerceEvent.FirstRechargeUpdated, undefined);
        return true;
    }

    /** 提交权威状态或补查领奖后的进度，到账表现由统一发奖推送驱动。 */
    public onNotify(protocol: ProtocolName, data: unknown): void {
        switch (protocol) {
            case Protocol.COMMERCE_FIRST_RECHARGE_CHANGED:
                this.refresh();
                return;
            case Protocol.COMMERCE_FIRST_RECHARGE_STATUS: {
                const state = data as FirstRechargeState;
                this.request.complete();
                FirstRechargeModel.instance.replace(state);
                this.scheduleUnlock(state.nextUnlockAtMs);
                break;
            }
            case Protocol.COMMERCE_FIRST_RECHARGE_CLAIM:
                this.request.complete();
                this.statusRequested = true;
                break;
            default:
                return;
        }
        this.drain();
        this.emit(CommerceEvent.FirstRechargeUpdated, undefined);
    }

    /** 属于本模块的回包和提交后推送随控制器一起注册、释放。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.COMMERCE_FIRST_RECHARGE_STATUS,
            Protocol.COMMERCE_FIRST_RECHARGE_CLAIM,
            Protocol.COMMERCE_FIRST_RECHARGE_CHANGED,
        ]));
    }

    /** 换号或退出时结束原角色的请求和跨日计时，并通知入口重绘。 */
    protected onResetSession(): void {
        this.request.reset();
        this.statusRequested = false;
        this.clearStatusRetry();
        this.clearUnlockTimer();
        FirstRechargeModel.instance.reset();
        this.emit(CommerceEvent.FirstRechargeUpdated, undefined);
    }

    /** 释放应用注入的认证通道。 */
    protected onDispose(): void {
        this.operations = null;
    }

    /** 合并在途请求期间收到的查询触发，保留一次读取提交后状态的机会。 */
    private refresh(busyRetry = false): void {
        this.statusRequested = true;
        if (this.drain(busyRetry)) {
            this.emit(CommerceEvent.FirstRechargeUpdated, undefined);
        }
    }

    /** 查询和领奖共用一个请求入口，重放沿用首发参数。 */
    private drain(busyRetry = false): boolean {
        const operations = this.operations;
        if (!this.isInitialized || !operations || this.request.inFlight) {
            return false;
        }
        let command = this.request.pending;
        if (command) {
            this.request.begin();
        } else if (this.statusRequested) {
            this.statusRequested = false;
            this.clearStatusRetry();
            command = { name: Protocol.COMMERCE_FIRST_RECHARGE_STATUS, body: {}, busyRetry };
            this.request.begin(command);
        } else {
            return false;
        }
        const sent = command;
        void operations.deliver(sent.name, sent.body, frame => {
            if (this.request.pending === sent) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => this.onFailure(sent, error));
        return true;
    }

    /** 断线保留幂等领奖等待重连；明确拒绝时补读权威状态。 */
    private onFailure(command: FirstRechargeCommand, error: unknown): void {
        if (this.request.pending !== command) {
            return;
        }
        const failure = error instanceof SocketFailure ? error : null;
        const interrupted = failure?.interrupted === true;
        const claiming = command.name === Protocol.COMMERCE_FIRST_RECHARGE_CLAIM;
        this.request.fail(claiming, interrupted);
        if (!interrupted && !failure?.unauthorized) {
            if (claiming) {
                this.statusRequested = true;
                GlobalUI.instance.toast(failure?.message ?? GlobalI18n.instance.t("commerce.feedback.requestFailed"));
            } else if (failure?.code === "BUSY" && !command.busyRetry && !this.statusRequested) {
                this.statusRetryTimer = setTimeout(() => {
                    this.statusRetryTimer = null;
                    this.refresh(true);
                }, BUSY_RETRY_DELAY_MS);
            } else {
                GlobalLog.shared.classified("MODULE", "warn", "FirstRechargeController", "查询首充状态失败：" + (failure?.code ?? "UNKNOWN"));
            }
            this.drain();
        }
        this.emit(CommerceEvent.FirstRechargeUpdated, undefined);
    }

    /** 按服务端 Unix 毫秒安排单次查询，解锁结果以新状态为准。 */
    private scheduleUnlock(nextUnlockAtMs: number): void {
        this.clearUnlockTimer();
        const nowSeconds = GlobalClock.instance.nowSeconds();
        if (!nextUnlockAtMs || nowSeconds === null) {
            return;
        }
        const delay = nextUnlockAtMs - nowSeconds * 1000;
        // 时钟样本略超前时，给服务器留出跨日时间，避免立即反复查同一状态。
        this.unlockTimer = setTimeout(() => {
            this.unlockTimer = null;
            this.refresh();
        }, delay > 0 ? delay : OVERDUE_UNLOCK_DELAY_MS);
    }

    private clearStatusRetry(): void {
        if (this.statusRetryTimer !== null) {
            clearTimeout(this.statusRetryTimer);
            this.statusRetryTimer = null;
        }
    }

    private clearUnlockTimer(): void {
        if (this.unlockTimer !== null) {
            clearTimeout(this.unlockTimer);
            this.unlockTimer = null;
        }
    }
}
