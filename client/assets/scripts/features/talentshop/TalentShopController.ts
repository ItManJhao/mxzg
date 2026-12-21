/** R28 技能店协议入口。串行读取货架、刷新和购买，断线重放原幂等命令，资产交由统一快照更新。 */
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
import { BagModel } from "../bag/BagModel";
import type { TalentShopReceipt, TalentShopState } from "./data/TalentShopData";
import { TalentShopModel } from "./TalentShopModel";
import { TalentShopEvent } from "./utils/TalentShopEvent";

type Operation =
    | { name: typeof Protocol.TALENT_SHOP_STATUS; body: {} }
    | { name: typeof Protocol.TALENT_SHOP_BUY | typeof Protocol.TALENT_SHOP_REFRESH;
        body: { requestId: string; expectedShelfVersion: number; slotIndex?: number } };

export class TalentShopController extends BaseController {
    public static readonly instance = new TalentShopController();
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private account: AccountModel | null = null;
    private readonly request = new SerialRequestGate<Operation>();
    private visible = false;
    private attempt = 0;
    private retryTimer?: ReturnType<typeof setTimeout>;

    /** 应用装配提供认证通道与钱包，背包货币沿用统一库存。 */
    public configure(operations: Pick<AccountOperations, "deliver">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    public get busy(): boolean {
        return this.request.busy;
    }

    /** 钻石读取角色钱包，魔力读取背包，回执不在本地扣款。 */
    public balance(itemId: number): number {
        return itemId === 900002 ? this.account?.snapshot.role?.diamonds ?? 0 : BagModel.instance.quantity(itemId);
    }

    /** 开窗查当前货架，关窗仅取消可丢弃的读请求，保留在途订单。 */
    public setVisible(visible: boolean): void {
        this.visible = visible;
        if (visible) {
            this.reloadVisible();
        } else if (this.request.pending?.name === Protocol.TALENT_SHOP_STATUS) {
            this.request.reset();
        }
    }

    /** 进页、恢复时间到期或重连时优先处理未确认写入，关窗后不再补读。 */
    public reloadVisible(): void {
        if (this.request.pending) {
            this.send();
        } else if (this.visible) {
            this.send({ name: Protocol.TALENT_SHOP_STATUS, body: {} });
        }
    }

    /** 确认窗保留原报价与原始格号，换货后禁止将旧选择转投同位置的新商品。 */
    public buy(expectedShelfVersion: number, slotIndex: number): void {
        const state = this.currentShelf(expectedShelfVersion);
        const offer = state?.items.find(item => item.slotIndex === slotIndex);
        if (offer && !offer.purchased) {
            this.send({ name: Protocol.TALENT_SHOP_BUY, body: { requestId: RequestIdUtils.create(), expectedShelfVersion, slotIndex } });
        }
    }

    /** 刷新只提交货架版本，服务端决定是否扣费。 */
    public refresh(expectedShelfVersion: number): void {
        const state = this.currentShelf(expectedShelfVersion);
        if (state && (state.freeRefreshCount > 0 || state.paidRefreshUsed < state.paidRefreshLimit)) {
            this.send({ name: Protocol.TALENT_SHOP_REFRESH, body: { requestId: RequestIdUtils.create(), expectedShelfVersion } });
        }
    }

    /** 重放回执可能对应历史货架，确认命令后补查最新状态。 */
    public onNotify(name: ProtocolName, data: unknown): void {
        const replayed = this.request.complete();
        if (!replayed) {
            TalentShopModel.instance.replace(name === Protocol.TALENT_SHOP_STATUS
                ? data as TalentShopState : (data as TalentShopReceipt).state);
        }
        if (replayed && this.visible) {
            this.reloadVisible();
        } else {
            this.emit(TalentShopEvent.Updated, undefined);
        }
    }

    /** 登录时只注册协议，首次打开商店时才初始化货架。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.TALENT_SHOP_STATUS, Protocol.TALENT_SHOP_BUY, Protocol.TALENT_SHOP_REFRESH,
        ]));
    }

    /** 换号时撤销未完成命令并清除货架。 */
    protected onResetSession(): void {
        this.visible = false;
        if (this.retryTimer !== undefined) {
            clearTimeout(this.retryTimer);
            this.retryTimer = undefined;
        }
        this.request.reset();
        TalentShopModel.instance.reset();
    }

    /** 释放应用注入的认证通道与角色引用。 */
    protected onDispose(): void {
        this.operations = null;
        this.account = null;
    }

    /** 旧的购买确认或刷新意图只触发一次版本提示和补查。 */
    private currentShelf(version: number): TalentShopState | null {
        if (!this.visible || this.busy) {
            return null;
        }
        const state = TalentShopModel.instance.snapshot;
        if (state?.shelfVersion !== version) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("talentShop.changed"));
            this.reloadVisible();
            return null;
        }
        return state;
    }

    /** 重放沿用原命令与请求号，用发送序号隔离同一订单前次尝试的迟到结果。 */
    private send(command?: Operation, delayMs = 250): void {
        if (!this.operations || this.retryTimer !== undefined || !this.request.begin(command)) {
            return;
        }
        const operation = this.request.pending!;
        const attempt = ++this.attempt;
        const current = () => this.request.inFlight && attempt === this.attempt && this.request.pending === operation;
        this.emit(TalentShopEvent.Updated, undefined);
        void this.operations.deliver(operation.name, operation.body, frame => {
            if (!current()) {
                return;
            }
            if (operation.name !== Protocol.TALENT_SHOP_STATUS
                    && (frame.body as TalentShopReceipt).requestId !== operation.body.requestId) {
                throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("talentShop.failed"));
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => {
            if (current()) {
                this.onFailed(operation, error, delayMs);
            }
        });
    }

    /** 只保留结果未知的写命令。货架或限购状态变化时提示一次并重读。 */
    private onFailed(operation: Operation, error: unknown, delayMs: number): void {
        const code = error instanceof SocketFailure ? error.code : "";
        // 重放遇到通道繁忙时，原单可能已经提交。退避至多四秒，不用新订单替换。
        if (code === "BUSY" && this.request.reloadAfterReplay) {
            this.request.fail(true, true);
            this.retryTimer = setTimeout(() => {
                this.retryTimer = undefined;
                this.send(undefined, Math.min(4000, delayMs * 2));
            }, delayMs);
            return;
        }
        this.request.fail(operation.name !== Protocol.TALENT_SHOP_STATUS,
            error instanceof SocketFailure && (error.interrupted || error.unauthorized || code === "INVALID_MESSAGE"));
        if (!this.visible) {
            return;
        }
        const changed = code === "TALENT_SHOP_SHELF_CHANGED" || code === "TALENT_SHOP_SOLD_OUT";
        const i18n = GlobalI18n.instance;
        GlobalUI.instance.toast(changed ? i18n.t("talentShop.changed")
            : code === "TALENT_SHOP_REFRESH_LIMIT" ? i18n.t("talentShop.refreshLimit")
            : error instanceof Error ? error.message : i18n.t("talentShop.failed"));
        if (operation.name !== Protocol.TALENT_SHOP_STATUS && (changed || code === "TALENT_SHOP_REFRESH_LIMIT")) {
            this.reloadVisible();
        } else {
            this.emit(TalentShopEvent.Updated, undefined);
        }
    }
}
