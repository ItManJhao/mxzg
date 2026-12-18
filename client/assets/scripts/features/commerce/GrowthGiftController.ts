/** 成长礼包鉴权后同步，页面共用一条交易通道。当前角色的未决原单和跨日刷新随会话清理。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { GlobalEvent } from "../../kernel/framework/GlobalEvent";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import { CommerceModel } from "./CommerceModel";
import { GrowthGiftModel } from "./GrowthGiftModel";
import { MonthCardModel } from "./MonthCardModel";
import type { GrowthGiftReceipt, GrowthGiftState } from "./data/GrowthGiftData";
import { CommerceEvent } from "./utils/CommerceEvent";
import { GrowthGiftEvent } from "./utils/GrowthGiftEvent";
import { PrivilegeShopDisplayUtils } from "./utils/PrivilegeShopDisplayUtils";

type GrowthGiftCommand =
    | { name: typeof Protocol.GROWTH_GIFT_BUY; body: { requestId: string; tierId: number } }
    | { name: typeof Protocol.GROWTH_GIFT_DAILY_CLAIM; body: { requestId: string } };

export class GrowthGiftController extends BaseController {
    public static readonly instance = new GrowthGiftController();

    private readonly gate = new SerialRequestGate<GrowthGiftCommand>();
    private operations?: Pick<AccountOperations, "deliver">;
    private connected = false;
    private needsStatus = false;
    private attempt = 0;
    private retryTimer?: ReturnType<typeof setTimeout>;
    private dayTimer?: ReturnType<typeof setTimeout>;

    public get busy(): boolean {
        return !this.connected || this.gate.busy || this.retryTimer !== undefined;
    }

    /** 场景启动时注入认证通道，奖励由全局发奖推送处理。 */
    public configure(operations: Pick<AccountOperations, "deliver">): void {
        this.operations = operations;
    }

    /** 登录或重新鉴权后，未确认的交易优先按原单重放。 */
    public sync(): void {
        this.connected = true;
        this.send();
    }

    /** 断线暂停计时与发送，保留未决交易的请求编号和参数。 */
    public pause(): void {
        this.stop();
        this.gate.fail(!!this.gate.pending, true);
        this.emit(GrowthGiftEvent.Updated, undefined);
    }

    /** 页面和资格变化共用查询，在途期间的变化合并为一次补读。 */
    public refresh(): void {
        if (this.busy) {
            this.needsStatus = this.connected;
            return;
        }
        this.send();
    }

    /** 只在本次确认提交时生成请求编号，断线重放不再走购买入口。 */
    public buy(tierId: number): boolean {
        const tier = GrowthGiftModel.instance.state?.tiers.find(item => item.tierId === tierId);
        if (this.busy || !tier?.visible || !tier.unlocked || tier.purchased) {
            return false;
        }
        this.gate.enqueue({ name: Protocol.GROWTH_GIFT_BUY, body: { tierId, requestId: RequestIdUtils.create() } });
        this.send();
        return true;
    }

    /** 领取当前最高档日奖，档位与日期由服务端在交易时决定。 */
    public dailyClaim(): boolean {
        if (this.busy || !GrowthGiftModel.instance.canClaimDaily) {
            return false;
        }
        this.gate.enqueue({ name: Protocol.GROWTH_GIFT_DAILY_CLAIM, body: { requestId: RequestIdUtils.create() } });
        this.send();
        return true;
    }

    /** 先提交成交时的冻结状态；重放后补读当前资格，避免沿用旧档位或昨日领取进度。 */
    public onNotify(protocol: ProtocolName, body: unknown): void {
        const model = GrowthGiftModel.instance;
        const initial = !model.state;
        if (protocol === Protocol.GROWTH_GIFT_STATUS) {
            model.replace(body as GrowthGiftState);
        } else {
            const receipt = body as GrowthGiftReceipt;
            if (receipt.requestId !== this.gate.pending?.body.requestId) {
                throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("commerce.feedback.requestFailed"));
            }
            model.replace(receipt.state);
        }
        const replayed = this.gate.complete();
        if (replayed || this.needsStatus || (initial && this.eligibilityChanged())) {
            this.send();
        } else {
            this.emit(GrowthGiftEvent.Updated, undefined);
        }
    }

    /** 只在累充或至尊卡资格实际变化时补读，忽略订单忙碌和普通月卡领取通知。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.GROWTH_GIFT_STATUS, Protocol.GROWTH_GIFT_BUY, Protocol.GROWTH_GIFT_DAILY_CLAIM,
        ]));
        const refreshIfChanged = () => {
            if (this.connected && this.eligibilityChanged()) {
                this.refresh();
            }
        };
        this.ownListener(GlobalEvent.instance.on(CommerceEvent.Updated, this, refreshIfChanged));
        this.ownListener(GlobalEvent.instance.on(CommerceEvent.MonthCardUpdated, this, refreshIfChanged));
    }

    /** 换号废弃旧命令、计时器与快照，迟到的成功和失败回调均失效。 */
    protected onResetSession(): void {
        this.stop();
        this.gate.reset();
        GrowthGiftModel.instance.reset();
        this.emit(GrowthGiftEvent.Updated, undefined);
    }

    /** 场景销毁时释放账号依赖。 */
    protected onDispose(): void {
        this.operations = undefined;
    }

    private stop(): void {
        this.connected = false;
        this.needsStatus = false;
        clearTimeout(this.dayTimer);
        clearTimeout(this.retryTimer);
        this.dayTimer = undefined;
        this.retryTimer = undefined;
    }

    /** 初次查询与充值、月卡查询并发，到齐后再对照已知进度。 */
    private eligibilityChanged(): boolean {
        const state = GrowthGiftModel.instance.state;
        const active = MonthCardModel.instance.snapshot?.cards.some(card => card.cardType === 2 && card.active);
        return !!state && (CommerceModel.instance.snapshot.totalRecharge > state.totalRecharge
            || (active !== undefined && active !== state.supremeCardActive));
    }

    /** 每次重新发送都隔离上一次回调，业务请求编号只由首次点击生成。 */
    private send(delayMs = 500): void {
        if (!this.isInitialized || !this.operations || !this.connected || this.retryTimer !== undefined || !this.gate.begin()) {
            return;
        }
        const command = this.gate.pending;
        const attempt = ++this.attempt;
        const current = () => this.gate.inFlight && this.attempt === attempt;
        this.needsStatus = false;
        // 从发单时起保留日界，跨零点返回的旧日回执不能取消当天补读。
        this.scheduleDay();
        void this.operations.deliver(command?.name ?? Protocol.GROWTH_GIFT_STATUS, command?.body ?? {}, frame => {
            if (current()) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (current()) {
                this.failed(error, delayMs);
            }
        });
        this.emit(GrowthGiftEvent.Updated, undefined);
    }

    /** 查询繁忙最多退避 30 秒，未决交易优先按原单续办；明确拒绝后补读权威状态。 */
    private failed(error: unknown, delayMs: number): void {
        const failure = error instanceof SocketFailure ? error : undefined;
        // 服务端遇到未知提交结果会先返回 INTERNAL_ERROR 再断线，重连仍须查询原单。
        if (failure?.interrupted || failure?.unauthorized || failure?.code === "INTERNAL_ERROR") {
            this.pause();
            return;
        }
        const writing = !!this.gate.pending;
        const retry = failure?.code === "BUSY";
        this.gate.fail(writing, retry);
        if (retry) {
            this.retryTimer = setTimeout(() => {
                this.retryTimer = undefined;
                this.send(Math.min(delayMs * 2, writing ? 4000 : 30000));
            }, delayMs);
        } else if (writing) {
            GlobalUI.instance.toast(failure?.message ?? GlobalI18n.instance.t("commerce.feedback.requestFailed"));
            this.refresh();
            return;
        } else {
            GlobalLog.shared.warnOnce("MODULE", "GrowthGiftController", failure?.code ?? "UNKNOWN", "查询成长礼包失败");
        }
        this.emit(GrowthGiftEvent.Updated, undefined);
    }

    /** 优先按月卡回包的区服日界补读，月卡尚未到达时沿用特权商城的区服零点。 */
    private scheduleDay(): void {
        clearTimeout(this.dayTimer);
        const now = GlobalClock.instance.nowSeconds();
        if (now === null) {
            return;
        }
        const reset = MonthCardModel.instance.snapshot?.nextResetAtEpochMillis ?? 0;
        const next = reset > now * 1000 ? reset : PrivilegeShopDisplayUtils.nextDaySeconds(now) * 1000;
        this.dayTimer = setTimeout(() => this.refresh(), next - now * 1000);
    }
}
