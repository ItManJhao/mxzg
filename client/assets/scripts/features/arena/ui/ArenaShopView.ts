/** 竞技商店使用周报价和权威背包余额，兑换交给 ArenaController 和原数量确认窗。 */
import type { MarketOffer } from "../../market/data/MarketModelData";
import type { ArenaShopOffer } from "../data/ArenaModelData";
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GlobalTimeUtils } from "../../../kernel/core/GlobalTimeUtils";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagModel } from "../../bag/BagModel";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { MarketBuyView } from "../../market/ui/MarketBuyView";
import { ArenaController } from "../ArenaController";
import { ArenaModel } from "../ArenaModel";
import { ArenaShopCell } from "./ArenaShopCell";
import { ArenaEvent } from "../utils/ArenaEvent";

/** 旧竞技商店的兑换币配置号。 */
const CURRENCY = 900901;
const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "arena-shop",
    prefab: "bundles/module/arena/prefabs/ArenaShopView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ArenaShopView")
export class ArenaShopView extends BaseView {
    /** 静态商店面板。 */
    @property(UITransform) private _panel: UITransform | null = null;
    /** 原通用三列商店货架。 */
    @property(SuperScroll) private _products: SuperScroll | null = null;
    /** 关闭商店并返回竞技场。 */
    @property(Button) private _close: Button | null = null;
    /** 从统一背包读取竞技积分币。 */
    @property(Label) private _balance: Label | null = null;
    /** 下一次周刷新倒计时。 */
    @property(Label) private _reset: Label | null = null;
    /** 同一期走到零时只触发一次后台读取。 */
    private requestedReset = 0;

    /** 首次打开后绑定货架、余额和期次切换。 */
    public onOpen(): void {
        if (!this._panel || !this._products || !this._close || !this._balance || !this._reset) {
            throw new Error("ArenaShopView.prefab 缺少竞技商店绑定");
        }
        this._products.validateBindings();
        const close = this._close.node;
        this.bindScroll(this._products, this.renderProduct);
        this.onClick(close, this.close);
        this.onEvent(ArenaEvent.Updated, this.render);
        this.onEvent(BagEvent.BagUpdate, this.renderBalance);
        this.bindPanelScale(this._panel!, 0.96, 0.9);
        this.requestedReset = 0;
        this.schedule(this.tick, 1);
        ArenaController.instance.openShop();
        this.render();
    }

    /** 取消本窗口计时并释放循环格。 */
    public onClose(): void {
        this.unschedule(this.tick);
        if (this._products?.content?.isValid) {
            this._products.list.clear();
        }
    }

    /** 使用本周服务端货架渲染价格和限购。 */
    private render(): void {
        this._products!.list.setData(ArenaModel.instance.shop?.offers ?? []);
        this.renderBalance();
        this.tick();
    }

    /** 更新余额，不额外请求库存。 */
    private renderBalance(): void {
        this._balance!.string = String(BagModel.instance.quantity(CURRENCY));
    }

    /** 用服务端时钟展示周刷新倒计时，未同步时显示占位，到期后查询新货架。 */
    private tick(): void {
        const shop = ArenaModel.instance.shop;
        const now = GlobalClock.instance.nowSeconds();
        if (!shop || now === null) {
            this._reset!.string = "周刷新 --:--:--";
            return;
        }
        const left = Math.max(0, shop.refreshAt - now);
        this._reset!.string = `周刷新 ${GlobalTimeUtils.formatHoursMinutesSeconds(left)}`;
        if (!left && shop.refreshAt !== this.requestedReset) {
            this.requestedReset = shop.refreshAt;
            ArenaController.instance.openShop();
        }
    }

    /** 各商品绑定原周报价、道具说明和数量窗。 */
    private renderProduct(node: Node, row: ArenaShopOffer): void {
        const shop = ArenaModel.instance.shop;
        const offer = this.toMarketOffer(row);
        if (shop) {
            node.getComponent(ArenaShopCell)?.render(offer, ArenaController.instance.busy, () => {
                void GlobalUI.instance.openChild(this, BagInfoView, {
                    source: "description", face: BagItemCatalog.face(offer.itemId, offer.quantity),
                }).catch(error => this.reportOpen(error));
            }, () => this.confirm(row.id, offer, shop.refreshAt));
        }
    }

    /** 数量窗核对同一自然周的商品、余额和购买限额。 */
    private confirm(offerId: number, offer: MarketOffer, refreshAt: number): void {
        if (this.maximum(offer) < 1) {
            GlobalUI.instance.toast("竞技币不足或已达到限购");
            return;
        }
        void GlobalUI.instance.openChild(this, MarketBuyView, {
            offer,
            refreshOn: [ArenaEvent.Updated],
            read: () => {
                const shop = ArenaModel.instance.shop;
                const now = GlobalClock.instance.nowSeconds();
                const current = shop?.offers.find(row => row.id === offerId);
                if (!current || shop?.refreshAt !== refreshAt || (now !== null && now >= refreshAt)) {
                    return null;
                }
                const quote = this.toMarketOffer(current);
                return { offer: quote, maximum: this.maximum(quote), busy: ArenaController.instance.busy };
            },
            buy: quantity => ArenaController.instance.buyOffer(offerId, quantity, refreshAt),
        }).catch(error => this.reportOpen(error));
    }

    /** 原表每个货位兑换一种物品，沿用公共的数量确认数据。 */
    private toMarketOffer(row: ArenaShopOffer): MarketOffer {
        const reward = row.rewards[0];
        return { productId: row.id, itemId: reward.itemId, quantity: reward.quantity, costItemId: CURRENCY,
            costQuantity: row.price, purchaseLimit: row.purchaseLimit, purchased: row.purchased, purchasable: true, discount: 0 };
    }

    /** 计算界面确认上限，实际扣费由服务端完成。 */
    private maximum(offer: MarketOffer): number {
        const balanceLimit = Math.floor(BagModel.instance.quantity(CURRENCY) / offer.costQuantity);
        return Math.max(0, Math.min(balanceLimit, offer.purchaseLimit > 0 ? offer.purchaseLimit - offer.purchased : balanceLimit));
    }

    /** 子窗被取消或已由框架报告时不重复提示。 */
    private reportOpen(error: unknown): void {
        if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
            GlobalUI.instance.toast("竞技商店操作窗口打开失败");
        }
    }
}
