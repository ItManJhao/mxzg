/** 福利页签驱动秘境商城查询，角色会话持有未决购买。到账资产与奖励展示由全局推送负责。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import type { SecretShopBuyReceipt, SecretShopBuyRequest, SecretShopState } from "./data/SecretShopData";
import { SecretShopModel } from "./SecretShopModel";
import { SecretShopEvent } from "./utils/SecretShopEvent";

export class SecretShopController extends BaseController {
    public static readonly instance = new SecretShopController();

    private readonly gate = new SerialRequestGate<SecretShopBuyRequest>();
    private operations?: Pick<AccountOperations, "deliver">;
    private visible = false;
    private connected = false;
    private attempt = 0;
    private retryTimer?: ReturnType<typeof setTimeout>;

    public get busy(): boolean {
        return !this.connected || this.gate.busy || this.retryTimer !== undefined;
    }

    public get purchasing(): boolean {
        return this.gate.pending !== null;
    }

    /** 场景启动时注入当前账号的认证通道。 */
    public configure(operations: Pick<AccountOperations, "deliver">): void {
        this.operations = operations;
    }

    /** 进入福利页签后读取货架，未决购买优先收尾。 */
    public enter(): void {
        this.visible = true;
        this.send();
    }

    /** 切页只撤销查询及其重试，已提交的购买继续等待回执。 */
    public leave(): void {
        this.visible = false;
        if (!this.gate.pending) {
            this.cancelRetry();
            this.gate.reset();
        }
    }

    /** 登录或重新鉴权后恢复原购买，关页时不主动读货架。 */
    public sync(): void {
        this.connected = true;
        this.send();
    }

    /** 断线后撤销当前发送，守卫保留原请求编号、商品号与份数。 */
    public pause(): void {
        this.connected = false;
        this.cancelRetry();
        this.gate.fail(!!this.gate.pending, true);
        this.emit(SecretShopEvent.Changed, undefined);
    }

    /** 仅在确认窗首次提交时生成订单编号，重放不重新判断余额。 */
    public buy(productId: number, count: number): void {
        if (!this.visible || this.busy || !SecretShopModel.instance.state) {
            return;
        }
        this.gate.enqueue({ requestId: RequestIdUtils.create(), productId, count });
        this.send();
    }

    /** 提交查询或成交后的完整目录，确认窗按本次成交商品号收起。 */
    public onNotify(protocol: ProtocolName, body: unknown): void {
        const model = SecretShopModel.instance;
        if (protocol === Protocol.SECRET_SHOP_BUY) {
            const receipt = body as SecretShopBuyReceipt;
            if (receipt.requestId !== this.gate.pending?.requestId) {
                throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("commerce.feedback.requestFailed"));
            }
            const replayed = this.gate.complete();
            model.replace(receipt.state);
            this.emit(SecretShopEvent.BuyCompleted, receipt.productId);
            // 重放回执冻结了成交时的货架，仍在本页才补读当前报价。
            if (replayed && this.visible) {
                this.send();
                return;
            }
        } else if (protocol === Protocol.SECRET_SHOP_LIST) {
            this.gate.complete();
            model.replace(body as SecretShopState);
        }
        this.emit(SecretShopEvent.Changed, undefined);
    }

    /** 仅登记秘境商城的两个定向回包。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [Protocol.SECRET_SHOP_LIST, Protocol.SECRET_SHOP_BUY]));
    }

    /** 退出或切号时丢弃旧货架、未决订单与重试任务。 */
    protected onResetSession(): void {
        this.connected = false;
        this.visible = false;
        this.cancelRetry();
        this.gate.reset();
        SecretShopModel.instance.reset();
        this.emit(SecretShopEvent.Changed, undefined);
    }

    /** 场景销毁时释放账号依赖。 */
    protected onDispose(): void {
        this.operations = undefined;
    }

    /** 每次发送单独关联回调，切页后重开或断线后重放均不接收旧连接的迟到结果。 */
    private send(delayMs = 500): void {
        const command = this.gate.pending;
        if (!this.isInitialized || !this.operations || !this.connected || (!this.visible && !command)
            || this.retryTimer !== undefined || !this.gate.begin()) {
            return;
        }
        const attempt = ++this.attempt;
        const current = () => this.gate.inFlight && this.attempt === attempt;
        const name = command ? Protocol.SECRET_SHOP_BUY : Protocol.SECRET_SHOP_LIST;
        void this.operations.deliver(name, command ?? {}, frame => {
            if (current()) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (current()) {
                this.failed(error, delayMs);
            }
        });
        this.emit(SecretShopEvent.Changed, undefined);
    }

    /** 查询繁忙只补读一次。重放繁忙时原交易结果仍未知，按原单退避重试，最长间隔 4 秒。 */
    private failed(error: unknown, delayMs: number): void {
        const failure = error instanceof SocketFailure ? error : undefined;
        if (failure?.interrupted || failure?.unauthorized || failure?.code === "INTERNAL_ERROR") {
            this.pause();
            return;
        }
        const writing = !!this.gate.pending;
        const retry = failure?.code === "BUSY" && (writing ? this.gate.reloadAfterReplay : delayMs === 500);
        this.gate.fail(writing, retry);
        if (retry) {
            this.retryTimer = setTimeout(() => {
                this.retryTimer = undefined;
                this.send(Math.min(delayMs * 2, 4000));
            }, delayMs);
        } else if (this.visible) {
            GlobalUI.instance.toast(failure?.message ?? GlobalI18n.instance.t("commerce.feedback.requestFailed"));
        }
        this.emit(SecretShopEvent.Changed, undefined);
    }

    private cancelRetry(): void {
        clearTimeout(this.retryTimer);
        this.retryTimer = undefined;
    }
}
