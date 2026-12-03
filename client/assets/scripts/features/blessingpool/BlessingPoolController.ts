/**
 * 处理祈福转盘和商店的认证请求。串行守卫保留断线原单，写回执等统一资产快照到账后交给页面。
 * 当前开窗可播放自己的抽奖；提前关闭时，真实奖励交回通用展示队列。
 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { GlobalEvent } from "../../kernel/framework/GlobalEvent";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import { BagModel } from "../bag/BagModel";
import type { RewardNotice } from "../reward/data/RewardNoticeData";
import { VipModel } from "../vip/VipModel";
import { VipEvent } from "../vip/utils/VipEvent";
import { BlessingPoolModel } from "./BlessingPoolModel";
import { BLESSING_ADVANCED_LEVEL, BLESSING_OPEN_LEVEL } from "./data/BlessingPoolData";
import type {
    BlessingDrawCount, BlessingDrawReceipt, BlessingPoolReceipt, BlessingPoolType, BlessingShopReceipt,
    BlessingShopState, BlessingState, BlessingWriteReceipt,
} from "./data/BlessingPoolData";
import { BlessingPoolEvent } from "./utils/BlessingPoolEvent";

type BlessingRead = typeof Protocol.BLESSING_STATE | typeof Protocol.BLESSING_SHOP_LIST;
type PoolQuote = { readonly requestId: string; readonly poolType: BlessingPoolType; readonly poolVersion: number };
type ShopQuote = { readonly requestId: string; readonly shelfVersion: number };

type BlessingOperation =
    | { readonly name: BlessingRead; readonly body: Record<string, never> }
    | { readonly name: typeof Protocol.BLESSING_DRAW; readonly body: PoolQuote & { readonly count: BlessingDrawCount };
        readonly owner: object }
    | { readonly name: typeof Protocol.BLESSING_REFRESH; readonly body: PoolQuote }
    | { readonly name: typeof Protocol.BLESSING_LUCKY_CLAIM; readonly body: { readonly requestId: string; readonly rewardId: number } }
    | { readonly name: typeof Protocol.BLESSING_SHOP_BUY; readonly body: ShopQuote & { readonly productId: number; readonly count: 1 } }
    | { readonly name: typeof Protocol.BLESSING_SHOP_REFRESH; readonly body: ShopQuote };

const PROTOCOLS = [
    Protocol.BLESSING_STATE, Protocol.BLESSING_REFRESH, Protocol.BLESSING_DRAW, Protocol.BLESSING_LUCKY_CLAIM,
    Protocol.BLESSING_SHOP_LIST, Protocol.BLESSING_SHOP_BUY, Protocol.BLESSING_SHOP_REFRESH,
] as const;

const ASSET_RECOVERY_DELAY_MS = 1200;

export class BlessingPoolController extends BaseController {
    public static readonly instance = new BlessingPoolController();

    private readonly request = new SerialRequestGate<BlessingOperation>();
    private operations: Pick<AccountOperations, "deliver" | "refreshSnapshot"> | null = null;
    private account: AccountModel | null = null;
    private restoreReward: ((notice: RewardNotice) => void) | null = null;
    private readRevision: (() => number) | null = null;
    private homeReady = false;
    private poolOwner: object | null = null;
    private shopVisible = false;
    private poolRead = false;
    private shopRead = false;
    private awaitingAssets: { readonly revision: number; readonly settle: () => void } | null = null;
    private assetRecovery: ReturnType<typeof setTimeout> | null = null;
    /** 当前操作的推送可先到；最终回执负责动画或通用奖励的唯一交付。 */
    private earlyDrawNotice: RewardNotice | null = null;
    private presentation: RewardNotice | null = null;
    private readonly handledDraws = new Set<string>();

    /** 安装认证通道、真实余额、通用奖励入口及已提交资产版本。 */
    public configure(
        operations: Pick<AccountOperations, "deliver" | "refreshSnapshot">,
        account: AccountModel,
        restoreReward: (notice: RewardNotice) => void,
        readRevision: () => number,
    ): void {
        this.operations = operations;
        this.account = account;
        this.restoreReward = restoreReward;
        this.readRevision = readRevision;
    }

    public get busy(): boolean {
        return this.request.busy || this.awaitingAssets !== null;
    }

    public get roleLevel(): number {
        return this.account?.snapshot.role?.level ?? 0;
    }

    public get vipLevel(): number {
        return VipModel.instance.state?.level ?? 0;
    }

    public get diamonds(): number { return this.account?.snapshot.role?.diamonds ?? 0; }

    /** 祈福币和四叶草余额取自统一背包快照。 */
    public balance(itemId: number): number {
        return BagModel.instance.quantity(itemId);
    }

    /** 首次进入主城预读开放的池，用于建筑红点。 */
    public setHomeReady(ready: boolean): void {
        if (ready === this.homeReady) {
            return;
        }
        this.homeReady = ready;
        if (ready) {
            this.reloadPool();
        }
    }

    /** 到达新开放等级时重新读取池列表，供主城提醒和转盘切换。 */
    public refreshAccess(previousLevel: number): void {
        if ((this.homeReady || this.poolOwner) && [BLESSING_OPEN_LEVEL, BLESSING_ADVANCED_LEVEL]
            .some(level => (previousLevel >= level) !== (this.roleLevel >= level))) {
            this.reloadPool();
        }
    }

    /** 每轮开窗有独立的演出归属；关闭时未展示的奖励回到通用队列。 */
    public setPoolVisible(visible: boolean): void {
        if (visible) {
            this.poolOwner = {};
            this.reloadPool();
        } else {
            this.poolOwner = null;
            if (this.presentation) {
                this.dismissDraw(this.presentation);
            }
        }
    }

    /** 打开四叶草商店读取实际货架；关闭时保留已发出的写请求。 */
    public setShopVisible(visible: boolean): void {
        this.shopVisible = visible;
        if (visible) {
            this.reloadShop();
        } else {
            this.shopRead = false;
        }
    }

    /** 请求最新开放池及盘面，合并等待中的读取。 */
    public reloadPool(): void {
        if (this.roleLevel >= BLESSING_OPEN_LEVEL) {
            this.poolRead = true;
            this.sendNext();
        }
    }

    /** 读取当前货架版本；显示期可在自然日切换时补读。 */
    public reloadShop(): void {
        if (this.shopVisible) {
            this.shopRead = true;
            this.sendNext();
        }
    }

    /** 恢复鉴权后发送尚未确认的原单，再重读当前可见的盘面和货架。 */
    public resume(): void {
        this.poolRead ||= (this.homeReady || this.poolOwner !== null) && this.roleLevel >= BLESSING_OPEN_LEVEL;
        this.shopRead ||= this.shopVisible;
        this.sendNext();
    }

    /** 刷新指定池，费用和冷却由服务端确认。 */
    public refreshPool(poolType: BlessingPoolType): boolean {
        const pool = BlessingPoolModel.instance.pool(poolType);
        return !!this.poolOwner && !!pool && this.start({ name: Protocol.BLESSING_REFRESH,
            body: { requestId: RequestIdUtils.create(), poolType, poolVersion: pool.poolVersion } });
    }

    /** 提交单抽或十连并绑定当前窗口，用结果的首抽位置开始演出。 */
    public draw(poolType: BlessingPoolType, count: BlessingDrawCount): boolean {
        const pool = BlessingPoolModel.instance.pool(poolType);
        const owner = this.poolOwner;
        return !!owner && !!pool && !this.presentation && this.start({ name: Protocol.BLESSING_DRAW, owner,
            body: { requestId: RequestIdUtils.create(), poolType, poolVersion: pool.poolVersion, count } });
    }

    /** 领取已选择的幸运档；领取状态和溢出循环取回执结果。 */
    public claimLucky(rewardId: number): boolean {
        return !!this.poolOwner && this.start({ name: Protocol.BLESSING_LUCKY_CLAIM,
            body: { requestId: RequestIdUtils.create(), rewardId } });
    }

    /** 按玩家确认时的货架版本购买一份商品。 */
    public buy(shelfVersion: number, productId: number): boolean {
        return this.shopVisible && this.start({ name: Protocol.BLESSING_SHOP_BUY,
            body: { requestId: RequestIdUtils.create(), shelfVersion, productId, count: 1 } });
    }

    /** 按玩家确认的货架版本刷新四叶草商店。 */
    public refreshShop(shelfVersion: number): boolean {
        return this.shopVisible && this.start({ name: Protocol.BLESSING_SHOP_REFRESH,
            body: { requestId: RequestIdUtils.create(), shelfVersion } });
    }

    /** 应用接到通用推送时，暂存本机抽奖反馈或吸收同回执的迟到推送。 */
    public interceptDrawReward(notice: RewardNotice): boolean {
        if (this.handledDraws.has(notice.receiptId)) {
            return true;
        }
        const operation = this.request.pending;
        if (operation?.name !== Protocol.BLESSING_DRAW || operation.body.requestId !== notice.requestId) {
            return false;
        }
        this.earlyDrawNotice = notice;
        return true;
    }

    /** 抽奖结果窗成功打开后释放本次奖励的展示归属。 */
    public finishDraw(notice: RewardNotice): void {
        if (this.presentation === notice) {
            this.presentation = null;
        }
    }

    /** 页面提前关闭或打开失败时，保留同一回执并交给公共奖励窗。 */
    public dismissDraw(notice: RewardNotice): void {
        if (this.presentation === notice) {
            this.finishDraw(notice);
            if (this.account?.snapshot.role?.id === notice.roleId) {
                this.restoreReward?.(notice);
            }
        }
    }

    /** 统一资产快照提交后，交付所有权威盘面和已到账奖励。 */
    public observeAssets(revision: number): void {
        const confirmation = this.awaitingAssets;
        if (confirmation && revision >= confirmation.revision) {
            this.clearAssetWait();
            confirmation.settle();
        }
    }

    /** 只读结果直接更新盘口，写结果等待资产版本到达再更新。 */
    public onNotify(protocol: ProtocolName, data: unknown): void {
        const operation = this.request.pending;
        const replay = this.request.complete();
        switch (protocol) {
            case Protocol.BLESSING_STATE:
                BlessingPoolModel.instance.replacePools(data as BlessingState);
                this.updated();
                break;
            case Protocol.BLESSING_SHOP_LIST:
                BlessingPoolModel.instance.replaceShop(data as BlessingShopState);
                this.updated();
                break;
            default: {
                const receipt = data as BlessingWriteReceipt;
                if (protocol === Protocol.BLESSING_DRAW) {
                    this.handledDraws.add((data as BlessingDrawReceipt).rewardNotice.receiptId);
                    this.earlyDrawNotice = null;
                }
                this.confirmAssets(receipt.assetRevision, () => this.settle(operation!, receipt, replay));
            }
        }
    }

    /** 登记协议和转盘页的十连准入刷新。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, PROTOCOLS));
        this.ownListener(GlobalEvent.instance.on(VipEvent.Updated, this, () => {
            if (this.poolOwner) {
                this.emit(BlessingPoolEvent.Updated, undefined);
            }
        }));
    }

    /** 切换角色时撤回旧回包、资产确认及奖励演出归属。 */
    protected onResetSession(): void {
        this.request.reset();
        this.clearAssetWait();
        this.homeReady = false;
        this.poolOwner = null;
        this.shopVisible = false;
        this.poolRead = false;
        this.shopRead = false;
        this.earlyDrawNotice = null;
        this.presentation = null;
        this.handledDraws.clear();
        BlessingPoolModel.instance.reset();
    }

    /** 场景释放后断开装配引用。 */
    protected onDispose(): void {
        this.operations = null;
        this.account = null;
        this.restoreReward = null;
        this.readRevision = null;
    }

    /** 重放的业务回执可以恢复奖励；以重新查询的状态更新盘面或货架。 */
    private settle(operation: BlessingOperation, receipt: BlessingWriteReceipt, replay: boolean): void {
        const shop = operation.name === Protocol.BLESSING_SHOP_BUY || operation.name === Protocol.BLESSING_SHOP_REFRESH;
        if (replay) {
            if (shop) {
                this.shopRead ||= this.shopVisible;
            } else {
                this.poolRead ||= this.homeReady || this.poolOwner !== null;
            }
        } else if (shop) {
            BlessingPoolModel.instance.replaceShop((receipt as BlessingShopReceipt).state);
        } else {
            BlessingPoolModel.instance.replacePool(receipt as BlessingPoolReceipt);
        }
        if (operation.name === Protocol.BLESSING_DRAW && operation.owner === this.poolOwner) {
            const draw = receipt as BlessingDrawReceipt;
            this.presentation = draw.rewardNotice;
            this.emit(BlessingPoolEvent.Drawn, draw);
        } else if (receipt.rewardNotice) {
            this.restoreReward?.(receipt.rewardNotice);
        }
        this.updated();
    }

    /** 资产推送迟到时保留等待状态，并通过公共鉴权补查快照。 */
    private confirmAssets(revision: number, settle: () => void): void {
        if ((this.readRevision?.() ?? 0) >= revision) {
            settle();
            return;
        }
        const confirmation = { revision, settle };
        this.awaitingAssets = confirmation;
        this.assetRecovery = setTimeout(() => {
            this.assetRecovery = null;
            void this.operations?.refreshSnapshot().catch(error => {
                if (this.awaitingAssets === confirmation && (this.poolOwner || this.shopVisible)
                    && !(error instanceof SocketFailure && (error.interrupted || error.unauthorized))) {
                    GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("blessing.assetsFailed"));
                }
            });
        }, ASSET_RECOVERY_DELAY_MS);
    }

    /** 资产确认或身份退出时撤销补查任务和过期回调。 */
    private clearAssetWait(): void {
        if (this.assetRecovery !== null) {
            clearTimeout(this.assetRecovery);
            this.assetRecovery = null;
        }
        this.awaitingAssets = null;
    }

    /** 串行接受一次操作，忽略重复点击。 */
    private start(operation: BlessingOperation): boolean {
        if (!this.isInitialized || !this.operations || this.busy || !this.request.enqueue(operation)) {
            return false;
        }
        this.sendNext();
        return true;
    }

    /** 发送原单优先，再读取当前窗口请求的盘面或货架。 */
    private sendNext(): void {
        const operations = this.operations;
        if (!this.isInitialized || !operations || this.request.inFlight || this.awaitingAssets) {
            return;
        }
        if (!this.request.pending) {
            if (this.shopRead) {
                this.shopRead = false;
                this.request.enqueue({ name: Protocol.BLESSING_SHOP_LIST, body: {} });
            } else if (this.poolRead) {
                this.poolRead = false;
                this.request.enqueue({ name: Protocol.BLESSING_STATE, body: {} });
            }
        }
        const operation = this.request.pending;
        if (!operation || !this.request.begin()) {
            return;
        }
        this.emit(BlessingPoolEvent.Updated, undefined);
        void operations.deliver(operation.name, operation.body, frame => {
            if (this.request.pending !== operation) {
                return;
            }
            if ("requestId" in operation.body && (frame.body as BlessingWriteReceipt).requestId !== operation.body.requestId) {
                throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("blessing.invalidReceipt"));
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => this.onFailed(operation, error));
    }

    /** 连接中断只保留写原单。明确失败则结束等待，报价过期时重读当前面板。 */
    private onFailed(operation: BlessingOperation, error: unknown): void {
        if (this.request.pending !== operation) {
            return;
        }
        const failure = error instanceof SocketFailure ? error : null;
        const writing = "requestId" in operation.body;
        const interrupted = failure?.interrupted || (writing && failure?.code === "INVALID_MESSAGE");
        this.request.fail(writing, interrupted === true);
        if ((this.poolOwner || this.shopVisible) && !failure?.unauthorized && !failure?.interrupted) {
            GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("blessing.requestFailed"));
        }
        if (interrupted || failure?.unauthorized) {
            this.emit(BlessingPoolEvent.Updated, undefined);
            return;
        }
        if (operation.name === Protocol.BLESSING_DRAW && this.earlyDrawNotice) {
            const notice = this.earlyDrawNotice;
            this.earlyDrawNotice = null;
            this.handledDraws.add(notice.receiptId);
            this.restoreReward?.(notice);
        }
        if (failure?.code === "BLESSING_STALE_POOL") {
            this.poolRead ||= this.homeReady || this.poolOwner !== null;
        }
        if (failure?.code === "BLESSING_STALE_SHELF") {
            this.shopRead ||= this.shopVisible;
        }
        this.updated();
    }

    /** 通知视图本次状态已更新，再处理等待中的读取。 */
    private updated(): void {
        this.emit(BlessingPoolEvent.Updated, undefined);
        this.sendNext();
    }
}