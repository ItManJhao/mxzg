/**
 * 处理祭坛鉴权请求、货架和回执；英雄名册与余额只读统一资产快照。
 * 断线保存原操作并在重新鉴权后重放；关窗保留正在确认的请求，换号全部清理。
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
import { BagEvent } from "../bag/utils/BagEvent";
import { HeroRosterModel } from "../hero/HeroRosterModel";
import type { OwnedHeroData } from "../hero/data/HeroSnapshotData";
import { HeroRosterEvent } from "../hero/utils/HeroRosterEvent";
import type { RewardNotice } from "../reward/data/RewardNoticeData";
import { VipModel } from "../vip/VipModel";
import { VipEvent } from "../vip/utils/VipEvent";
import { AltarModel } from "./AltarModel";
import { ALTAR_OPEN_LEVEL, ALTAR_REBORN_LEVEL } from "./data/AltarData";
import type {
    AltarCandidateData,
    AltarItemData,
    AltarRebornArgs,
    AltarRebornPreviewData,
    AltarRebornReceipt,
    AltarSacrificeArgs,
    AltarSacrificeReceipt,
    AltarShopBuyArgs,
    AltarShopReceipt,
    AltarShopRefreshArgs,
    AltarShopState,
} from "./data/AltarData";
import { AltarEvent } from "./utils/AltarEvent";
import { AltarPreviewUtils } from "./utils/AltarPreviewUtils";

type AltarOperation =
    | { readonly name: typeof Protocol.ALTAR_SHOP_LIST; readonly body: Record<string, never> }
    | { readonly name: typeof Protocol.ALTAR_SACRIFICE; readonly body: AltarSacrificeArgs }
    | { readonly name: typeof Protocol.ALTAR_REBORN; readonly body: AltarRebornArgs }
    | { readonly name: typeof Protocol.ALTAR_SHOP_BUY; readonly body: AltarShopBuyArgs }
    | { readonly name: typeof Protocol.ALTAR_SHOP_REFRESH; readonly body: AltarShopRefreshArgs };

const ASSET_RECOVERY_DELAY_MS = 1200;

const PROTOCOLS = [
    Protocol.ALTAR_SHOP_LIST,
    Protocol.ALTAR_SACRIFICE,
    Protocol.ALTAR_REBORN,
    Protocol.ALTAR_SHOP_BUY,
    Protocol.ALTAR_SHOP_REFRESH,
] as const;

export class AltarController extends BaseController {
    public static readonly instance = new AltarController();

    private operations: Pick<AccountOperations, "deliver" | "refreshSnapshot"> | null = null;
    private account: AccountModel | null = null;
    private restoreReward: ((notice: RewardNotice) => void) | null = null;
    private readRevision: (() => number) | null = null;
    private visible = false;
    private awaitingAssets: { readonly revision: number; readonly settle: () => void } | null = null;
    private assetRecovery: ReturnType<typeof setTimeout> | null = null;
    private readonly request = new SerialRequestGate<AltarOperation>();

    /** 注入账号认证通道、角色资料、通用奖励队列和已提交资产版本。 */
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

    public get sacrificeRequestId(): string | null {
        const operation = this.request.pending;
        return operation?.name === Protocol.ALTAR_SACRIFICE ? operation.body.requestId : null;
    }

    public get roleLevel(): number {
        return this.account?.snapshot.role?.level ?? 0;
    }

    public get rosterCount(): number {
        return HeroRosterModel.instance.snapshot.heroes.length;
    }

    public get protectionReady(): boolean {
        return AltarModel.instance.snapshot !== null;
    }

    /** 打开祭坛时读取货架和英雄保护状态，关闭时保留可能已提交的写请求。 */
    public setVisible(visible: boolean): void {
        this.visible = visible;
        if (visible) {
            this.reloadVisible();
        }
    }

    /** 重新鉴权时先恢复未确认操作，当前窗口可见时随后补查最新货架。 */
    public reloadVisible(): void {
        if (!this.isInitialized || !this.operations || this.request.inFlight || this.awaitingAssets) {
            return;
        }
        if (this.request.pending) {
            this.send();
        } else if (this.visible && this.roleLevel >= ALTAR_OPEN_LEVEL) {
            this.start({ name: Protocol.ALTAR_SHOP_LIST, body: {} });
        }
    }

    /** 从背包快照读取灵魂石碎片或重生之叶的实际库存。 */
    public balance(itemId: number): number {
        return BagModel.instance.quantity(itemId);
    }

    /** 投影当前名册与已知服务端占用；阵营 0 表示全部。 */
    public candidates(element = 0): readonly AltarCandidateData[] {
        return AltarPreviewUtils.candidates(HeroRosterModel.instance.snapshot.heroes,
            AltarModel.instance.snapshot?.blockedHeroIds ?? [], element);
    }

    /** 读取重生页的 7 星和 8 星候选，保留锁定格子的显示状态。 */
    public rebornCandidates(): readonly AltarCandidateData[] {
        return AltarPreviewUtils.rebornCandidates(this.candidates());
    }

    /** 从当前英雄和 VIP 数据计算二次确认窗的理论返还。 */
    public previewSacrifice(heroIds: readonly string[]): readonly AltarItemData[] {
        const heroes = this.selectedHeroes(heroIds);
        return heroes ? AltarPreviewUtils.sacrifice(heroes, VipModel.instance.state?.level ?? 0) : [];
    }

    /** 从当前名册查选中英雄，按星级和模板给出重生碎片预览及消耗。 */
    public previewReborn(heroId: string): AltarRebornPreviewData | null {
        const hero = HeroRosterModel.instance.snapshot.heroes.find(candidate => candidate.id === heroId);
        return hero ? AltarPreviewUtils.reborn(hero) : null;
    }

    /** 提交一批唯一候选，按原请求号恢复潜在已提交的遣散。 */
    public sacrifice(heroIds: readonly string[]): boolean {
        if (!this.canOperate(ALTAR_OPEN_LEVEL) || !this.selectedHeroes(heroIds)) {
            return false;
        }
        this.start({ name: Protocol.ALTAR_SACRIFICE,
            body: { requestId: RequestIdUtils.create(), heroIds: [...heroIds] } });
        return true;
    }

    /** 提交一名可重生英雄，叶子消耗和最终保护条件由服务端复核。 */
    public reborn(heroId: string): boolean {
        if (!this.canOperate(ALTAR_REBORN_LEVEL) || !this.selectedHeroes([heroId]) || !this.previewReborn(heroId)) {
            return false;
        }
        this.start({ name: Protocol.ALTAR_REBORN, body: { requestId: RequestIdUtils.create(), heroId } });
        return true;
    }

    /** 使用玩家确认的货架版本下单；限购用当前货架展示，最终扣费取服务端结果。 */
    public buy(shelfVersion: number, productId: number, count = 1): boolean {
        const state = this.confirmShelf(shelfVersion);
        const product = state?.products.find(row => row.productId === productId);
        if (!product || !Number.isInteger(count) || count < 1 || count > product.limit - product.bought) {
            return false;
        }
        this.start({ name: Protocol.ALTAR_SHOP_BUY,
            body: { requestId: RequestIdUtils.create(), shelfVersion, productId, count } });
        return true;
    }

    /** 提交已确认的补货请求；新货架由服务端返回，库存随资产快照更新。 */
    public refresh(shelfVersion: number): boolean {
        if (!this.confirmShelf(shelfVersion)) {
            return false;
        }
        this.start({ name: Protocol.ALTAR_SHOP_REFRESH, body: { requestId: RequestIdUtils.create(), shelfVersion } });
        return true;
    }

    /** 应用提交统一资产后释放足额版本对应的回执。 */
    public observeAssets(revision: number): void {
        const confirmation = this.awaitingAssets;
        if (confirmation && revision >= confirmation.revision) {
            this.clearAssetWait();
            confirmation.settle();
        }
    }

    /** 直接提交只读货架；已成功的写操作等待同事务资产快照。 */
    public onNotify(protocol: ProtocolName, data: unknown): void {
        const replay = this.request.complete();
        if (protocol === Protocol.ALTAR_SHOP_LIST) {
            AltarModel.instance.replace(data as AltarShopState);
            this.emit(AltarEvent.Updated, undefined);
            return;
        }
        const receipt = data as AltarRebornReceipt | AltarShopReceipt;
        this.confirmAssets(receipt.assetRevision, () => this.settle(protocol, receipt, replay));
    }

    /** 更新已到账的货架及草稿，历史货架只能用新一次查询更新。 */
    private settle(protocol: ProtocolName, data: unknown, replay: boolean): void {
        switch (protocol) {
            case Protocol.ALTAR_SHOP_BUY:
            case Protocol.ALTAR_SHOP_REFRESH: {
                const receipt = data as AltarShopReceipt;
                if (!replay) {
                    AltarModel.instance.replace(receipt.state);
                }
                if (receipt.rewardNotice) {
                    this.restoreReward?.(receipt.rewardNotice);
                }
                break;
            }
            case Protocol.ALTAR_SACRIFICE: {
                const receipt = data as AltarSacrificeReceipt;
                this.restoreReward?.(receipt.rewardNotice);
                this.emit(AltarEvent.Sacrificed, receipt);
                break;
            }
            case Protocol.ALTAR_REBORN: {
                const receipt = data as AltarRebornReceipt;
                this.restoreReward?.(receipt.rewardNotice);
                this.emit(AltarEvent.Reborn, receipt);
                break;
            }
        }
        if (replay || protocol === Protocol.ALTAR_SACRIFICE || protocol === Protocol.ALTAR_REBORN) {
            this.reloadVisible();
        }
        this.emit(AltarEvent.Updated, undefined);
    }

    /** 登记本模块协议和当前名册、库存以及 VIP 刷新信号。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, PROTOCOLS));
        const notify = (): void => {
            if (this.visible) {
                this.emit(AltarEvent.Updated, undefined);
            }
        };
        this.ownListener(GlobalEvent.instance.on(HeroRosterEvent.Updated, this, notify));
        this.ownListener(GlobalEvent.instance.on(BagEvent.BagUpdate, this, notify));
        this.ownListener(GlobalEvent.instance.on(VipEvent.Updated, this, notify));
    }

    /** 切换角色时撤销原操作、可见状态和服务端货架缓存。 */
    protected onResetSession(): void {
        this.request.reset();
        this.clearAssetWait();
        this.visible = false;
        AltarModel.instance.reset();
    }

    /** 应用销毁后释放各装配入口。 */
    protected onDispose(): void {
        this.operations = null;
        this.account = null;
        this.restoreReward = null;
        this.readRevision = null;
    }

    /** 过滤确认前已变化的选择，并给最后一名英雄保留名册位置。 */
    private selectedHeroes(heroIds: readonly string[]): readonly OwnedHeroData[] | null {
        if (!this.protectionReady || !heroIds.length || heroIds.length > AltarPreviewUtils.selectionLimit(this.rosterCount)) {
            return null;
        }
        const candidates = new Map(this.candidates().filter(row => !row.blocked).map(row => [row.hero.id, row.hero]));
        const chosen: OwnedHeroData[] = [];
        for (const id of new Set(heroIds)) {
            const hero = candidates.get(id);
            if (!hero) {
                return null;
            }
            chosen.push(hero);
        }
        return chosen.length === heroIds.length ? chosen : null;
    }

    /** 已有操作等待确认时保持按钮禁用，并沿用入口等级限制。 */
    private canOperate(minimumLevel: number): boolean {
        return this.isInitialized && this.operations !== null && this.visible && this.roleLevel >= minimumLevel && !this.busy;
    }

    /** 确认价格仍属于当前货架，旧报价要先重新读取。 */
    private confirmShelf(shelfVersion: number): AltarShopState | null {
        if (!this.canOperate(ALTAR_OPEN_LEVEL)) {
            return null;
        }
        const state = AltarModel.instance.snapshot;
        if (state?.shelfVersion !== shelfVersion) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("altar.shelfChanged"));
            this.reloadVisible();
            return null;
        }
        return state;
    }

    /** 快照迟到期间保留按钮的等待状态，推送缺失时按统一鉴权入口补查一次。 */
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
                if (this.awaitingAssets === confirmation && this.visible
                    && !(error instanceof SocketFailure && (error.interrupted || error.unauthorized))) {
                    GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("altar.assetSyncFailed"));
                }
            });
        }, ASSET_RECOVERY_DELAY_MS);
    }

    /** 完成确认或退出本角色时，撤回未发出的补查及旧的展示回调。 */
    private clearAssetWait(): void {
        if (this.assetRecovery !== null) {
            clearTimeout(this.assetRecovery);
            this.assetRecovery = null;
        }
        this.awaitingAssets = null;
    }

    /** 将读写操作统一交同一个串行请求门。 */
    private start(operation: AltarOperation): void {
        if (this.request.enqueue(operation)) {
            this.send();
        }
    }

    /** 在认证通道接纳回包后，关联持久请求号并交给本模块路由。 */
    private send(): void {
        const operation = this.request.pending;
        const operations = this.operations;
        if (!operation || !operations || !this.request.begin()) {
            return;
        }
        this.emit(AltarEvent.Updated, undefined);
        void operations.deliver(operation.name, operation.body, frame => {
            if (this.request.pending !== operation) {
                return;
            }
            if (operation.name !== Protocol.ALTAR_SHOP_LIST
                && (frame.body as AltarRebornReceipt).requestId !== operation.body.requestId) {
                throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("altar.invalidReceipt"));
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => this.onFailed(operation, error));
    }

    /** 明确失败时撤销操作，连接中断则保留原编号等待重新鉴权。 */
    private onFailed(operation: AltarOperation, error: unknown): void {
        if (this.request.pending !== operation) {
            return;
        }
        const failure = error instanceof SocketFailure ? error : null;
        const writing = operation.name !== Protocol.ALTAR_SHOP_LIST;
        const interrupted = failure?.interrupted || (writing && failure?.code === "INVALID_MESSAGE");
        this.request.fail(writing, interrupted === true);
        this.emit(AltarEvent.Updated, undefined);
        if (!this.visible || failure?.unauthorized) {
            return;
        }
        GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("altar.requestFailed"));
        if (!interrupted && writing) {
            this.reloadVisible();
        }
    }
}
