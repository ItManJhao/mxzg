/**
 * 先知之树共用一个认证请求通道。断线后重放未确认的写命令，再补读最新状态。
 * 写回执等待统一资产快照到达后解锁操作，关窗不取消已支付的置换。
 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import type { OwnedHeroData } from "../hero/data/HeroSnapshotData";
import type { RewardBinding } from "../reward/RewardBinding";
import type { ProphetReceipt, ProphetState } from "./data/ProphetData";
import { ProphetModel } from "./ProphetModel";
import { ProphetEvent } from "./utils/ProphetEvent";

const PROTOCOLS = [
    Protocol.PROPHET_STATE, Protocol.PROPHET_DRAW, Protocol.PROPHET_SWAP_BEGIN, Protocol.PROPHET_SWAP_RESOLVE,
] as const;

type Operation =
    | { name: typeof Protocol.PROPHET_STATE; body: Record<string, never> }
    | { name: typeof Protocol.PROPHET_DRAW; body: { requestId: string; pool: number } }
    | { name: typeof Protocol.PROPHET_SWAP_BEGIN; body: {
        requestId: string; heroId: string; expectedTemplateId: number; expectedStar: number;
    } }
    | { name: typeof Protocol.PROPHET_SWAP_RESOLVE; body: {
        requestId: string; beginRequestId: string; decision: number;
    } };

export class ProphetController extends BaseController {
    public static readonly instance = new ProphetController();

    private readonly request = new SerialRequestGate<Operation>();
    private operations: Pick<AccountOperations, "deliver" | "refreshSnapshot"> | null = null;
    private readRevision: (() => number) | null = null;
    private awaitingAssets: ProphetReceipt | null = null;
    private recovery: ReturnType<typeof setTimeout> | null = null;
    private account: AccountModel | null = null;
    private rewards: Pick<RewardBinding, "restoreActual"> | null = null;
    private visible = false;

    /** 由应用会话注入认证通道、当前角色和共用奖励入口。 */
    public configure(operations: Pick<AccountOperations, "deliver" | "refreshSnapshot">, account: AccountModel,
        rewards: Pick<RewardBinding, "restoreActual">, readRevision: () => number): void {
        this.operations = operations;
        this.readRevision = readRevision;
        this.account = account;
        this.rewards = rewards;
    }

    public get busy(): boolean {
        return this.request.busy;
    }

    /** 每次进树补读四池与挂起结果；退回主城只撤销页面可见标记。 */
    public setVisible(visible: boolean): void {
        this.visible = visible;
        if (visible) {
            this.reloadVisible();
        }
    }

    /** 鉴权恢复时即使页面已关闭，也要确认上一次写操作。 */
    public reloadVisible(): void {
        if (this.request.pending) {
            this.send();
        } else if (this.visible) {
            this.start({ name: Protocol.PROPHET_STATE, body: {} });
        }
    }

    /** 抽取只提交阵营，由服务端决定本次阶段和实际授予。 */
    public draw(pool: number): boolean {
        return this.start({ name: Protocol.PROPHET_DRAW, body: { requestId: RequestIdUtils.create(), pool } });
    }

    /** 发起时锁定用户选中的实例及展示时的模板和星级。 */
    public swapBegin(hero: Pick<OwnedHeroData, "id" | "templateId" | "star">): boolean {
        return !ProphetModel.instance.snapshot?.pending && this.start({
            name: Protocol.PROPHET_SWAP_BEGIN,
            body: { requestId: RequestIdUtils.create(), heroId: hero.id,
                expectedTemplateId: hero.templateId, expectedStar: hero.star },
        });
    }

    /** 二次确认必须仍指向打开确认窗时的那笔发起请求。 */
    public swapResolve(beginRequestId: string, decision: "ACCEPT" | "DISCARD"): boolean {
        return ProphetModel.instance.snapshot?.pending?.beginRequestId === beginRequestId && this.start({
            name: Protocol.PROPHET_SWAP_RESOLVE,
            body: { requestId: RequestIdUtils.create(), beginRequestId, decision: decision === "ACCEPT" ? 1 : 2 },
        });
    }

    /** 只接纳当前操作。冻结回执不会回滚较新状态或再次展示已接收的奖励。 */
    public onNotify(protocol: ProtocolName, data: unknown): void {
        const operation = this.request.pending;
        if (!operation || operation.name !== protocol || !this.request.inFlight || this.awaitingAssets) {
            return;
        }
        const receipt = protocol === Protocol.PROPHET_STATE ? null : data as ProphetReceipt;
        if (receipt && receipt.requestId !== operation.body.requestId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("prophet.invalidReceipt"));
        }
        // 资产推送迟到时只补查一次快照，保留原请求门，避免重复提交已结算的命令。
        if (receipt && receipt.assetRevision > this.readRevision!()) {
            this.awaitingAssets = receipt;
            this.recovery = setTimeout(() => {
                this.recovery = null;
                void this.operations?.refreshSnapshot().catch(error => {
                    if (this.awaitingAssets === receipt && this.visible
                        && !(error instanceof SocketFailure && (error.interrupted || error.unauthorized))) {
                        GlobalUI.instance.toast(GlobalI18n.instance.t("prophet.requestFailed"));
                    }
                });
            }, 1200);
            return;
        }
        this.settle(receipt ? receipt.state : data as ProphetState, receipt);
    }

    /** 同事务的余额和名册均已提交，才解除串行请求并恢复选人。 */
    public observeAssets(revision: number): void {
        const receipt = this.awaitingAssets;
        if (receipt && revision >= receipt.assetRevision) {
            this.clearAssetWait();
            this.settle(receipt.state, receipt);
        }
    }

    private clearAssetWait(): void {
        if (this.recovery !== null) {
            clearTimeout(this.recovery);
            this.recovery = null;
        }
        this.awaitingAssets = null;
    }

    /** 完成原请求，只有新接收的召唤回执可以进入通用展示队列。 */
    private settle(state: ProphetState, receipt: ProphetReceipt | null): void {
        const protocol = this.request.pending!.name;
        const replay = this.request.complete();
        const accepted = ProphetModel.instance.replace(state, this.account?.snapshot.role?.id);
        if (accepted && receipt && protocol === Protocol.PROPHET_DRAW) {
            this.rewards?.restoreActual(receipt.requestId, receipt.assetRevision, receipt.actual);
        }
        if (replay) {
            this.start({ name: Protocol.PROPHET_STATE, body: {} });
        } else {
            this.emit(ProphetEvent.Updated, undefined);
        }
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, PROTOCOLS));
    }

    protected onResetSession(): void {
        this.clearAssetWait();
        this.request.reset();
        this.visible = false;
        ProphetModel.instance.reset();
    }

    protected onDispose(): void {
        this.readRevision = null;
        this.operations = null;
        this.account = null;
        this.rewards = null;
    }

    /** 状态未载入时不可写。重放后的补读不依赖窗口的存活状态。 */
    private start(operation: Operation): boolean {
        if (!this.isInitialized || !this.account?.snapshot.role
            || (operation.name !== Protocol.PROPHET_STATE && (!this.visible || !ProphetModel.instance.snapshot))
            || !this.request.enqueue(operation)) {
            return false;
        }
        this.send();
        return true;
    }

    private send(): void {
        const operation = this.request.pending;
        if (!operation || !this.operations || !this.request.begin()) {
            return;
        }
        this.emit(ProphetEvent.Updated, undefined);
        void this.operations.deliver(operation.name, operation.body, frame => {
            if (this.request.pending === operation) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => this.failed(operation, error));
    }

    /** 结果不明时保留原 UUID，明确拒绝后重新读取可能已变化的置换状态。 */
    private failed(operation: Operation, error: unknown): void {
        if (this.request.pending !== operation) {
            return;
        }
        const failure = error instanceof SocketFailure ? error : null;
        const writing = operation.name !== Protocol.PROPHET_STATE;
        this.request.fail(writing, failure?.interrupted || failure?.code === "INVALID_MESSAGE");
        this.emit(ProphetEvent.Updated, undefined);
        if (!this.visible || failure?.unauthorized) {
            return;
        }
        GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("prophet.requestFailed"));
        if (writing && !this.busy) {
            this.reloadVisible();
        }
    }
}
