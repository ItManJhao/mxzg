/**
 * 勇者试炼商店弹窗。展示固定货架、真实背包试炼之血和周刷新倒计时。
 * 查看物品及购买份数使用项目通用窗口，兑换只交给试炼商店控制器。
 */
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { MarketOffer } from "../../market/data/MarketModelData";
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { TrialShopOffer } from "../../../game/protocol/Protocol";
import { BagModel } from "../../bag/BagModel";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { BagEvent } from "../../bag/utils/BagEvent";
import { MarketBuyView } from "../../market/ui/MarketBuyView";
import { TrialShopController } from "../TrialShopController";
import { TrialShopModel } from "../TrialShopModel";
import { TrialShopCell } from "./TrialShopCell";
import { TrialEvent } from "../utils/TrialEvent";

/** 试炼之血与试炼奖励走同一个背包物品配置号。 */
const CURRENCY = 901201;
const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "trial-shop",
    prefab: "bundles/module/trial/prefabs/TrialShopView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("TrialShopView")
export class TrialShopView extends BaseView<void> {
    /** 静态三列货架的整体面板，用于窄屏等比缩放。 */
    @property(UITransform) private _panel: UITransform | null = null;
    /** 货位的行列、间距和裁剪由预制体保存。 */
    @property(SuperScroll) private _products: SuperScroll | null = null;
    /** 关闭商店后返回试炼地图。 */
    @property(Button) private _close: Button | null = null;
    /** 唯一背包中的试炼之血真实余额。 */
    @property(Label) private _balance: Label | null = null;
    /** 下一次上海周一零点的倒计时。 */
    @property(Label) private _reset: Label | null = null;
    @property(CountdownLabel) private _countdown: CountdownLabel | null = null;
    /** 归零后已请求的期次，避免同一期每秒重复请求。 */
    private requestedRefresh = 0;

    /** 绑定预制体与事件，并由模块读取服务器报价。 */
    public onOpen(): void {
        if (!this._panel || !this._products || !this._close || !this._balance || !this._reset || !this._countdown) {
            throw new Error("TrialShopView.prefab 缺少试炼商店绑定");
        }
        this._products.validateBindings();
        const close = this._close.node;
        this.bindScroll(this._products, this.renderProduct);
        this.onClick(close, this.close);
        this.onEvent(TrialEvent.ShopUpdated, this.render);
        this.onEvent(BagEvent.BagUpdate, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.bindPanelScale(this._panel!, 0.96, 1);
        this.requestedRefresh = 0;
        this.schedule(this.tick, 1);
        TrialShopController.instance.setVisible(true);
        this.render();
    }

    /** 关窗释放列表、计时和可见性，已发出的兑换由模块完成。 */
    public onClose(): void {
        this.unschedule(this.tick);
        this._countdown?.stop();
        TrialShopController.instance.setVisible(false);
        if (this._products?.isValid && this._products.content?.isValid) {
            this._products.list.clear();
        }
    }

    /** 显示最新服务器货架和额度，不在运行时摆放单个货位。 */
    private render(): void {
        this._products!.list.setData(TrialShopModel.instance.snapshot?.offers ?? []);
        this.renderBalance();
        this.tick();
    }

    /** 从统一背包读余额，开关商店不触发库存查询。 */
    private renderBalance(): void {
        this._balance!.string = String(BagModel.instance.quantity(CURRENCY));
    }

    /** 展示服务端周货架的剩余总小时，到期且商店空闲时读取下一期。 */
    private tick(): void {
        const shop = TrialShopModel.instance.snapshot;
        const now = GlobalClock.instance.nowSeconds();
        if (!shop) {
            this._countdown!.stop();
            this._reset!.string = GlobalI18n.instance.t("trial.shop.refreshIn", "--:--:--");
            return;
        }
        this._countdown!.startUntil(shop.refreshAt, { formatKey: "trial.shop.refreshIn" });
        const controller = TrialShopController.instance;
        if (now !== null && now >= shop.refreshAt && !controller.busy && this.requestedRefresh !== shop.refreshAt) {
            this.requestedRefresh = shop.refreshAt;
            controller.refreshVisible();
        }
    }

    /** 绑定当前货位、报价时刻、物品详情和购买动作。 */
    private renderProduct(node: Node, row: TrialShopOffer): void {
        const state = TrialShopModel.instance.snapshot;
        const cell = node.getComponent(TrialShopCell);
        if (!state || !cell) {
            return;
        }
        const offer = this.marketOffer(row);
        cell.render(offer, TrialShopController.instance.busy, BagModel.instance.quantity(CURRENCY) >= offer.costQuantity, () => {
            void GlobalUI.instance.openChild(this, BagInfoView, {
                source: "description", face: BagItemCatalog.face(offer.itemId, offer.quantity),
            }).catch(() => { /* GlobalUI 已处理加载失败。 */ });
        }, () => this.confirm(offer, state.refreshAt));
    }

    /** 在同一周期内用最新成交数和背包余额限制可选数量。 */
    private confirm(offer: MarketOffer, refreshAt: number): void {
        if (this.maximum(offer) < 1) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("trial.shop.insufficient"));
            return;
        }
        void GlobalUI.instance.openChild(this, MarketBuyView, {
            offer,
            refreshOn: [TrialEvent.ShopUpdated],
            read: () => {
                const state = TrialShopModel.instance.snapshot;
                const current = state?.offers.find(row => row.id === offer.productId);
                const now = GlobalClock.instance.nowSeconds();
                if (!current || state?.refreshAt !== refreshAt || (now !== null && now >= refreshAt)) {
                    return null;
                }
                const quote = this.marketOffer(current);
                return { offer: quote, maximum: this.maximum(quote), busy: TrialShopController.instance.busy };
            },
            buy: count => TrialShopController.instance.buy(offer.productId, count, refreshAt),
        }).catch(() => { /* GlobalUI 已处理加载失败。 */ });
    }

    /** 将服务端单件报价投影成既有数量窗的输入格式。 */
    private marketOffer(row: TrialShopOffer): MarketOffer {
        return {
            productId: row.id,
            itemId: row.reward.itemId,
            quantity: row.reward.quantity,
            costItemId: CURRENCY,
            costQuantity: row.price,
            purchaseLimit: row.purchaseLimit,
            purchased: row.purchased,
            purchasable: true,
            discount: 0,
        };
    }

    /** 依货币余额与未用限额限制份数，零限额度按原配置表示不限购。 */
    private maximum(offer: MarketOffer): number {
        const canAfford = Math.min(0x7fffffff - offer.purchased,
            Math.floor(BagModel.instance.quantity(CURRENCY) / offer.costQuantity));
        const canBuy = offer.purchaseLimit > 0 ? offer.purchaseLimit - offer.purchased : canAfford;
        return Math.max(0, Math.min(canAfford, canBuy));
    }
}
