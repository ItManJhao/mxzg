/** 公会商店弹窗，展示服务端货架和背包公会币。兑换由 GuildController 发送并通过统一资产同步。 */
import { CurrencyBar } from "../../common/ui/CurrencyBar";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { MarketOffer } from "../../market/data/MarketModelData";
import type { GuildShopProduct } from "../data/GuildModelData";
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagModel } from "../../bag/BagModel";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { MarketBuyView } from "../../market/ui/MarketBuyView";
import { GuildController } from "../GuildController";
import { GuildModel } from "../GuildModel";
import { GuildShopCell } from "./GuildShopCell";
import { GuildEvent } from "../utils/GuildEvent";

/** 本次商店弹窗的公会，退会或切换公会后由界面关闭。 */
interface GuildShopArgs {
    readonly guildId: string;
}

/** 原 shopcontrol 中的公会币物品编号，与捐献到账同一背包余额。 */
const CURRENCY = 901301;
const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "guild-shop",
    prefab: "bundles/module/guild/prefabs/GuildShopView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GuildShopView")
export class GuildShopView extends BaseView<GuildShopArgs> {
    /** 固定商店构图的根面板，窄屏整体等比缩放。 */
    @property(UITransform) private _panel: UITransform | null = null;
    /** 商店商品用预制体三列滚动和裁剪。 */
    @property(SuperScroll) private _products: SuperScroll | null = null;
    /** 右上关闭按钮。 */
    @property(Button) private _close: Button | null = null;
    /** 当前权威背包公会币余额。 */
    @property(CurrencyBar) private _currency: CurrencyBar | null = null;
    /** 服务器周一重置时刻的倒计时，按总小时显示。 */
    @property(Label) private _reset: Label | null = null;
    @property(CountdownLabel) private _countdown: CountdownLabel | null = null;
    /** 页面在同一期自动查询一次，防止断线时每秒轰炸网络。 */
    private requestedReset = 0;

    /** 装配静态布局、货架和余额，再交控制器查询当期状态。 */
    public onOpen(args?: GuildShopArgs): void {
        super.onOpen(args);
        if (!args?.guildId || !this._panel || !this._products || !this._close || !this._currency || !this._reset || !this._countdown) {
            throw new Error("GuildShopView.prefab 缺少公会或窗口绑定");
        }
        this._products.validateBindings();
        const close = this._close.node;
        this.bindScroll(this._products, this.renderProduct);
        this.onClick(close, this.close);
        this.onEvent(GuildEvent.ShopUpdated, this.render);
        this.onEvent(GuildEvent.Updated, this.render);
        this._currency.configure([{ itemId: CURRENCY }]);
        this.bindPanelScale(this._panel!, 0.96, 1);
        this.requestedReset = 0;
        this.schedule(this.tick, 1);
        GuildController.instance.setFeatureVisible("shop", true);
        this.render();
    }

    /** 关闭后停止读货架和倒计时，已经发出的确认仍由模块处理。 */
    public onClose(): void {
        this.unschedule(this.tick);
        this._countdown?.stop();
        GuildController.instance.setFeatureVisible("shop", false);
        if (this._products?.isValid && this._products.content?.isValid) {
            this._products.list.clear();
        }
    }

    /** 公会变更后关闭旧商店，当前货架回包仅刷新可见行。 */
    private render(): void {
        if (GuildModel.instance.snapshot?.guild?.id !== this.args?.guildId) {
            this.close();
            return;
        }
        const shop = GuildModel.instance.shop;
        this._products!.list.setData(shop && shop.guildId === this.args?.guildId ? shop.products : []);
        this.tick();
    }

    /** 显示当前公会商店的周刷新倒计时，在服务端给定的上海周一零点重查货架。 */
    private tick(): void {
        const shop = GuildModel.instance.shop;
        const now = GlobalClock.instance.nowSeconds();
        if (!shop || shop.guildId !== this.args?.guildId) {
            this._countdown!.stop();
            this._reset!.string = GlobalI18n.instance.t("guild.freeRefresh", "--:--:--");
            return;
        }
        this._countdown!.startUntil(shop.resetAtSeconds, { formatKey: "guild.freeRefresh" });
        const controller = GuildController.instance;
        if (now !== null && now >= shop.resetAtSeconds && !controller.shopBusy && this.requestedReset !== shop.resetAtSeconds) {
            this.requestedReset = shop.resetAtSeconds;
            controller.refreshShop();
        }
    }

    /** 给当前可见格绑定所属周期和真实商品，支持查看原道具和打开数量窗。 */
    private renderProduct(node: Node, product: GuildShopProduct): void {
        const shop = GuildModel.instance.shop;
        const cell = node.getComponent(GuildShopCell);
        if (!shop || !cell) {
            return;
        }
        cell.render(product, GuildController.instance.shopBusy,
            () => this.describe(product), () => this.confirm(product, shop.resetAtSeconds));
    }

    /** 走已有的背包说明窗口，只描述商品配置。 */
    private describe(product: GuildShopProduct): void {
        void GlobalUI.instance.openChild(this, BagInfoView, {
            source: "description", face: BagItemCatalog.face(product.itemId, product.quantity),
        }).catch(() => { /* GlobalUI 统一展示加载失败。 */ });
    }

    /** 复用商店数量确认窗，并在同一报价期间持续校验余额与周限购。 */
    private confirm(product: GuildShopProduct, resetAtSeconds: number): void {
        const maximum = this.maximum(product);
        if (maximum < 1) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.coinLow"));
            return;
        }
        const guildId = this.args?.guildId;
        void GlobalUI.instance.openChild(this, MarketBuyView, {
            offer: this.marketOffer(product),
            refreshOn: [GuildEvent.ShopUpdated, GuildEvent.Updated],
            read: () => {
                const shop = GuildModel.instance.shop;
                const current = shop?.products.find(row => row.productId === product.productId);
                const now = GlobalClock.instance.nowSeconds();
                if (!shop || !current || shop.guildId !== guildId || shop.resetAtSeconds !== resetAtSeconds
                        || (now !== null && now >= resetAtSeconds)) {
                    return null;
                }
                return { offer: this.marketOffer(current), maximum: this.maximum(current), busy: GuildController.instance.shopBusy };
            },
            buy: count => GuildController.instance.buyShop(product.productId, count, resetAtSeconds),
        }).catch(() => { /* GlobalUI 统一展示加载失败。 */ });
    }

    /** 把公会报价交给通用数量窗，仍用相同商品和公会币配置。 */
    private marketOffer(product: GuildShopProduct): MarketOffer {
        return {
            productId: product.productId, itemId: product.itemId, quantity: product.quantity,
            costItemId: CURRENCY, costQuantity: product.cost, purchaseLimit: product.limit,
            purchased: product.purchased, purchasable: product.purchasable, discount: 0,
        };
    }

    /** 当前界面可选的份数上限，服务器仍逐笔检查。 */
    private maximum(product: GuildShopProduct): number {
        return product.purchasable ? Math.max(0, Math.min(product.limit - product.purchased,
            Math.floor(BagModel.instance.quantity(CURRENCY) / product.cost))) : 0;
    }
}
