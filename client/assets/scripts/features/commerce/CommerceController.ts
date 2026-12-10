/** 处理充值认证请求、断线重放和实发回执；会话装配负责同步时机，视图只展示 Model。 */
import { GamePreferences } from "../../game/config/GamePreferences";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import type { RewardBinding } from "../reward/RewardBinding";
import { CommerceModel } from "./CommerceModel";
import type {
    CommerceCatalogData,
    CommerceConfirmedData,
    CommerceCreatedData,
    CommerceReceipt,
    CommerceSandboxOutcome,
    CommerceSyncData,
} from "./data/CommerceData";
import { FUND_PRODUCT_NAMES } from "./data/FundData";
import { CommerceEvent } from "./utils/CommerceEvent";
import { PrivilegeShopDisplayUtils } from "./utils/PrivilegeShopDisplayUtils";
import { PrivilegeShopEvent } from "./utils/PrivilegeShopEvent";

import { HERO_PASS_PREMIUM_PRODUCT } from "./data/HeroPassData";
import { TRIGGER_GIFT_PRODUCT_PREFIX } from "./data/TriggerGiftData";

type CommerceCommand =
    | { name: typeof Protocol.COMMERCE_CATALOG; body: object }
    | { name: typeof Protocol.COMMERCE_ORDER_SYNC; body: { limit: number } }
    | { name: typeof Protocol.COMMERCE_ORDER_CREATE; body: { productId: string; catalogVersion: string; requestId: string; offerId?: string } }
    | { name: typeof Protocol.COMMERCE_SANDBOX_CONFIRM; body: { orderId: string; sandboxToken: string; outcome: CommerceSandboxOutcome } };

export class CommerceController extends BaseController {
    public static readonly instance = new CommerceController();

    private readonly request = new SerialRequestGate<CommerceCommand>();
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private rewards?: Pick<RewardBinding, "restore">;
    private sandboxToken: string | null = null;
    private openingRevision: number | null = null;
    private syncRequested = false;
    private catalogRequested = false;
    private quoteReady = false;

    /** 注入统一认证交付，角色切换后旧响应无法到达本模块。 */
    public configure(operations: Pick<AccountOperations, "deliver">, rewards?: Pick<RewardBinding, "restore">): void {
        this.operations = operations;
        this.rewards = rewards;
    }

    public get canUseQuote(): boolean {
        return this.quoteReady && !this.request.busy;
    }

    /** 已冻结的现金特权沿用原凭证；普通充值仍等待目录刷新。 */
    public get canConfirmSandbox(): boolean {
        const { sandboxOrder } = CommerceModel.instance.snapshot;
        return this.isInitialized && !!this.operations && !this.request.busy && !!this.sandboxToken && !!sandboxOrder
            && (this.quoteReady || !!FUND_PRODUCT_NAMES[sandboxOrder.productId]
                || sandboxOrder.productId.startsWith("limited_pack_") || sandboxOrder.productId.startsWith(TRIGGER_GIFT_PRODUCT_PREFIX)
                || sandboxOrder.productId === HERO_PASS_PREMIUM_PRODUCT
                || !!PrivilegeShopDisplayUtils.cashGiftId(sandboxOrder.productId));
    }

    /** 指定商品处于下单、沙盒确认或付款后的同一笔结算中。 */
    public isOrderPending(productId: string): boolean {
        const command = this.request.pending;
        return CommerceModel.instance.snapshot.sandboxOrder?.productId === productId
            || (command?.name === Protocol.COMMERCE_ORDER_CREATE && command.body.productId === productId);
    }

    /** 库存预留可能先耗尽最后一个礼包，现金确认期间仍保留壳。 */
    public get hasTriggerGiftOrder(): boolean {
        const command = this.request.pending;
        return CommerceModel.instance.snapshot.sandboxOrder?.productId.startsWith(TRIGGER_GIFT_PRODUCT_PREFIX) === true
            || (command?.name === Protocol.COMMERCE_ORDER_CREATE && command.body.offerId !== undefined);
    }

    /** 商城打开读取当前报价，有遗留待发货订单时同时触发一次续办。 */
    public refreshCatalog(): void {
        this.quoteReady = false;
        this.catalogRequested = true;
        this.syncRequested ||= CommerceModel.instance.snapshot.hasPaidOrder;
        this.drain();
    }

    /** 再次展示现金商品时补拉失效报价，共用已发出或排队的目录请求。 */
    public ensureQuote(): void {
        if (!this.quoteReady && !this.catalogRequested && this.request.pending?.name !== Protocol.COMMERCE_CATALOG) {
            this.refreshCatalog();
        }
    }

    /** 应用在登录或重连资产就绪后调用；以首次快照区分历史与本次会话新到账。 */
    public sync(assetRevision: number): void {
        this.openingRevision ??= assetRevision;
        this.syncRequested = true;
        if (CommerceModel.instance.snapshot.catalog) {
            this.quoteReady = false;
            this.catalogRequested = true;
        }
        this.drain();
    }

    /** 生成单个下单幂等键；无线上支付能力时不创建无效订单。 */
    public create(productId: string, offerId?: string, expectedCatalogVersion?: string): boolean {
        const { catalog, sandboxOrder } = CommerceModel.instance.snapshot;
        if (!catalog || sandboxOrder || !this.canUseQuote) {
            return false;
        }
        if (expectedCatalogVersion !== undefined && catalog.catalogVersion !== expectedCatalogVersion) {
            this.refreshCatalog();
            this.toast("requestFailed");
            return false;
        }
        if (!catalog.sandboxEnabled) {
            this.toast("channelUnavailable");
            return false;
        }
        return this.start({
            name: Protocol.COMMERCE_ORDER_CREATE,
            body: { productId, catalogVersion: catalog.catalogVersion, requestId: RequestIdUtils.create(), offerId },
        });
    }

    /** 原订单与原凭证被队列保留到明确结果，重连只重放同一个意图。 */
    public confirm(outcome: CommerceSandboxOutcome): boolean {
        if (!this.canConfirmSandbox) {
            return false;
        }
        const { sandboxOrder } = CommerceModel.instance.snapshot;
        return this.start({
            name: Protocol.COMMERCE_SANDBOX_CONFIRM,
            body: { orderId: sandboxOrder!.orderId, sandboxToken: this.sandboxToken!, outcome },
        });
    }

    /** 只关闭当前提示。已经发送的命令由队列完成。 */
    public dismissSandbox(): void {
        this.closeSandboxOrder();
        this.emit(CommerceEvent.Updated, undefined);
    }

    /** 接收同一角色的认证回包和提交后推送，后者不会释放正在等待的请求。 */
    public onNotify(protocol: ProtocolName, data: unknown): void {
        if (protocol !== Protocol.COMMERCE_ORDER_FULFILLED) {
            this.request.complete();
        }
        switch (protocol) {
            case Protocol.COMMERCE_CATALOG: {
                const catalog = data as CommerceCatalogData;
                CommerceModel.instance.replaceCatalog(catalog);
                this.quoteReady = true;
                if (this.sandboxToken) {
                    if (catalog.sandboxEnabled) {
                        this.emit(CommerceEvent.SandboxReady, undefined);
                    } else {
                        this.closeSandboxOrder();
                    }
                }
                break;
            }
            case Protocol.COMMERCE_ORDER_CREATE:
                this.showSandbox(data as CommerceCreatedData);
                break;
            case Protocol.COMMERCE_SANDBOX_CONFIRM:
                this.finishSandbox(data as CommerceConfirmedData);
                break;
            case Protocol.COMMERCE_ORDER_SYNC:
                this.acceptSync(data as CommerceSyncData);
                break;
            case Protocol.COMMERCE_ORDER_FULFILLED:
                this.acceptReceipt(data as CommerceReceipt, true);
                break;
        }
        this.emit(CommerceEvent.Updated, undefined);
        this.drain();
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.COMMERCE_CATALOG,
            Protocol.COMMERCE_ORDER_CREATE,
            Protocol.COMMERCE_SANDBOX_CONFIRM,
            Protocol.COMMERCE_ORDER_SYNC,
            Protocol.COMMERCE_ORDER_FULFILLED,
        ]));
    }

    /** 结算状态、凭证、重放与历史去重均只在本角色会话内有效。 */
    protected onResetSession(): void {
        this.request.reset();
        this.sandboxToken = null;
        this.openingRevision = null;
        this.syncRequested = false;
        this.catalogRequested = false;
        this.quoteReady = false;
        CommerceModel.instance.reset();
        this.emit(CommerceEvent.Updated, undefined);
    }

    protected onDispose(): void {
        this.operations = null;
        this.rewards = undefined;
    }

    private showSandbox(created: CommerceCreatedData): void {
        if (CommerceModel.instance.snapshot.catalog?.sandboxEnabled && created.sandboxToken) {
            this.sandboxToken = created.sandboxToken;
            CommerceModel.instance.showSandboxOrder(created.order);
            this.emit(CommerceEvent.SandboxReady, undefined);
        } else {
            this.toast("channelUnavailable");
        }
    }

    private closeSandboxOrder(): void {
        this.sandboxToken = null;
        CommerceModel.instance.showSandboxOrder(null);
    }

    private finishSandbox(confirmed: CommerceConfirmedData): void {
        this.closeSandboxOrder();
        if (confirmed.receipt) {
            this.acceptReceipt(confirmed.receipt, true);
        } else if (confirmed.order.status === "FAILED" || confirmed.order.status === "CANCELLED") {
            this.toast(confirmed.order.status === "FAILED" ? "failed" : "cancelled");
            if (PrivilegeShopDisplayUtils.cashGiftId(confirmed.order.productId)) {
                this.emit(PrivilegeShopEvent.CashChanged, undefined);
            }
        } else if (confirmed.order.status === "PAID") {
            this.syncRequested = true;
        }
    }

    private acceptSync(sync: CommerceSyncData): void {
        const model = CommerceModel.instance;
        model.replaceOrderSummary(sync);
        const sandboxOrder = model.snapshot.sandboxOrder;
        if (sandboxOrder && sync.orders.some(order => order.orderId === sandboxOrder.orderId && order.status !== "PENDING")) {
            this.closeSandboxOrder();
        }
        for (const receipt of sync.receipts) {
            this.acceptReceipt(receipt, receipt.assetRevision > (this.openingRevision ?? -1));
        }
        if (CommerceModel.instance.snapshot.hasPaidOrder) {
            this.toast("paidPending");
        }
    }

    /** 只对首次见到的本会话到账提示，已入账的历史也可以刷新目录角标。 */
    private acceptReceipt(receipt: CommerceReceipt, notify: boolean): void {
        if (!CommerceModel.instance.acceptReceipt(receipt)) {
            return;
        }
        if (receipt.notice?.mode === "POPUP" && !GamePreferences.commerceRewards.has(receipt.roleId, receipt.receiptId)) {
            this.rewards?.restore(receipt.notice, id => GamePreferences.commerceRewards.remember(receipt.roleId, id));
        }
        if (notify) {
            this.catalogRequested = true;
            if (receipt.category === "PRIVILEGE_GIFT") {
                this.emit(PrivilegeShopEvent.CashChanged, undefined);
                GlobalUI.instance.toast(GlobalI18n.instance.t("commerce.privilege.cashFulfilled"));
                return;
            }
            if (receipt.productId === "growth_fund") {
                this.toast("growthFundActivated");
                return;
            }
            if (receipt.category && receipt.category !== "RECHARGE_DIAMOND") {
                return;
            }
            const { actualBaseDiamonds, actualBonusDiamonds } = receipt;
            if (actualBonusDiamonds > 0) {
                this.toast("paidWithBonus", actualBaseDiamonds, actualBonusDiamonds);
            } else {
                this.toast("paid", actualBaseDiamonds);
            }
        }
    }

    private start(command: CommerceCommand): boolean {
        if (!this.isInitialized || !this.operations || !this.request.enqueue(command)) {
            return false;
        }
        this.drain();
        return true;
    }

    /** 写请求优先重放，之后补查订单和目录；普通查询不重复占用通道。 */
    private drain(): void {
        const operations = this.operations;
        if (!this.isInitialized || !operations || this.request.inFlight) {
            return;
        }
        let command = this.request.pending;
        if (command) {
            this.request.begin();
        } else if (this.syncRequested) {
            this.syncRequested = false;
            command = { name: Protocol.COMMERCE_ORDER_SYNC, body: { limit: 20 } };
            this.request.begin(command);
        } else if (this.catalogRequested) {
            this.catalogRequested = false;
            this.quoteReady = false;
            command = { name: Protocol.COMMERCE_CATALOG, body: {} };
            this.request.begin(command);
        } else {
            return;
        }
        const sent = command;
        this.emit(CommerceEvent.Updated, undefined);
        void operations.deliver(sent.name, sent.body, frame => {
            if (this.request.pending === sent) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => this.onFailure(sent, error));
    }

    private onFailure(command: CommerceCommand, error: unknown): void {
        if (this.request.pending !== command) {
            return;
        }
        const failure = error instanceof SocketFailure ? error : null;
        const writing = command.name === Protocol.COMMERCE_ORDER_CREATE || command.name === Protocol.COMMERCE_SANDBOX_CONFIRM;
        this.request.fail(writing, failure?.interrupted === true);
        this.emit(CommerceEvent.Updated, undefined);
        if (failure?.interrupted) {
            this.catalogRequested ||= command.name === Protocol.COMMERCE_CATALOG;
            return;
        }
        if (failure?.unauthorized) {
            return;
        }
        if (command.name !== Protocol.COMMERCE_ORDER_SYNC) {
            GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("commerce.feedback.requestFailed"));
        }
        if (command.name === Protocol.COMMERCE_SANDBOX_CONFIRM && command.body.outcome === "SUCCESS") {
            // 渠道支付可能已落盘，先读取订单权威结果，再让窗口决定是否还可确认。
            this.syncRequested = true;
        }
        this.catalogRequested ||= failure?.code === "COMMERCE_CATALOG_STALE";
        this.drain();
    }

    private toast(key: string, ...values: number[]): void {
        GlobalUI.instance.toast(GlobalI18n.instance.t("commerce.feedback." + key, ...values));
    }
}
