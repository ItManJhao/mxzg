/** 皮肤权益由认证通道读取，名册和背包归资产快照；窗口共享一个串行读写入口。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { GlobalErrorUtils } from "../../kernel/core/GlobalErrorUtils";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { GlobalEvent } from "../../kernel/framework/GlobalEvent";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import { CommerceController } from "../commerce/CommerceController";
import { CommerceEvent } from "../commerce/utils/CommerceEvent";
import { HERO_FASHION_RULES } from "../../game/config/HeroFashionRules.generated";
import type { HeroFashionReceipt, HeroFashionShop, HeroFashionState } from "./data/HeroFashionData";
import { HeroFashionModel } from "./HeroFashionModel";
import { HeroFashionEvent } from "./utils/HeroFashionEvent";

const { HERO_FASHION_STATE: state, HERO_FASHION_ACTIVATE: activate, HERO_FASHION_EQUIP: equip,
    HERO_FASHION_UPGRADE: upgrade, HERO_FASHION_DECOMPOSE: decompose } = Protocol;

interface Command {
    name: typeof activate | typeof equip | typeof upgrade | typeof decompose;
    body: { requestId: string };
}

export class HeroFashionController extends BaseController {
    public static readonly instance = new HeroFashionController();
    public readonly model = HeroFashionModel.instance;
    private readonly gate = new SerialRequestGate<Command>();
    private operations?: Pick<AccountOperations, "deliver" | "refreshSnapshot">;
    private account?: AccountModel;
    private ready = false;
    private paused = false;
    private views = 0;
    private shopVisible = false;
    private openShop?: () => void;
    private revision = 0;
    private awaiting = 0;
    private attempt = 0;
    private required = false;
    private dirty = false;
    private expiry?: ReturnType<typeof setTimeout>;
    private recovery?: ReturnType<typeof setTimeout>;
    private deferred?: ReturnType<typeof setTimeout>;

    /** 由会话装配提供当前角色和认证通道。 */
    public configure(operations: Pick<AccountOperations, "deliver" | "refreshSnapshot">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    public get busy(): boolean { return this.paused || this.gate.busy || this.awaiting > this.revision; }

    public get canBuy(): boolean {
        const shop = this.model.state?.shop;
        return !!shop?.open && shop.sandboxEnabled && !this.busy && CommerceController.instance.canUseQuote;
    }

    /** 首登错峰查找未到期体验，即使本次未打开皮肤窗也需要到期对账。重连优先重放原单。 */
    public sync(ready: boolean, authenticated = false): void {
        this.ready = ready;
        if (authenticated) {
            this.paused = false;
            this.required = true;
        }
        if (ready && !this.model.state && !this.views && !this.gate.pending) {
            this.defer(1500);
        } else {
            this.resume();
        }
    }

    /** 只读页使用与背包、名册同版本的状态，先到的写回执等待资产推送。 */
    public observeAssets(revision: number): void {
        if (revision <= this.revision) {
            return;
        }
        this.revision = revision;
        if (revision >= this.awaiting) {
            clearTimeout(this.recovery);
        }
        this.resume();
    }

    /** 皮肤、用券和永久商店可以叠开，关闭其中一层不能取消另一层的查询。 */
    public show(shop = false): void {
        this.views++;
        if (shop) {
            this.shopVisible = true;
            CommerceController.instance.ensureQuote();
        }
        this.resume();
    }

    public hide(shop = false): void {
        if (shop) {
            this.shopVisible = false;
            CommerceController.instance.dismissFashion();
        }
        this.views = Math.max(0, this.views - 1);
        this.cancelShop();
    }

    /** 双入口每次向服务端核验开服日和等级，不以本地时钟推断。 */
    public checkShop(open: () => void): void {
        this.openShop = open;
        this.resume();
    }

    /** 关闭发起页只撤回导航意图与普通查询，写单和到期对账继续。 */
    public cancelShop(): void {
        this.openShop = undefined;
        if (!this.views && !this.gate.pending && !this.required) {
            this.attempt++;
            this.gate.reset();
            if (!this.model.state && this.ready) {
                this.defer(1500);
            }
        }
    }

    /** 本机同一角色保存的待付款原参允许找回该档订单。 */
    public pending(productId: number): boolean {
        return CommerceController.instance.hasFashionOrder(String(productId));
    }

    /** 禁购按皮肤编号判断。已预占的续付沿用原单，不另建订单。 */
    public buy(productId: number): boolean {
        const row = HERO_FASHION_RULES.shops.find(item => item.productId === productId);
        if (!this.shopVisible || !this.canBuy || !row
            || (this.model.state?.shop.blockedFashionIds.includes(row.fashionId) && !this.pending(productId))) {
            return false;
        }
        return CommerceController.instance.create(String(productId));
    }

    /** 只提交玩家指定的券种，不按背包顺序替换。 */
    public activate(itemId: number): void { this.submit(activate, { itemId }); }

    /** 显式提交零表示卸下皮肤。 */
    public equip(heroId: string, fashionId: number): void { this.submit(equip, { heroId, fashionId }); }

    /** 沿用玩家看到的等级，包含零级初强。 */
    public upgrade(fashionId: number, expectedLevel: number): void { this.submit(upgrade, { fashionId, expectedLevel }); }

    /** 弹窗确认后提交未使用券数量。 */
    public decompose(itemId: number, quantity: number): void { this.submit(decompose, { itemId, quantity }); }

    /** 暂停计时与只读交付，写入保留原参数和业务号。 */
    public pause(): void {
        this.paused = true;
        this.attempt++;
        this.gate.fail(!!this.gate.pending, true);
        clearTimeout(this.recovery);
        clearTimeout(this.expiry);
        clearTimeout(this.deferred);
    }

    /** 回执只用于反馈；按最新资产版本重查权益，绝不从历史回执恢复穿戴或等级。 */
    public onNotify(name: ProtocolName, payload: unknown): void {
        const pending = this.gate.pending;
        const receipt = payload as HeroFashionReceipt;
        if (receipt.roleId !== this.account?.snapshot.role?.id || name !== (pending?.name ?? state)
            || (pending && (receipt.operation !== name || receipt.requestId !== pending.body.requestId))) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.INVALID_MESSAGE"));
        }
        this.gate.complete();
        if (receipt.assetRevision > this.revision) {
            this.awaiting = receipt.assetRevision;
            this.scheduleRecovery();
        }
        if (pending) {
            this.required = true;
            this.settle(receipt);
        } else if (!this.dirty && receipt.assetRevision === this.revision) {
            this.acceptState(payload as HeroFashionState);
        }
        this.resume();
        this.emit(HeroFashionEvent.UPDATED, undefined);
    }

    private acceptState(next: HeroFashionState): void {
        const previous = this.model.state?.fashions.map(item => item.fashionId).join(",") ?? "";
        this.required = false;
        this.model.replace(next);
        this.scheduleExpiry(next);
        if (previous !== next.fashions.map(item => item.fashionId).join(",")) {
            this.emit(HeroFashionEvent.ENTITLEMENTS, undefined);
        }
        const open = this.openShop;
        this.openShop = undefined;
        if (open) {
            if (next.shop.open) {
                open();
            } else {
                this.explainGate(next.shop);
            }
        }
    }

    private explainGate(shop: HeroFashionShop): void {
        const i18n = GlobalI18n.instance;
        const message = shop.reason === "HERO_FASHION_SHOP_LEVEL" ? i18n.t(79004, shop.minimumLevel)
            : shop.reason === "HERO_FASHION_SHOP_DAY" ? i18n.t(79005, shop.minimumDay)
            : i18n.t(79003, shop.minimumDay, shop.minimumLevel);
        GlobalUI.instance.toast(message);
    }

    private settle(receipt: HeroFashionReceipt): void {
        const i18n = GlobalI18n.instance;
        const message = receipt.operation === activate ? i18n.t("fashion.action.activated")
            : receipt.operation === equip ? i18n.t(receipt.fashionId ? "fashion.action.equipped" : "fashion.action.removed")
            : receipt.operation === upgrade ? i18n.t("fashion.action.level", receipt.level)
            : i18n.t("fashion.action.refund", receipt.fragments);
        GlobalUI.instance.toast(message);
        this.emit(HeroFashionEvent.SETTLED, receipt);
    }

    /** 服务端截止秒仍有效，仅为最近一次到期安排一个闹钟。 */
    private scheduleExpiry(next: HeroFashionState): void {
        clearTimeout(this.expiry);
        const now = GlobalClock.instance.nowSeconds();
        const end = next.fashions.reduce((time, item) => Math.min(time, item.endTimeSeconds || Infinity), Infinity);
        if (now === null || end === Infinity) {
            return;
        }
        this.expiry = setTimeout(() => {
            if ((GlobalClock.instance.nowSeconds() ?? 0) <= end) {
                this.scheduleExpiry(next);
                return;
            }
            this.refresh();
        }, Math.max(1, end + 1 - now) * 1000);
    }

    /** 正常推送迟到才补完整资产，过期回包与换号不触发恢复。 */
    private scheduleRecovery(): void {
        clearTimeout(this.recovery);
        this.recovery = setTimeout(() => {
            const attempt = this.attempt;
            void this.operations?.refreshSnapshot().catch(error => {
                if (attempt === this.attempt) {
                    GlobalUI.instance.toast(GlobalErrorUtils.messageOf(error));
                }
            });
        }, 1200);
    }

    private submit(name: Command["name"], fields: object): void {
        if (this.views && this.ready && !this.busy && this.model.state) {
            this.send({ name, body: { ...fields, requestId: RequestIdUtils.create() } });
        }
    }

    /** 预占和取消未必改变资产版本，若已有旧查询在途，合并为一次后续刷新。 */
    private refresh(): void {
        this.required = true;
        this.dirty = true;
        this.resume();
    }

    private defer(delay: number): void {
        clearTimeout(this.deferred);
        this.deferred = setTimeout(() => this.refresh(), delay);
    }

    private resume(): void {
        if (!this.ready || this.paused || this.gate.inFlight || this.awaiting > this.revision) {
            return;
        }
        if (this.gate.pending || this.required || this.openShop || (this.views && this.model.state?.assetRevision !== this.revision)) {
            this.send();
        }
    }

    private send(command?: Command): void {
        if (!this.operations || !this.gate.begin(command)) {
            return;
        }
        clearTimeout(this.deferred);
        this.dirty = false;
        const attempt = ++this.attempt;
        const pending = this.gate.pending;
        void this.operations.deliver(pending?.name ?? state, pending?.body ?? {}, frame => {
            if (attempt === this.attempt && this.gate.inFlight) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (attempt === this.attempt && this.gate.inFlight) {
                this.failed(error);
            }
        });
    }

    /** 登录补读遇满载稍后再查，已明确拒绝的业务操作只刷新，不重复扣费。 */
    private failed(error: unknown): void {
        if (error instanceof SocketFailure && (error.interrupted || error.unauthorized)) {
            this.pause();
            return;
        }
        const writing = !!this.gate.pending;
        this.gate.reset();
        if (!writing && error instanceof SocketFailure && error.code === "BUSY") {
            this.defer(600);
            return;
        }
        this.openShop = undefined;
        GlobalUI.instance.toast(GlobalErrorUtils.messageOf(error));
        if (writing) {
            this.refresh();
        }
        this.emit(HeroFashionEvent.UPDATED, undefined);
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [state, activate, equip, upgrade, decompose]));
        this.ownListener(GlobalEvent.instance.on(CommerceEvent.FashionChanged, this, this.refresh));
        this.ownListener(GlobalEvent.instance.on(CommerceEvent.Updated, this, () => {
            if (this.shopVisible) {
                this.emit(HeroFashionEvent.UPDATED, undefined);
            }
        }));
    }

    /** 注销断开所有待办、窗口和计时器，已落盘未付订单由商业化按角色隔离。 */
    protected onResetSession(): void {
        this.pause();
        this.views = this.awaiting = this.revision = 0;
        this.ready = this.paused = this.required = this.dirty = this.shopVisible = false;
        this.openShop = undefined;
        this.gate.reset();
        this.model.reset();
    }

    protected onDispose(): void {
        this.operations = undefined;
        this.account = undefined;
    }
}
