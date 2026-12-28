/** 串行读取特权状态、扣钻与领取日奖，当前角色会话持有离线重放和到期计时。 */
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
import type { RewardBinding } from "../reward/RewardBinding";
import { CommerceController } from "./CommerceController";
import { CommerceModel } from "./CommerceModel";
import { PrivilegeShopModel } from "./PrivilegeShopModel";
import {
    DRAGON_PRIVILEGE_GIFT_ID,
    GOD_EQUIPMENT_PRIVILEGE_GIFT_ID,
    type PrivilegeDiamondQuoteData,
    type PrivilegeShopReceipt,
    type PrivilegeShopState,
} from "./data/PrivilegeShopData";
import { PrivilegeShopDisplayUtils } from "./utils/PrivilegeShopDisplayUtils";
import { PrivilegeShopEvent } from "./utils/PrivilegeShopEvent";

type PrivilegeCommand =
    | { name: typeof Protocol.COMMERCE_PRIVILEGE_STATUS; body: object; retry: boolean }
    | { name: typeof Protocol.COMMERCE_PRIVILEGE_BUY; body: { giftId: number; catalogVersion: string; requestId: string } }
    | { name: typeof Protocol.COMMERCE_PRIVILEGE_CLAIM; body: { giftId: number; requestId: string } };

const BUSY_RETRY_MS = 500;
const OVERDUE_DAY_RETRY_MS = 5_000;

export class PrivilegeShopController extends BaseController {
    public static readonly instance = new PrivilegeShopController();

    private readonly request = new SerialRequestGate<PrivilegeCommand>();
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private rewards: Pick<RewardBinding, "restore"> | null = null;
    private ready = false;
    private statusRequested = false;
    private retryTimer: ReturnType<typeof setTimeout> | undefined;
    private dayTimer: ReturnType<typeof setTimeout> | undefined;

    public get busy(): boolean {
        return this.request.busy || !this.ready;
    }

    /** 注入角色认证通道和共用的回执奖励展示。 */
    public configure(operations: Pick<AccountOperations, "deliver">, rewards: Pick<RewardBinding, "restore">): void {
        this.operations = operations;
        this.rewards = rewards;
    }

    /** 登录和重连后，优先重放尚未确认的原请求，再补读状态。 */
    public sync(): void {
        this.ready = true;
        this.refresh();
    }

    /** 主城入口、角色升级、提交推送和跨日共用查询，查询期间的变化合并补读。 */
    public refresh(): void {
        this.statusRequested = true;
        this.drain();
    }

    /** 以确认时展示的价格和目录版本生成唯一扣钻意图。 */
    public buy(quote: PrivilegeDiamondQuoteData): boolean {
        const state = PrivilegeShopModel.instance.snapshot;
        const item = state?.items.find(entry => entry.giftId === quote.giftId);
        if (!state?.open || !item?.canBuy || item.diamondCost !== quote.diamondCost
            || state.catalogVersion !== quote.catalogVersion) {
            return false;
        }
        return this.start({ name: Protocol.COMMERCE_PRIVILEGE_BUY,
            body: { giftId: quote.giftId, catalogVersion: quote.catalogVersion, requestId: RequestIdUtils.create() } });
    }

    /** 现金商品使用统一订单通道，按当前两份权威目录核对展示报价。 */
    public buyCash(giftId: number): boolean {
        const state = PrivilegeShopModel.instance.snapshot;
        const item = state?.items.find(entry => entry.giftId === giftId);
        if (!state?.open || this.busy || !item?.canBuy || !item.productId) {
            return false;
        }
        const created = CommerceController.instance.create(item.productId, undefined, state.cashCatalogVersion);
        const catalog = CommerceModel.instance.snapshot.catalog;
        if (!created && catalog && catalog.catalogVersion !== state.cashCatalogVersion) {
            this.refresh();
        }
        return created;
    }

    /** 按已有服务端资格领取神装日奖；处理中拒绝启动第二笔。 */
    public claim(giftId: number): boolean {
        const state = PrivilegeShopModel.instance.snapshot;
        if (!state?.open || giftId !== GOD_EQUIPMENT_PRIVILEGE_GIFT_ID
            || !state.items.some(entry => entry.giftId === giftId && entry.claimable)) {
            return false;
        }
        return this.start({ name: Protocol.COMMERCE_PRIVILEGE_CLAIM,
            body: { giftId, requestId: RequestIdUtils.create() } });
    }

    /** 提交完整状态；交易回执交给共用奖励去重队列后读取最新资格与红点。 */
    public onNotify(protocol: ProtocolName, data: unknown): void {
        switch (protocol) {
            case Protocol.COMMERCE_PRIVILEGE_CHANGED:
                this.refresh();
                return;
            case Protocol.COMMERCE_PRIVILEGE_STATUS: {
                const state = data as PrivilegeShopState;
                this.request.complete();
                PrivilegeShopModel.instance.replace(state);
                this.scheduleDay(state);
                break;
            }
            case Protocol.COMMERCE_PRIVILEGE_BUY:
            case Protocol.COMMERCE_PRIVILEGE_CLAIM: {
                const receipt = data as PrivilegeShopReceipt;
                const command = this.request.pending;
                if (!command || command.name !== protocol || command.body.requestId !== receipt.requestId) {
                    throw new SocketFailure("INVALID_MESSAGE");
                }
                this.request.complete();
                this.statusRequested = true;
                try {
                    this.rewards?.restore(receipt.rewards);
                } catch (error) {
                    GlobalLog.shared.classified("MODULE", "warn", "PrivilegeShopController", "交付特权奖励失败：" + String(error));
                }
                break;
            }
            default:
                return;
        }
        this.drain();
        this.emit(PrivilegeShopEvent.Updated, undefined);
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.COMMERCE_PRIVILEGE_STATUS,
            Protocol.COMMERCE_PRIVILEGE_BUY,
            Protocol.COMMERCE_PRIVILEGE_CLAIM,
            Protocol.COMMERCE_PRIVILEGE_CHANGED,
        ]));
        this.ownListener(GlobalEvent.instance.on(PrivilegeShopEvent.CashChanged, this, this.refresh));
    }

    /** 换号废弃旧目录、未决请求和所有延时任务，旧回包无法再匹配命令。 */
    protected onResetSession(): void {
        this.ready = false;
        this.request.reset();
        this.statusRequested = false;
        clearTimeout(this.retryTimer);
        clearTimeout(this.dayTimer);
        this.retryTimer = undefined;
        this.dayTimer = undefined;
        PrivilegeShopModel.instance.reset();
        this.emit(PrivilegeShopEvent.Updated, undefined);
    }

    protected onDispose(): void {
        this.operations = null;
        this.rewards = null;
    }

    private start(command: PrivilegeCommand): boolean {
        if (!this.isInitialized || !this.operations || this.busy || !this.request.enqueue(command)) {
            return false;
        }
        this.drain();
        return true;
    }

    /** 交易命令优先，迟到的网络结果只交付给仍在等待的同一份命令。 */
    private drain(retry = false): void {
        const operations = this.operations;
        if (!this.ready || !this.isInitialized || !operations || this.request.inFlight) {
            return;
        }
        let command = this.request.pending;
        if (command) {
            this.request.begin();
        } else if (this.statusRequested) {
            this.statusRequested = false;
            clearTimeout(this.retryTimer);
            this.retryTimer = undefined;
            command = { name: Protocol.COMMERCE_PRIVILEGE_STATUS, body: {}, retry };
            this.request.begin(command);
        } else {
            return;
        }
        const sent = command;
        this.emit(PrivilegeShopEvent.Updated, undefined);
        void operations.deliver(sent.name, sent.body, frame => {
            if (this.request.pending === sent) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => this.onFailure(sent, error));
    }

    /** 只为连接中断保留交易意图；明确拒绝后补读状态，查询 BUSY 仅延时重试一次。 */
    private onFailure(command: PrivilegeCommand, error: unknown): void {
        if (this.request.pending !== command) {
            return;
        }
        const failure = error instanceof SocketFailure ? error : null;
        const writing = command.name !== Protocol.COMMERCE_PRIVILEGE_STATUS;
        this.request.fail(writing, failure?.interrupted === true);
        if (failure?.interrupted || failure?.unauthorized) {
            this.ready = false;
        } else {
            if (writing) {
                this.statusRequested = true;
                const i18n = GlobalI18n.instance;
                const message = failure && i18n.text("commerce.privilege.failure." + failure.code);
                GlobalUI.instance.toast(message || i18n.t("commerce.feedback.requestFailed"));
            } else if (failure?.code === "BUSY" && !command.retry && !this.statusRequested) {
                this.retryTimer = setTimeout(() => {
                    this.retryTimer = undefined;
                    this.statusRequested = true;
                    this.drain(true);
                }, BUSY_RETRY_MS);
            } else {
                GlobalLog.shared.warnOnce("MODULE", "PrivilegeShopController", failure?.code ?? "UNKNOWN", "查询特权状态失败");
                const state = PrivilegeShopModel.instance.snapshot;
                if (state && this.dayTimer === undefined) {
                    this.scheduleDay(state);
                }
            }
            this.drain();
        }
        this.emit(PrivilegeShopEvent.Updated, undefined);
    }

    /** 圣龙按购买秒到期，其余限时权益按区服零点。共用一个计时器，仅补读最早变化。 */
    private scheduleDay(state: PrivilegeShopState): void {
        clearTimeout(this.dayTimer);
        this.dayTimer = undefined;
        const deadlines = state.items.filter(item => item.active && !item.permanent)
            .map(item => item.giftId === DRAGON_PRIVILEGE_GIFT_ID
                ? item.endsAtSeconds : PrivilegeShopDisplayUtils.nextDaySeconds(state.serverTimeSeconds))
            .filter(deadline => deadline > 0);
        if (!deadlines.length) {
            return;
        }
        const reset = Math.min(...deadlines);
        const now = GlobalClock.instance.nowSeconds() ?? state.serverTimeSeconds;
        this.dayTimer = setTimeout(() => {
            this.dayTimer = undefined;
            this.refresh();
        }, reset > now ? (reset - now) * 1_000 : OVERDUE_DAY_RETRY_MS);
    }
}
