/** 日首充、礼包份额与免费领取由服务器裁决；现金下单沿用通用商城。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import type { RewardBinding } from "../reward/RewardBinding";
import { CommerceController } from "./CommerceController";
import { CommercePacksModel } from "./CommercePacksModel";
import type { DailyPurchaseClaimArgs, DailyPurchaseState, PackClaimArgs, PackClaimReceipt,
    PacksState } from "./data/CommercePacksData";
import { CommercePacksEvent } from "./utils/CommercePacksEvent";

type ReadProtocol = typeof Protocol.COMMERCE_DAILY_PURCHASE_STATUS | typeof Protocol.COMMERCE_PACKS_STATUS;
type Command =
    | { name: ReadProtocol; body: object }
    | { name: typeof Protocol.COMMERCE_DAILY_PURCHASE_CLAIM; body: DailyPurchaseClaimArgs }
    | { name: typeof Protocol.COMMERCE_PACKS_CLAIM_FREE; body: PackClaimArgs };

export class CommercePacksController extends BaseController {
    public static readonly instance = new CommercePacksController();
    public readonly model = CommercePacksModel.instance;

    private readonly gate = new SerialRequestGate<Command>();
    private readonly reads = new Set<ReadProtocol>();
    private operations?: Pick<AccountOperations, "deliver">;
    private rewards?: Pick<RewardBinding, "restore">;
    private ready = false;
    private refreshTimer?: ReturnType<typeof setTimeout>;

    public get busy(): boolean {
        return this.gate.busy;
    }

    public get nowMs(): number {
        return (GlobalClock.instance.nowSeconds() ?? 0) * 1000;
    }

    /** 认证交付与奖励反馈由应用层提供，切换账号时共享同一条清理链。 */
    public configure(operations: Pick<AccountOperations, "deliver">, rewards: Pick<RewardBinding, "restore">): void {
        this.operations = operations;
        this.rewards = rewards;
    }

    /** 鉴权或重连时，先重放原领取，再读取两个当前状态。 */
    public sync(): void {
        this.ready = true;
        this.refresh();
    }

    public refresh(): void {
        this.requestRead(Protocol.COMMERCE_DAILY_PURCHASE_STATUS);
        this.requestRead(Protocol.COMMERCE_PACKS_STATUS);
        this.drain();
    }

    public refreshIfDue(): void {
        if (!this.model.daily || !this.model.packs || this.model.nextTransitionMs <= this.nowMs) {
            this.refresh();
        }
    }

    /** 由当前权威期的可领档生成唯一请求。 */
    public claimDaily(tierId: number): boolean {
        const daily = this.model.daily;
        if (!daily || daily.periodEndsAtMs <= this.nowMs || !daily.tiers.some(tier => tier.tierId === tierId && tier.claimable)) {
            this.refreshIfDue();
            return false;
        }
        return this.claim({ name: Protocol.COMMERCE_DAILY_PURCHASE_CLAIM,
            body: { tierId, periodKey: daily.periodKey, requestId: RequestIdUtils.create() } });
    }

    /** 免费盒只使用本期键，结果由现有发奖反馈展示。 */
    public claimFree(): boolean {
        const daily = this.model.period("DAILY");
        if (!daily?.freeGift?.available || daily.periodEndsAtMs <= this.nowMs) {
            this.refreshIfDue();
            return false;
        }
        return this.claim({ name: Protocol.COMMERCE_PACKS_CLAIM_FREE,
            body: { periodKey: daily.periodKey, requestId: RequestIdUtils.create() } });
    }

    public buy(productId: string): boolean {
        const commerce = CommerceController.instance;
        commerce.ensureQuote();
        return commerce.create(productId);
    }

    public isOrderPending(productId: string): boolean {
        return CommerceController.instance.isOrderPending(productId);
    }

    /** 事务推送触发补读，避免同一期迟到推送把新领取状态覆盖；历史回执只恢复实际奖励。 */
    public onNotify(protocol: ProtocolName, body: unknown): void {
        switch (protocol) {
            case Protocol.COMMERCE_DAILY_PURCHASE_CHANGED:
                this.reads.add(Protocol.COMMERCE_DAILY_PURCHASE_STATUS);
                this.drain();
                return;
            case Protocol.COMMERCE_PACKS_CHANGED:
                this.reads.add(Protocol.COMMERCE_PACKS_STATUS);
                this.drain();
                return;
            case Protocol.COMMERCE_DAILY_PURCHASE_STATUS:
                this.gate.complete();
                this.model.replaceDaily(body as DailyPurchaseState);
                break;
            case Protocol.COMMERCE_PACKS_STATUS:
                this.gate.complete();
                this.model.replacePacks(body as PacksState);
                break;
            case Protocol.COMMERCE_DAILY_PURCHASE_CLAIM: {
                const receipt = body as PackClaimReceipt<DailyPurchaseState>;
                if (this.gate.complete()) {
                    this.requestRead(Protocol.COMMERCE_DAILY_PURCHASE_STATUS);
                } else {
                    this.model.replaceDaily(receipt.status);
                }
                this.rewards?.restore(receipt.notice);
                break;
            }
            case Protocol.COMMERCE_PACKS_CLAIM_FREE: {
                const receipt = body as PackClaimReceipt<PacksState>;
                if (this.gate.complete()) {
                    this.requestRead(Protocol.COMMERCE_PACKS_STATUS);
                } else {
                    this.model.replacePacks(receipt.status);
                }
                this.rewards?.restore(receipt.notice);
                break;
            }
            default:
                return;
        }
        this.scheduleRefresh();
        this.drain();
        this.emit(CommercePacksEvent.Changed, undefined);
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.COMMERCE_DAILY_PURCHASE_STATUS, Protocol.COMMERCE_DAILY_PURCHASE_CLAIM,
            Protocol.COMMERCE_DAILY_PURCHASE_CHANGED, Protocol.COMMERCE_PACKS_STATUS,
            Protocol.COMMERCE_PACKS_CLAIM_FREE, Protocol.COMMERCE_PACKS_CHANGED,
        ]));
    }

    /** 换号清除原状态、领取编号和本次跨期计时。 */
    protected onResetSession(): void {
        this.ready = false;
        this.reads.clear();
        this.gate.reset();
        clearTimeout(this.refreshTimer);
        this.model.reset();
        this.emit(CommercePacksEvent.Changed, undefined);
    }

    protected onDispose(): void {
        this.operations = undefined;
        this.rewards = undefined;
    }

    private claim(command: Command): boolean {
        if (!this.ready || !this.gate.enqueue(command)) {
            return false;
        }
        this.drain();
        this.emit(CommercePacksEvent.Changed, undefined);
        return true;
    }

    private requestRead(protocol: ReadProtocol): void {
        if (this.gate.pending?.name !== protocol) {
            this.reads.add(protocol);
        }
    }

    private drain(): void {
        const operations = this.operations;
        if (!operations || !this.ready || !this.isInitialized || this.gate.inFlight) {
            return;
        }
        let command = this.gate.pending;
        if (command) {
            this.gate.begin();
        } else {
            const name = this.reads.values().next().value;
            if (!name) {
                return;
            }
            this.reads.delete(name);
            command = { name, body: {} };
            this.gate.begin(command);
        }
        const sent = command;
        void operations.deliver(sent.name, sent.body, frame => {
            if (this.gate.pending === sent) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => this.fail(sent, error));
    }

    /** 断线保存原领取，业务拒绝后的屏幕状态由补读恢复。 */
    private fail(command: Command, error: unknown): void {
        if (this.gate.pending !== command) {
            return;
        }
        const failure = error instanceof SocketFailure ? error : null;
        const writing = command.name === Protocol.COMMERCE_DAILY_PURCHASE_CLAIM || command.name === Protocol.COMMERCE_PACKS_CLAIM_FREE;
        this.gate.fail(writing, failure?.interrupted === true);
        if (failure?.unauthorized || failure?.interrupted) {
            this.ready = false;
        } else if (writing) {
            GlobalUI.instance.toast(failure?.message ?? GlobalI18n.instance.t("commerce.feedback.requestFailed"));
            this.refresh();
        } else {
            this.scheduleRefresh(2_000);
            this.drain();
        }
        this.emit(CommercePacksEvent.Changed, undefined);
    }

    /** 按权威截止时间补读；到了边界仍以服务器返回的新周期为准。 */
    private scheduleRefresh(retryDelay?: number): void {
        clearTimeout(this.refreshTimer);
        const end = this.model.nextTransitionMs;
        if (retryDelay === undefined && (!this.model.daily || !this.model.packs)) {
            retryDelay = 2_000;
        }
        if (retryDelay !== undefined || end !== Infinity) {
            this.refreshTimer = setTimeout(() => this.refresh(), retryDelay ?? Math.max(1_000, end - this.nowMs));
        }
    }
}
