/** 018 七日目标会话。串行领取与订阅补读，资产和奖励反馈仍走应用统一通道。 */
import { mxzg } from "../../game/protocol/GameProtocol.generated";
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
import type { RewardBinding } from "../reward/RewardBinding";
import type { SevenDayTargetBoxData, SevenDayTargetClaimReceipt, SevenDayTargetState,
    SevenDayTargetTaskData } from "./data/SevenDayTargetData";
import { SevenDayTargetModel } from "./SevenDayTargetModel";
import { SevenDayTargetEvent } from "./utils/SevenDayTargetEvent";

type TargetKinds = { TASK: number; BOX: number };
const { TargetKind } = (mxzg as { game: { SevenDayTargetClaimRequest: { TargetKind: TargetKinds } } })
    .game.SevenDayTargetClaimRequest;

type Command =
    | { name: typeof Protocol.SEVEN_DAY_TARGET_STATUS; body: object; retry: boolean }
    | { name: typeof Protocol.SEVEN_DAY_TARGET_CLAIM; body: {
        requestId: string; roundId: number; targetKind: number; targetId: number;
        expectedDiamondCost: number; rulesVersion: string;
    } };

export class SevenDayTargetController extends BaseController {
    public static readonly instance = new SevenDayTargetController();
    public readonly model = SevenDayTargetModel.instance;
    private readonly gate = new SerialRequestGate<Command>();
    private operations?: Pick<AccountOperations, "deliver">;
    private rewards?: Pick<RewardBinding, "restoreActual">;
    private ready = false;
    private readRequested = false;
    private timer?: ReturnType<typeof setTimeout>;
    private retryTimer?: ReturnType<typeof setTimeout>;

    public get nowSeconds(): number {
        return GlobalClock.instance.nowSeconds() ?? 0;
    }

    public get busy(): boolean {
        return this.gate.busy;
    }

    /** 场景装配认证通道和全局奖励队列。 */
    public configure(operations: Pick<AccountOperations, "deliver">, rewards: Pick<RewardBinding, "restoreActual">): void {
        this.operations = operations;
        this.rewards = rewards;
    }

    /** 登录和重连先重发未确认的原单，再用查询订阅新连接。 */
    public sync(): void {
        this.ready = true;
        this.refresh();
    }

    /** 将升级、支付和跨日补读合并到当前操作之后。 */
    public refresh(): void {
        this.readRequested = true;
        this.drain();
    }

    /** 只能提交当前任务卡所展示的原价，避免异步换版后沿用旧点击。 */
    public claimTask(task: SevenDayTargetTaskData): boolean {
        const state = this.model.availableAt(this.nowSeconds);
        return !!state && state.tasks.includes(task) && task.state === "CLAIMABLE"
            && this.claim(state, TargetKind.TASK, task.taskId, task.diamondCost);
    }

    public claimBox(box: SevenDayTargetBoxData): boolean {
        const state = this.model.availableAt(this.nowSeconds);
        return !!state && state.boxes.includes(box) && box.state === "CLAIMABLE"
            && this.claim(state, TargetKind.BOX, box.boxId, 0);
    }

    /** 推送不释放原请求。重放只恢复奖励，进度等待新连接的权威查询。 */
    public onNotify(protocol: ProtocolName, body: unknown): void {
        if (!this.ready) {
            return;
        }
        if (protocol === Protocol.SEVEN_DAY_TARGET_CHANGED) {
            if (this.model.replace(body as SevenDayTargetState)) {
                this.schedule();
                this.emit(SevenDayTargetEvent.Changed, undefined);
            }
            return;
        }
        const replayed = this.gate.complete();
        if (protocol === Protocol.SEVEN_DAY_TARGET_CLAIM) {
            const receipt = body as SevenDayTargetClaimReceipt;
            if (!replayed) {
                this.model.replace(receipt.status);
            }
            this.rewards?.restoreActual(receipt.receiptId, receipt.assetRevision, receipt.actual);
        } else {
            this.model.replace(body as SevenDayTargetState);
        }
        this.schedule();
        this.drain();
        this.emit(SevenDayTargetEvent.Changed, undefined);
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.SEVEN_DAY_TARGET_STATUS, Protocol.SEVEN_DAY_TARGET_CLAIM, Protocol.SEVEN_DAY_TARGET_CHANGED,
        ]));
    }

    /** 身份变化时连同待确认命令和入口提醒一起撤销。 */
    protected onResetSession(): void {
        this.ready = false;
        this.readRequested = false;
        clearTimeout(this.timer);
        clearTimeout(this.retryTimer);
        this.gate.reset();
        this.model.reset();
        this.emit(SevenDayTargetEvent.Changed, undefined);
    }

    protected onDispose(): void {
        this.operations = undefined;
        this.rewards = undefined;
    }

    private claim(state: SevenDayTargetState, targetKind: number, targetId: number, expectedDiamondCost: number): boolean {
        if (!this.ready || this.busy) {
            return false;
        }
        this.gate.enqueue({
            name: Protocol.SEVEN_DAY_TARGET_CLAIM,
            body: { requestId: RequestIdUtils.create(), roundId: state.roundId, targetKind, targetId,
                expectedDiamondCost, rulesVersion: state.rulesVersion },
        });
        this.drain();
        this.emit(SevenDayTargetEvent.Changed, undefined);
        return true;
    }

    /** 请求对象随换号清空。旧会话的回调不能完成新角色的请求。 */
    private drain(retry = false): void {
        if (!this.ready || !this.operations || !this.isInitialized || this.gate.inFlight) {
            return;
        }
        if (this.gate.pending) {
            this.gate.begin();
        } else if (this.readRequested) {
            clearTimeout(this.retryTimer);
            this.readRequested = false;
            this.gate.begin({ name: Protocol.SEVEN_DAY_TARGET_STATUS, body: {}, retry });
        }
        const request = this.gate.pending;
        if (!request) {
            return;
        }
        void this.operations.deliver(request.name, request.body, frame => {
            if (this.gate.pending === request) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (this.gate.pending === request) {
                this.failed(request, error);
            }
        });
    }

    /** 明确拒绝后重新取价。登录时通道繁忙只补读一次，断线等待重新鉴权。 */
    private failed(request: Command, error: unknown): void {
        const failure = error instanceof SocketFailure ? error : undefined;
        const claiming = request.name === Protocol.SEVEN_DAY_TARGET_CLAIM;
        this.gate.fail(claiming, !!failure?.interrupted);
        if (failure?.interrupted || failure?.unauthorized) {
            this.ready = false;
            clearTimeout(this.timer);
            clearTimeout(this.retryTimer);
        } else if (claiming) {
            GlobalUI.instance.toast(failure?.message ?? GlobalI18n.instance.t("commerce.feedback.requestFailed"));
            this.refresh();
        } else if (this.readRequested) {
            this.drain();
        } else if (failure?.code === "BUSY" && !request.retry) {
            this.retryTimer = setTimeout(() => {
                this.readRequested = true;
                this.drain(true);
            }, 500);
        } else {
            GlobalLog.shared.classified("MODULE", "warn", "SevenDayTargetController", "查询七日目标失败：" + (failure?.code ?? "UNKNOWN"));
        }
        this.emit(SevenDayTargetEvent.Changed, undefined);
    }

    /** 从区服轮末零点反推下一个日界，休整期只等服务端给出的下轮起点。 */
    private schedule(): void {
        clearTimeout(this.timer);
        const state = this.model.snapshot;
        const now = this.nowSeconds;
        if (!state || !now) {
            return;
        }
        const next = state.active ? state.endsAtSeconds - (7 - state.currentDay) * 86_400 : state.nextStartsAtSeconds;
        if (next) {
            this.timer = setTimeout(() => {
                this.refresh();
                this.emit(SevenDayTargetEvent.Changed, undefined);
            }, Math.min(2_147_483_647, Math.max(1, next - now) * 1000));
        }
    }
}
