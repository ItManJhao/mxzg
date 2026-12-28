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
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import type { RewardBinding } from "../reward/RewardBinding";
import { CommerceModel } from "./CommerceModel";
import {
    HERO_PRAYER_PRODUCT,
    type CommerceCatalogData,
    type CommerceConfirmedData,
    type CommerceCreatedData,
    type CommerceReceipt,
    type CommerceSandboxOutcome,
    type CommerceSyncData,
    type HeroPrayerOrderArgs,
} from "./data/CommerceData";
import { FUND_PRODUCT_NAMES } from "./data/FundData";
import { CommerceEvent } from "./utils/CommerceEvent";
import { FashionOrderUtils } from "./utils/FashionOrderUtils";
import { HeroPrayerOrderUtils } from "./utils/HeroPrayerOrderUtils";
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
    private account?: Pick<AccountModel, "snapshot">;
    private sandboxToken: string | null = null;
    private fashionSandboxRequested = false;
    private prayerSandboxRequested = false;
    private openingRevision: number | null = null;
    private syncRequested = false;
    private catalogRequested = false;
    private quoteReady = false;

    /** 注入统一认证交付，角色切换后旧响应无法到达本模块。 */
    public configure(operations: Pick<AccountOperations, "deliver">, rewards?: Pick<RewardBinding, "restore">,
        account?: Pick<AccountModel, "snapshot">): void {
        this.operations = operations;
        this.rewards = rewards;
        this.account = account;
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
                || FashionOrderUtils.supports(sandboxOrder.productId)
                || sandboxOrder.productId === HERO_PRAYER_PRODUCT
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
        if (FashionOrderUtils.supports(productId)) {
            return this.buyFashion(productId);
        }
        if (productId === HERO_PRAYER_PRODUCT) {
            return this.buyHeroPrayer(false);
        }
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

    /** 续付只走同一角色、同一商品保存的业务号，不把沙盒凭证落盘。 */
    public hasFashionOrder(productId: string): boolean {
        const role = this.account?.snapshot.role;
        return !!role && !!FashionOrderUtils.read(role, productId);
    }

    /** 首次下单使用当前目录，重登后原参重取凭证，允许玩家确认或取消。 */
    private buyFashion(productId: string): boolean {
        const role = this.account?.snapshot.role;
        const { catalog, sandboxOrder } = CommerceModel.instance.snapshot;
        if (!role || !catalog || !this.canUseQuote) {
            this.ensureQuote();
            return false;
        }
        if (!catalog.sandboxEnabled) {
            this.toast("channelUnavailable");
            return false;
        }
        if (sandboxOrder?.productId === productId) {
            this.emit(CommerceEvent.SandboxReady, undefined);
            return true;
        }
        if (sandboxOrder) {
            this.toast("requestFailed");
            return false;
        }
        const saved = FashionOrderUtils.read(role, productId);
        const body = saved ?? { productId, catalogVersion: catalog.catalogVersion, requestId: RequestIdUtils.create() };
        if (!saved && !FashionOrderUtils.save(role, body)) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("fashion.action.orderSave"));
            return false;
        }
        this.fashionSandboxRequested = true;
        return this.start({ name: Protocol.COMMERCE_ORDER_CREATE, body });
    }

    /** 父窗关闭时释放确认入口，迟到订单保留续付能力。 */
    public dismissFashion(): void {
        this.fashionSandboxRequested = false;
        const order = CommerceModel.instance.snapshot.sandboxOrder;
        if (order && FashionOrderUtils.supports(order.productId)) {
            this.dismissSandbox();
        }
    }

    /** 未付订单用原参重取凭证；已付款只同步发货，缺少原参时不另建订单。 */
    public buyHeroPrayer(orderPending: boolean): boolean {
        const role = this.account?.snapshot.role;
        const state = CommerceModel.instance.snapshot;
        if (!role || !state.catalog || !this.canUseQuote) {
            this.ensureQuote();
            return false;
        }
        if (state.paidPrayerOrderId) {
            this.syncRequested = true;
            this.drain();
            return false;
        }
        if (state.sandboxOrder?.productId === HERO_PRAYER_PRODUCT) {
            this.emit(CommerceEvent.SandboxReady, undefined);
            return true;
        }
        if (state.sandboxOrder || !state.catalog.sandboxEnabled) {
            this.toast(state.sandboxOrder ? "requestFailed" : "channelUnavailable");
            return false;
        }
        const saved = HeroPrayerOrderUtils.read(role);
        if (orderPending && !saved) {
            this.syncPrayerOrder();
            return false;
        }
        const body: HeroPrayerOrderArgs = saved ?? {
            productId: HERO_PRAYER_PRODUCT, catalogVersion: state.catalog.catalogVersion, requestId: RequestIdUtils.create(),
        };
        this.prayerSandboxRequested = true;
        HeroPrayerOrderUtils.write(role, body);
        return this.start({ name: Protocol.COMMERCE_ORDER_CREATE, body });
    }

    /** 祈愿父窗关闭后不挂载迟到的子窗，也不占用其他商品的确认入口。 */
    public dismissHeroPrayer(): void {
        this.prayerSandboxRequested = false;
        if (CommerceModel.instance.snapshot.sandboxOrder?.productId === HERO_PRAYER_PRODUCT) {
            this.dismissSandbox();
        }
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
        this.prayerSandboxRequested = false;
        this.fashionSandboxRequested = false;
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
        this.account = undefined;
    }

    /** 原参重查可能已经终结，只有待付单才能再次显示沙盒。 */
    private showSandbox(created: CommerceCreatedData): void {
        if (FashionOrderUtils.supports(created.order.productId)) {
            if (created.order.status !== "PENDING") {
                this.finishSandbox(created);
                return;
            }
            this.emit(CommerceEvent.FashionChanged, undefined);
            if (!this.fashionSandboxRequested) {
                return;
            }
        }
        if (created.order.productId === HERO_PRAYER_PRODUCT) {
            if (created.order.status !== "PENDING") {
                this.finishSandbox(created);
                return;
            }
            this.emit(CommerceEvent.HeroPrayerChanged, undefined);
            if (!this.prayerSandboxRequested) {
                return;
            }
        }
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

    /** 已验付订单只能补发，取消或失败则释放预占并刷新对应的玩法。 */
    private finishSandbox(confirmed: CommerceConfirmedData): void {
        this.closeSandboxOrder();
        if (confirmed.receipt) {
            this.acceptReceipt(confirmed.receipt, true);
            return;
        }
        const order = confirmed.order;
        if (FashionOrderUtils.supports(order.productId) && order.status !== "PENDING") {
            this.finishFashionOrder(order.productId);
            this.syncRequested ||= order.status === "FULFILLED";
        }
        if (order.productId === HERO_PRAYER_PRODUCT && order.status !== "PENDING") {
            if (order.status === "PAID") {
                CommerceModel.instance.markPrayerPaid(order.orderId);
            }
            this.finishPrayerOrder();
        }
        if (order.status === "FAILED" || order.status === "CANCELLED") {
            this.toast(order.status === "FAILED" ? "failed" : "cancelled");
            if (PrivilegeShopDisplayUtils.cashGiftId(order.productId)) {
                this.emit(PrivilegeShopEvent.CashChanged, undefined);
            }
        } else if (order.status === "PAID" || (order.productId === HERO_PRAYER_PRODUCT && order.status === "FULFILLED")) {
            this.syncRequested = true;
        }
    }

    /** 永久皮肤已预付或释放占位，刷新禁购态，不影响另一款商品。 */
    private finishFashionOrder(productId: string): void {
        const role = this.account?.snapshot.role;
        if (role) {
            FashionOrderUtils.remove(role, productId);
        }
        this.emit(CommerceEvent.FashionChanged, undefined);
    }

    /** 支付凭证只存在于当前会话；原参保留到订单明确结束或已验付。 */
    private finishPrayerOrder(): void {
        const role = this.account?.snapshot.role;
        if (role) {
            HeroPrayerOrderUtils.write(role);
        }
        this.emit(CommerceEvent.HeroPrayerChanged, undefined);
    }

    /** 服务端已有预占但本机没有对应原参，只补查账单与权益。 */
    private syncPrayerOrder(): void {
        this.toast("heroPrayerPending");
        this.syncRequested = true;
        this.finishPrayerOrder();
        this.drain();
    }

    /** 用同步结果收起已终结的确认窗，并区分本次到账与历史记录。 */
    private acceptSync(sync: CommerceSyncData): void {
        const model = CommerceModel.instance;
        model.replaceOrderSummary(sync);
        const sandboxOrder = model.snapshot.sandboxOrder;
        if (sandboxOrder && sync.orders.some(order => order.orderId === sandboxOrder.orderId && order.status !== "PENDING")) {
            this.closeSandboxOrder();
            if (FashionOrderUtils.supports(sandboxOrder.productId) && !sync.receipts.some(receipt => receipt.orderId === sandboxOrder.orderId)) {
                this.finishFashionOrder(sandboxOrder.productId);
            }
            if (sandboxOrder.productId === HERO_PRAYER_PRODUCT && !sync.receipts.some(receipt => receipt.orderId === sandboxOrder.orderId)) {
                this.finishPrayerOrder();
            }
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
        if (FashionOrderUtils.supports(receipt.productId)) {
            if (CommerceModel.instance.snapshot.sandboxOrder?.orderId === receipt.orderId) {
                this.closeSandboxOrder();
            }
            if (notify || this.hasFashionOrder(receipt.productId)) {
                this.finishFashionOrder(receipt.productId);
            }
            // 皮肤券与赠钻统一由上方 POPUP 展示。
            return;
        }
        if (notify) {
            this.catalogRequested = true;
            if (receipt.productId === HERO_PRAYER_PRODUCT) {
                if (CommerceModel.instance.snapshot.sandboxOrder?.orderId === receipt.orderId) {
                    this.closeSandboxOrder();
                }
                this.finishPrayerOrder();
                this.toast("heroPrayerActivated");
                return;
            }
            if (receipt.category === "PRIVILEGE_GIFT") {
                this.emit(PrivilegeShopEvent.CashChanged, undefined);
                if (receipt.notice?.mode !== "POPUP") {
                    GlobalUI.instance.toast(GlobalI18n.instance.t("commerce.privilege.cashFulfilled"));
                }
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
        if (command.name === Protocol.COMMERCE_ORDER_CREATE && FashionOrderUtils.supports(command.body.productId)
            && failure && failure.code !== "BUSY") {
            this.finishFashionOrder(command.body.productId);
        }
        if (command.name === Protocol.COMMERCE_ORDER_CREATE && command.body.productId === HERO_PRAYER_PRODUCT) {
            if (failure?.code === "HERO_PRAYER_ORDER_PENDING") {
                this.syncPrayerOrder();
                return;
            }
            // BUSY 发生在服务端取得角色锁之前，原订单仍可按同一组参数续付。
            if (failure?.code !== "BUSY") {
                this.finishPrayerOrder();
            }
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
