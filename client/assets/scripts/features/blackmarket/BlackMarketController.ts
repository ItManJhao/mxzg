/**
 * 黑市协议入口。管理当前页签和待确认的购买，按原请求号恢复断线操作。
 * 货架由本模块的 Model 持有，资产与通用发奖由应用统一同步。
 */
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import { BagModel } from "../bag/BagModel";
import { BlackMarketModel } from "./BlackMarketModel";
import {
    BLACK_MARKET_STALL,
    BLACK_MARKET_TIME_TOWER,
    type BlackMarketOffer,
    type BlackMarketPurchaseData,
    type BlackMarketReceipt,
    type BlackMarketState,
} from "./data/BlackMarketData";
import { BlackMarketEvent } from "./utils/BlackMarketEvent";

/** 唯一在途请求。购买中断时按原订单重放，之后重新读取当前货架。 */
type BlackMarketOperation =
    | { readonly name: typeof Protocol.BLACK_MARKET_LIST; readonly body: { shopType: number } }
    | { readonly name: typeof Protocol.BLACK_MARKET_BUY; readonly body: BlackMarketPurchaseData };

export class BlackMarketController extends BaseController {
    /** 主城黑市页面共用的操作入口。 */
    public static readonly instance = new BlackMarketController();

    /** 应用注入的认证发包通道；应用销毁时释放。 */
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    /** 统一金币与钻石的读取口，不保存另一份余额。 */
    private account: AccountModel | null = null;
    /** 玩家当前选中的策划商店类型；关窗后为空。 */
    private visibleShopType: number | null = null;
    /** 串行查询与购买，连接中断时只保留未确认订单。 */
    private readonly request = new SerialRequestGate<BlackMarketOperation>();
    /** 通天塔货架读请求繁忙时，按服务端秒钟退避，切换货架即撤销。 */
    private retryAt = 0;
    private retryDelay = 2;

    /** 注入统一发包和钱包查询。背包货币读取现有 BagModel。 */
    public configure(operations: Pick<AccountOperations, "deliver">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    /** 返回页面当前选择，供货架加载期间保留正确页签高亮。 */
    public get selectedShopType(): number | null {
        return this.visibleShopType;
    }

    /** 查询、购买及结果未知期间禁止下新订单。 */
    public get busy(): boolean {
        return this.request.busy || this.retryAt > 0;
    }

    /** 进入指定页签并读取服务器货架；关闭只停止可见货架更新。 */
    public setVisible(visible: boolean, shopType = BLACK_MARKET_STALL): void {
        if (visible) {
            this.showShop(shopType);
        } else {
            this.clearRetry();
            this.visibleShopType = null;
        }
    }

    /** 切换服务端已返回的页签；在途请求结束后按最后一次选择查询。 */
    public selectShop(shopType: number): void {
        const state = BlackMarketModel.instance.snapshot;
        if (this.visibleShopType === null || shopType === this.visibleShopType
                || !state?.tabs.some(tab => tab.shopType === shopType)) {
            return;
        }
        this.showShop(shopType);
    }

    /** 重入同一货架时作废上次的只读查询，避免跨日沿用旧开放态。购买仍须等原单确认。 */
    private showShop(shopType: number): void {
        this.clearRetry();
        this.visibleShopType = shopType;
        const pending = this.request.pending;
        if (pending?.name === Protocol.BLACK_MARKET_LIST && pending.body.shopType === shopType) {
            this.request.reset();
        }
        if (this.request.inFlight) {
            this.emit(BlackMarketEvent.Updated, undefined);
        }
        this.reloadVisible();
    }

    /** 由可见页面的秒钟唤醒，避免同一份周报价在繁忙后永久停留。仅补读，不重放购买。 */
    public retryBusyShelf(now: number): void {
        if (this.retryAt && now >= this.retryAt && !this.request.busy) {
            this.reloadVisible();
        }
    }

    private clearRetry(): void {
        this.retryAt = 0;
        this.retryDelay = 2;
    }

    /** 进页、到期或恢复连接时读取真实货架；有未知结算时先恢复原请求。 */
    public reloadVisible(): void {
        if (!this.operations || this.request.inFlight) {
            return;
        }
        if (this.request.pending) {
            this.send();
        } else if (this.visibleShopType !== null) {
            this.retryAt = 0;
            this.start({ name: Protocol.BLACK_MARKET_LIST, body: { shopType: this.visibleShopType } });
        }
    }

    /** 读取统一角色钱包及背包的实际货币，货架不可修改余额。 */
    public balance(itemId: number): number {
        const role = this.account?.snapshot.role;
        if (itemId === 900001) {
            return role?.gold ?? 0;
        }
        if (itemId === 900002) {
            return role?.diamonds ?? 0;
        }
        return BagModel.instance.quantity(itemId);
    }

    /** 计算数量窗当前可选次数；购买时由服务端复核钱包和剩余限购。 */
    public maximum(offer: BlackMarketOffer): number {
        if (!offer.purchasable || offer.costQuantity <= 0) {
            return 0;
        }
        const affordable = Math.floor(this.balance(offer.costItemId) / offer.costQuantity);
        const remaining = offer.purchaseLimit ? offer.purchaseLimit - offer.purchased : 0x7fffffff;
        return Math.max(0, Math.min(affordable, remaining));
    }

    /** 按数量窗确认的页签和货架下单，拒绝关窗、切页、已售罄或旧报价的点击。 */
    public buy(shopType: number, shelfVersion: number, productId: number, count: number): void {
        if (!this.operations || this.busy || this.visibleShopType !== shopType) {
            return;
        }
        const state = BlackMarketModel.instance.snapshot;
        if (state?.shopType !== shopType || state.shelfVersion !== shelfVersion) {
            this.reloadVisible();
            return;
        }
        const offer = state.offers.find(row => row.productId === productId);
        if (!offer || !Number.isInteger(count) || count <= 0 || count > this.maximum(offer)) {
            return;
        }
        this.start({ name: Protocol.BLACK_MARKET_BUY,
            body: { requestId: RequestIdUtils.create(), shopType, shelfVersion, productId, count } });
    }

    /** 分发已经认证并匹配原请求的回包，回执只更新黑市货架。 */
    public onNotify(protocol: ProtocolName, data: unknown): void {
        switch (protocol) {
            case Protocol.BLACK_MARKET_LIST:
                this.acceptState(data as BlackMarketState);
                break;
            case Protocol.BLACK_MARKET_BUY:
                this.acceptState((data as BlackMarketReceipt).state);
                break;
        }
    }

    /** 初始化只登记协议，由实际页面查询货架。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [Protocol.BLACK_MARKET_LIST, Protocol.BLACK_MARKET_BUY]));
    }

    /** 角色切换由应用协调，清空选择、未完成操作和货架。 */
    protected onResetSession(): void {
        this.clearRetry();
        this.visibleShopType = null;
        this.request.reset();
        BlackMarketModel.instance.reset();
    }

    /** 释放装配时注入的认证及角色引用。 */
    protected onDispose(): void {
        this.operations = null;
        this.account = null;
    }

    /** 登记原操作，确保同一时刻只有一笔货架请求。 */
    private start(operation: BlackMarketOperation): void {
        if (this.request.enqueue(operation)) {
            this.send();
        }
    }

    /** 发出首笔请求或重放原订单，按本次操作核对页签与请求号。 */
    private send(): void {
        const operation = this.request.pending;
        const operations = this.operations;
        if (!operation || !operations || !this.request.begin()) {
            return;
        }
        this.emit(BlackMarketEvent.Updated, undefined);
        void operations.deliver(operation.name, operation.body, frame => {
            if (this.request.pending !== operation) {
                return;
            }
            if (operation.name === Protocol.BLACK_MARKET_LIST) {
                if ((frame.body as BlackMarketState).shopType !== operation.body.shopType) {
                    throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("blackmarket.failed"));
                }
            } else {
                const receipt = frame.body as BlackMarketReceipt;
                const command = operation.body;
                if (receipt.requestId !== command.requestId || receipt.state.shopType !== command.shopType
                        || receipt.state.shelfVersion !== command.shelfVersion) {
                    throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("blackmarket.failed"));
                }
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => this.onFailed(operation, error));
    }

    /** 按最后一次点击的页签提交；重放的历史货架只用于结算，随后补查当前页。 */
    private acceptState(state: BlackMarketState): void {
        this.clearRetry();
        const confirmCurrent = this.request.complete();
        const target = this.visibleShopType;
        if (!confirmCurrent && (target === null || target === state.shopType)) {
            BlackMarketModel.instance.replace(state);
        }
        this.emit(BlackMarketEvent.Updated, undefined);
        if (target !== null && (confirmCurrent || target !== state.shopType)) {
            this.reloadVisible();
        }
    }

    /** 确定拒绝时清理订单并补查变化的货架，断线时保留订单等待重新鉴权。 */
    private onFailed(operation: BlackMarketOperation, error: unknown): void {
        if (this.request.pending !== operation) {
            return;
        }
        const interrupted = error instanceof SocketFailure && (error.interrupted
            || (operation.name === Protocol.BLACK_MARKET_BUY && error.code === "INVALID_MESSAGE"));
        this.request.fail(operation.name === Protocol.BLACK_MARKET_BUY, interrupted);
        if (operation.name === Protocol.BLACK_MARKET_LIST && operation.body.shopType === BLACK_MARKET_TIME_TOWER
                && this.visibleShopType === operation.body.shopType && error instanceof SocketFailure && error.code === "BUSY") {
            this.retryAt = (GlobalClock.instance.nowSeconds() ?? 0) + this.retryDelay;
            this.retryDelay = Math.min(this.retryDelay * 2, 8);
            this.emit(BlackMarketEvent.Updated, undefined);
            return;
        }
        this.emit(BlackMarketEvent.Updated, undefined);
        if (this.visibleShopType === null) {
            return;
        }
        GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("blackmarket.failed"));
        if (!interrupted && (operation.name === Protocol.BLACK_MARKET_BUY || this.visibleShopType !== operation.body.shopType)) {
            this.reloadVisible();
        }
    }
}
