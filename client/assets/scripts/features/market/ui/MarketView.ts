/** 主城普通市场页面。货架、价格和刷新次数来自市场 Model，物品详情沿用背包只读窗口。 */
import type { MarketOffer } from "../data/MarketModelData";
import { _decorator, Button, Label, Node, Sprite, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { AccountModel } from "../../account/AccountModel";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { MarketController } from "../MarketController";
import { MarketModel } from "../MarketModel";
import { MarketBuyView } from "./MarketBuyView";
import { MarketItemCell } from "./MarketItemCell";
import { MarketEvent } from "../utils/MarketEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "market",
    prefab: "bundles/module/market/prefabs/MarketView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("MarketView")
export class MarketView extends BaseView<AccountModel> {
    /** 预制体固定构图的面板，适配时整体等比缩放。 */
    @property(UITransform) private _panel: UITransform | null = null;
    /** 已装配市场看板演出的节点。 */
    @property(Node) private _portraitHost: Node | null = null;
    /** 右上返回按钮，关闭后恢复主城地图。 */
    @property(Button) private _closeButton: Button | null = null;
    /** 优先用免费次数的刷新按钮。 */
    @property(Button) private _refreshButton: Button | null = null;
    /** 付费刷新时显示相应货币。 */
    @property(Sprite) private _refreshIcon: Sprite | null = null;
    /** 当前刷新消耗或免费余量。 */
    @property(Label) private _refreshLabel: Label | null = null;
    /** 当日已用付费次数和上限，由服务端给出。 */
    @property(Label) private _refreshCountLabel: Label | null = null;
    /** 以公共服务器时钟计算到下次补免费次数的时间。 */
    @property(Label) private _countdownLabel: Label | null = null;
    /** 三列货架，格子和布局均由预制体配置。 */
    @property(SuperScroll) private _list: SuperScroll | null = null;
    /** 已处理的刷新时间点，防止到期查货架失败后每秒重发。 */
    private checkedDeadline = 0;

    /** 进入页面后绑定呈现与点击，向控制器请求当下货架。 */
    public onOpen(account?: AccountModel): void {
        super.onOpen(account);
        this.checkedDeadline = 0;
        this.onClick(this._closeButton!, () => this.close());
        this.onClick(this._refreshButton!, this.refreshShelf);
        this.bindScroll(this._list!, this.renderCell);
        this.bindPanelScale(this._panel!);
        this.onEvent(MarketEvent.Updated, this.render);
        const refreshAssets = this.createRefreshListener(this.render);
        this.onEvent(BagEvent.BagUpdate, refreshAssets);
        if (account) {
            this.ownListener(account.subscribe(refreshAssets));
        }
        this.schedule(this.tick, 1);
        this.ownListener(() => this.unschedule(this.tick));
        BattleSpineService.instance.mountNamedSpine(this._portraitHost!, "shangcheng", "act", { loop: true });
        MarketController.instance.setVisible(true);
        this.render();
    }

    /** 通知控制器停止主动货架更新，已发出的购买仍由会话层交付。 */
    public onClose(): void {
        this._countdownLabel?.node?.getComponent(CountdownLabel)?.stop();
        MarketController.instance.setVisible(false);
    }

    /** 服务器货架改变时重新绑定商品格，刷新区独立更新。 */
    private render(): void {
        this._list!.list.setData(MarketModel.instance.snapshot?.offers ?? []);
        this.renderRefresh();
        const nextFree = MarketModel.instance.snapshot?.nextFreeRefreshAt;
        const countdown = this._countdownLabel!.node.getComponent(CountdownLabel)!;
        if (nextFree) {
            countdown.startUntil(nextFree);
        } else {
            countdown.stop();
            this._countdownLabel!.string = "00:00:00";
        }
        this.tick();
    }

    /** 绑定本次货架版本和商品 ID，确认窗口使用同一份报价。 */
    private renderCell(node: Node, offer: MarketOffer): void {
        const cell = node.getComponent(MarketItemCell)!;
        const version = MarketModel.instance.snapshot!.shelfVersion;
        cell.render(offer, MarketController.instance.busy,
            () => this.openItem(offer), () => this.openPurchase(offer, version),
            MarketController.instance.balance(offer.costItemId) >= offer.costQuantity);
    }

    /** 打开配置道具说明，不把展示数量写入背包。 */
    private openItem(offer: MarketOffer): void {
        const face = BagItemCatalog.face(offer.itemId, offer.quantity);
        void GlobalUI.instance.openChild(this, BagInfoView, { source: "description", face }).catch(() => {
            // 页面管理器统一报告打开失败，随父页取消时不弹提示。
        });
    }

    /** 点击价格时先检查余额，选择次数留给旧版购买窗口。 */
    private openPurchase(offer: MarketOffer, shelfVersion: number): void {
        if (!offer.purchasable) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("shop.unavailable"));
            return;
        }
        if (MarketController.instance.maximum(offer) <= 0) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("shop.insufficient", BagItemCatalog.face(offer.costItemId, 0).title));
            return;
        }
        void GlobalUI.instance.openChild(this, MarketBuyView, {
            offer,
            account: this.args,
            refreshOn: [MarketEvent.Updated],
            read: () => {
                const state = MarketModel.instance.snapshot;
                const current = state?.offers.find(row => row.productId === offer.productId);
                return state?.shelfVersion === shelfVersion && current ? {
                    offer: current,
                    maximum: MarketController.instance.maximum(current),
                    busy: MarketController.instance.busy,
                } : null;
            },
            buy: quantity => MarketController.instance.buy(shelfVersion, offer.productId, quantity),
        }).catch(() => {
            // 页面管理器统一报告打开失败，随父页取消时不弹提示。
        });
    }

    /** 显示实际次数；货架未取到或资格已过期时允许手动重试读货架。 */
    private renderRefresh(): void {
        const state = MarketModel.instance.snapshot;
        const free = state?.freeRefreshes ?? 0;
        const paid = state ? state.paidRefreshLimit - state.paidRefreshes : 0;
        const hasCost = !!state && !free && !!paid;
        const i18n = GlobalI18n.instance;
        const caption = this._refreshLabel!;
        caption.string = free ? i18n.t("market.refreshFree", free, state!.freeRefreshLimit)
            : hasCost ? i18n.t("market.refreshCost", state!.refreshCostQuantity) : i18n.t("market.refresh");
        const bounds = caption.node.getComponent(UITransform)!;
        bounds.setContentSize(hasCost ? 94 : 132, bounds.height);
        caption.node.setPosition(hasCost ? 19 : 0, caption.node.position.y, caption.node.position.z);
        this._refreshCountLabel!.string = state ? i18n.t("market.refreshUses", state.paidRefreshes, state.paidRefreshLimit) : "";
        this._refreshIcon!.node.active = hasCost;
        GlobalRes.setSprite(this._refreshIcon!.node, hasCost ? GameAssetPathUtils.item(state!.refreshCostItemId) : null);
        this._refreshButton!.interactable = !MarketController.instance.busy && (!state || !!(free || paid)
            || this.refreshDeadlineReached());
    }

    /** 展示免费刷新的剩余时长，免费或付费资格到期后只请求一次最新货架。 */
    private tick(): void {
        const state = MarketModel.instance.snapshot;
        const now = GlobalClock.instance.nowSeconds();
        const nextFree = state?.nextFreeRefreshAt ?? 0;
        if (!state || now === null || MarketController.instance.busy) {
            return;
        }
        const deadline = Math.min(nextFree || Infinity, state.nextPaidResetAt || Infinity);
        if (deadline <= now && this.checkedDeadline !== deadline) {
            this.checkedDeadline = deadline;
            MarketController.instance.reloadVisible();
        }
    }

    /** 资格到期后保留手动重试入口，避免查货架失败后按钮一直禁用。 */
    private refreshDeadlineReached(): boolean {
        const now = GlobalClock.instance.nowSeconds();
        const state = MarketModel.instance.snapshot;
        return now !== null && !!state && (state.nextPaidResetAt <= now
            || (state.nextFreeRefreshAt > 0 && state.nextFreeRefreshAt <= now));
    }

    /** 免费次数用尽时检查原价货币余额，服务端最终确定当次刷新消耗。 */
    private refreshShelf(): void {
        const state = MarketModel.instance.snapshot;
        if (!state || this.refreshDeadlineReached()) {
            MarketController.instance.reloadVisible();
            return;
        }
        if (!state.freeRefreshes && MarketController.instance.balance(state.refreshCostItemId) < state.refreshCostQuantity) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("shop.insufficient",
                BagItemCatalog.face(state.refreshCostItemId, 0).title));
            return;
        }
        MarketController.instance.refresh(state.shelfVersion);
    }
}
