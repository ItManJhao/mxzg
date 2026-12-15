/** 登录福利的认证查询、原单重放与区服跨日刷新。领奖回执和实时通知由同一奖励队列去重。 */
import { mxzg } from "../../game/protocol/GameProtocol.generated";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import type { RewardBinding } from "../reward/RewardBinding";
import { RetentionModel } from "./RetentionModel";
import { RetentionField, type RetentionClaimReceipt, type RetentionKind, type RetentionSlot,
    type RetentionStatusState } from "./data/RetentionData";
import { RetentionEvent } from "./utils/RetentionEvent";

type ClaimEnums = { Kind: Record<RetentionKind, number>; Slot: Record<RetentionSlot, number> };
const { Kind, Slot } = (mxzg as { game: { RetentionClaimRequest: ClaimEnums } }).game.RetentionClaimRequest;

type Command =
    | { name: typeof Protocol.RETENTION_STATUS; body: object; busyRetry: boolean }
    | { name: typeof Protocol.RETENTION_CLAIM; body: {
        requestId: string; kind: number; periodKey: string; tierIndex: number; slot: number;
    } };

export class RetentionController extends BaseController {
    public static readonly instance = new RetentionController();

    private readonly gate = new SerialRequestGate<Command>();
    private operations?: Pick<AccountOperations, "deliver">;
    private rewards?: Pick<RewardBinding, "restoreActual">;
    private ready = false;
    private readRequested = false;
    private timer?: ReturnType<typeof setTimeout>;
    private retryTimer?: ReturnType<typeof setTimeout>;

    public get busy(): boolean {
        return this.gate.busy;
    }

    /** 由应用会话注入认证交付与已提交奖励的展示入口。 */
    public configure(operations: Pick<AccountOperations, "deliver">, rewards: Pick<RewardBinding, "restoreActual">): void {
        this.operations = operations;
        this.rewards = rewards;
    }

    /** 登录或重连后先确认未完成的领取，再补读最新福利。 */
    public sync(): void {
        this.ready = true;
        this.refresh();
    }

    /** 升级、付款和跨日共用一次待补读标记。 */
    public refresh(): void {
        this.readRequested = true;
        this.drain();
    }

    /** 固定发起时的活动、周期、档位和签次，断线重发沿用原请求号。 */
    public claim(kind: RetentionKind, tierIndex: number, slot: RetentionSlot = "PRIMARY"): boolean {
        const module = RetentionModel.instance.state?.[RetentionField[kind]];
        const tier = module?.tiers.find(row => row.tierIndex === tierIndex);
        if (!this.ready || this.busy || !module?.visible
            || (slot === "PRIMARY" ? tier?.state : tier?.bonusState) !== "CLAIMABLE") {
            return false;
        }
        this.gate.enqueue({
            name: Protocol.RETENTION_CLAIM,
            body: { requestId: RequestIdUtils.create(), kind: Kind[kind], periodKey: module.periodKey, tierIndex, slot: Slot[slot] },
        });
        this.drain();
        return true;
    }

    /** 推送不释放在途请求。重放的旧回执仍可恢复奖励，但不能回退当前进度。 */
    public onNotify(protocol: ProtocolName, data: unknown): void {
        if (!this.ready) {
            return;
        }
        if (protocol === Protocol.RETENTION_CHANGED) {
            if (RetentionModel.instance.replace(data as RetentionStatusState)) {
                this.scheduleReset();
                this.emit(RetentionEvent.Changed, undefined);
            }
            return;
        }
        this.gate.complete();
        if (protocol === Protocol.RETENTION_CLAIM) {
            const receipt = data as RetentionClaimReceipt;
            RetentionModel.instance.replace(receipt.status);
            this.rewards?.restoreActual(receipt.receiptId, receipt.assetRevision, receipt.actual);
        } else {
            RetentionModel.instance.replace(data as RetentionStatusState);
        }
        this.scheduleReset();
        this.drain();
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.RETENTION_STATUS, Protocol.RETENTION_CLAIM, Protocol.RETENTION_CHANGED,
        ]));
    }

    /** 退出时通知主城与福利壳同步撤销上一角色入口和红点。 */
    protected onResetSession(): void {
        this.ready = false;
        this.readRequested = false;
        clearTimeout(this.timer);
        clearTimeout(this.retryTimer);
        this.gate.reset();
        RetentionModel.instance.reset();
        this.emit(RetentionEvent.Changed, undefined);
    }

    protected onDispose(): void {
        this.operations = undefined;
        this.rewards = undefined;
    }

    private drain(busyRetry = false): void {
        if (!this.ready || !this.operations || !this.isInitialized || this.gate.inFlight) {
            return;
        }
        if (this.gate.pending) {
            this.gate.begin();
        } else if (this.readRequested) {
            this.readRequested = false;
            clearTimeout(this.retryTimer);
            this.gate.begin({ name: Protocol.RETENTION_STATUS, body: {}, busyRetry });
        }
        const request = this.gate.pending;
        if (request) {
            this.deliver(this.operations, request);
        }
        this.emit(RetentionEvent.Changed, undefined);
    }

    /** 只向当前命令交付，明确拒绝后释放原单并补读状态。 */
    private deliver(operations: Pick<AccountOperations, "deliver">, request: Command): void {
        void operations.deliver(request.name, request.body, frame => {
            if (this.gate.pending === request) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (this.gate.pending !== request) {
                return;
            }
            const claiming = request.name === Protocol.RETENTION_CLAIM;
            const failure = error instanceof SocketFailure ? error : undefined;
            this.gate.fail(claiming, !!failure?.interrupted);
            if (failure?.interrupted || failure?.unauthorized) {
                this.ready = false;
                clearTimeout(this.timer);
            } else if (claiming) {
                GlobalUI.instance.toast(failure?.message ?? GlobalI18n.instance.t("commerce.feedback.requestFailed"));
                this.refresh();
                return;
            } else if (this.readRequested) {
                this.drain();
                return;
            } else if (failure?.code === "BUSY" && !request.busyRetry) {
                this.retryTimer = setTimeout(() => {
                    this.readRequested = true;
                    this.drain(true);
                }, 500);
            } else {
                GlobalLog.shared.classified("MODULE", "warn", "RetentionController", "查询留存状态失败：" + (failure?.code ?? "UNKNOWN"));
            }
            this.emit(RetentionEvent.Changed, undefined);
        });
    }

    /** 按服务器的下一次重置秒数查询，不在客户端计算登录日与签到月。 */
    private scheduleReset(): void {
        clearTimeout(this.timer);
        const now = GlobalClock.instance.nowSeconds();
        const state = RetentionModel.instance.state;
        if (now !== null && state) {
            this.timer = setTimeout(() => this.refresh(), Math.max(1, state.nextResetAtSeconds - now) * 1000);
        }
    }
}
