/** 基金领取、状态补读与服务端转换时间调度。现金下单沿用商城控制器。 */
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
import { FundModel } from "./FundModel";
import type { FundClaimArgs, FundClaimReceipt, FundProductId, FundState, MonthFundProductId } from "./data/FundData";
import { FundEvent } from "./utils/FundEvent";

type FundCommand =
    | { name: typeof Protocol.COMMERCE_FUND_STATUS; body: Record<string, never> }
    | { name: typeof Protocol.COMMERCE_FUND_CLAIM; body: FundClaimArgs };

export class FundController extends BaseController {
    public static readonly instance = new FundController();
    public readonly model = FundModel.instance;

    private readonly request = new SerialRequestGate<FundCommand>();
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private rewards: Pick<RewardBinding, "restore"> | null = null;
    private ready = false;
    private needsStatus = false;
    private timer?: ReturnType<typeof setTimeout>;

    public get busy(): boolean {
        return this.request.busy;
    }

    public get serverTimeMs(): number {
        return Math.max(this.model.state?.serverTimeMs ?? 0, (GlobalClock.instance.nowSeconds() ?? 0) * 1000);
    }

    public get statusDue(): boolean {
        const state = this.model.state;
        return !state || (state.nextTransitionAtMs > 0 && state.nextTransitionAtMs <= this.serverTimeMs);
    }

    /** 使用应用认证通道，奖励回执和实时推送汇入同一去重队列。 */
    public configure(operations: Pick<AccountOperations, "deliver">, rewards: Pick<RewardBinding, "restore">): void {
        this.operations = operations;
        this.rewards = rewards;
    }

    /** 首次鉴权或重连后优先重放上次未获结果的命令。 */
    public sync(): void {
        this.ready = true;
        this.refresh();
    }

    public refresh(): void {
        this.needsStatus = true;
        this.drain();
    }

    public refreshIfDue(): void {
        if (this.statusDue && this.request.pending?.name !== Protocol.COMMERCE_FUND_STATUS) {
            this.refresh();
        }
    }

    /** 走商城报价及沙盒交易链，跨页继续持有由商城创建的订单。 */
    public buy(productId: FundProductId): boolean {
        const commerce = CommerceController.instance;
        commerce.ensureQuote();
        return commerce.create(productId);
    }

    public isOrderPending(productId: FundProductId): boolean {
        return CommerceController.instance.isOrderPending(productId);
    }

    public claimGrowth(tierId: number): boolean {
        if (!this.model.state?.growth.tiers.some(tier => tier.tierId === tierId && tier.claimable)) {
            return false;
        }
        return this.claim({ productId: "growth_fund", tierId, requestId: RequestIdUtils.create() });
    }

    public claimMonth(productId: MonthFundProductId): boolean {
        const month = this.model.state?.month;
        if (!month || !month.products.some(product => product.productId === productId && product.claimableDays > 0)) {
            return false;
        }
        return this.claim({ productId, cycleId: month.cycleId, requestId: RequestIdUtils.create() });
    }

    /** 已提交的领取结果驱动展示，重放的冻结回执由新状态补读替换。 */
    public onNotify(protocol: ProtocolName, body: unknown): void {
        switch (protocol) {
            case Protocol.COMMERCE_FUND_CHANGED:
                this.refresh();
                return;
            case Protocol.COMMERCE_FUND_STATUS:
                this.request.complete();
                this.model.replace(body as FundState);
                break;
            case Protocol.COMMERCE_FUND_CLAIM: {
                const receipt = body as FundClaimReceipt;
                if (!this.request.complete()) {
                    this.model.replace(receipt.state);
                }
                this.rewards?.restore(receipt.rewards);
                break;
            }
            default:
                return;
        }
        this.scheduleTransition();
        this.drain();
        this.emit(FundEvent.Changed, undefined);
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.COMMERCE_FUND_STATUS, Protocol.COMMERCE_FUND_CLAIM, Protocol.COMMERCE_FUND_CHANGED,
        ]));
    }

    /** 换号释放原角色的幂等命令、计时与红点来源。 */
    protected onResetSession(): void {
        this.ready = false;
        this.needsStatus = false;
        clearTimeout(this.timer);
        this.timer = undefined;
        this.request.reset();
        this.model.reset();
        this.emit(FundEvent.Changed, undefined);
    }

    protected onDispose(): void {
        this.operations = null;
        this.rewards = null;
    }

    private claim(body: FundClaimArgs): boolean {
        if (!this.ready || this.statusDue || !this.request.enqueue({ name: Protocol.COMMERCE_FUND_CLAIM, body })) {
            this.refreshIfDue();
            return false;
        }
        this.drain();
        return true;
    }

    private drain(): void {
        const operations = this.operations;
        if (!operations || !this.ready || !this.isInitialized || this.request.inFlight) {
            return;
        }
        let command = this.request.pending;
        if (command) {
            this.request.begin();
        } else if (this.needsStatus) {
            this.needsStatus = false;
            command = { name: Protocol.COMMERCE_FUND_STATUS, body: {} };
            this.request.begin(command);
        } else {
            return;
        }
        const sent = command;
        this.emit(FundEvent.Changed, undefined);
        void operations.deliver(sent.name, sent.body, frame => {
            if (this.request.pending === sent) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => this.fail(sent, error));
    }

    /** 通道中断保留领取编号。明确拒绝后补读，并展示服务端业务拒绝码。 */
    private fail(command: FundCommand, error: unknown): void {
        if (this.request.pending !== command) {
            return;
        }
        const failure = error instanceof SocketFailure ? error : null;
        const claiming = command.name === Protocol.COMMERCE_FUND_CLAIM;
        this.request.fail(claiming, failure?.interrupted === true);
        if (failure?.interrupted || failure?.unauthorized) {
            this.ready = false;
        } else if (claiming) {
            const i18n = GlobalI18n.instance;
            GlobalUI.instance.toast(i18n.text("shop.failure." + failure?.code) ?? i18n.t("commerce.feedback.requestFailed"));
            this.refresh();
        } else {
            this.scheduleTransition(2_000);
        }
        this.emit(FundEvent.Changed, undefined);
    }

    /** 使用回包时间及公共服务器时钟，避免客户端自行划分自然日。 */
    private scheduleTransition(retryDelay?: number): void {
        clearTimeout(this.timer);
        this.timer = undefined;
        const transition = this.model.state?.nextTransitionAtMs;
        const remaining = transition ? transition - this.serverTimeMs : 0;
        const delay = retryDelay ?? (transition ? (remaining > 0 ? remaining : 1_000) : 0);
        if (delay) {
            this.timer = setTimeout(() => this.refresh(), delay);
        }
    }
}
