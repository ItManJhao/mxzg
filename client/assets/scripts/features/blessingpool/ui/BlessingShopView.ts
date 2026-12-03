/**
 * 四叶草商店100200，从控制器读取真实货架报价与背包余额。
 * 货位绑定各自货架版本，关窗清理显示期监听，由模块收取已发送操作的回执。
 */
import { PriceButton } from "../../common/ui/PriceButton";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { BlessingShopProduct } from "../data/BlessingPoolData";
import type { MarketOffer } from "../../market/data/MarketModelData";
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { MarketBuyView } from "../../market/ui/MarketBuyView";
import { BLESSING_CLOVER } from "../data/BlessingPoolData";
import { BlessingPoolController } from "../BlessingPoolController";
import { BlessingPoolModel } from "../BlessingPoolModel";
import { BlessingPoolEvent } from "../utils/BlessingPoolEvent";
import { BlessingShopCell } from "./BlessingShopCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "blessing-shop",
    prefab: "bundles/module/blessingpool/prefabs/BlessingShopView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("BlessingShopView")
export class BlessingShopView extends BaseView<void> {
    @property(UITransform) panel: UITransform | null = null;
    @property(SuperScroll) products: SuperScroll | null = null;
    @property(Button) closeButton: Button | null = null;
    @property(PriceButton) refreshButton: PriceButton | null = null;
    @property(Label) balance: Label | null = null;
    @property(Label) countdown: Label | null = null;
    @property(CountdownLabel) resetClock: CountdownLabel | null = null;

    /** 商店可见期间最多读取一次同一到期时刻的新货架。 */
    private requestedAt = 0;

    /** 读取货架并绑定三列滚动区域、货币余额和上海日界倒计时。 */
    public onOpen(): void {
        this.requestedAt = 0;
        this.products!.validateBindings();
        this.bindPanelScale(this.panel!, 0.97, 0.97);
        this.bindScroll(this.products!, this.renderProduct);
        this.onClick(this.closeButton!, this.close);
        this.onEvent(BlessingPoolEvent.Updated, this.render);
        this.onEvent(BagEvent.BagUpdate, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.schedule(this.tick, 1);
        BlessingPoolController.instance.setShopVisible(true);
        this.render();
    }

    /** 关闭后列表回调失效，报价提交仍归控制器。 */
    public onClose(): void {
        this.unschedule(this.tick);
        this.resetClock?.stop();
        if (this.products?.content?.isValid) {
            this.products.list.clear();
        }
        BlessingPoolController.instance.setShopVisible(false);
    }

    /** 直接提交当前货架版本，由服务端处理四叶草扣费与换架。 */
    private readonly refresh = (): void => {
        const shop = BlessingPoolModel.instance.shop;
        if (shop) {
            BlessingPoolController.instance.refreshShop(shop.shelfVersion);
        }
    };

    /** 将真实货架一次性交给虚拟列表。 */
    private render(): void {
        const shop = BlessingPoolModel.instance.shop;
        this.products!.list.setData(shop?.products ?? []);
        const controller = BlessingPoolController.instance;
        const itemId = shop?.currencyItemId ?? BLESSING_CLOVER;
        const cost = shop?.refreshCost ?? 50;
        const balance = controller.balance(itemId);
        const i18n = GlobalI18n.instance;
        this.balance!.string = i18n.t("blessing.shop.balance", balance);
        this.refreshButton!.configure({ kind: "currency", itemId, amount: cost,
            amountText: i18n.t("blessing.shop.refresh", cost), affordable: balance >= cost,
            disabled: !shop || controller.busy,
        }, this.refresh);
        this.tick();
    }

    /** 读取服务端下一次刷新时刻，跨日后自动获取新货架。 */
    private tick(): void {
        const shop = BlessingPoolModel.instance.shop;
        const now = GlobalClock.instance.nowSeconds();
        if (!shop) {
            this.resetClock!.stop();
            this.countdown!.string = GlobalI18n.instance.t("blessing.shop.autoRefresh", "--:--:--");
            return;
        }
        this.resetClock!.startUntil(shop.nextRefreshAt, { formatKey: "blessing.shop.autoRefresh" });
        if (now !== null && now >= shop.nextRefreshAt && !BlessingPoolController.instance.busy && this.requestedAt !== shop.nextRefreshAt) {
            this.requestedAt = shop.nextRefreshAt;
            BlessingPoolController.instance.reloadShop();
        }
    }

    /** 每个货位记住本次渲染的报价版本，购买后由控制器接纳新状态。 */
    private renderProduct(node: Node, row: BlessingShopProduct): void {
        const shop = BlessingPoolModel.instance.shop!;
        const controller = BlessingPoolController.instance;
        const face = BagItemCatalog.face(row.itemId, row.quantity);
        node.getComponent(BlessingShopCell)!.render(row, face, shop.currencyItemId,
            controller.balance(shop.currencyItemId) >= row.price, controller.busy, () => {
            void GlobalUI.instance.openChild(this, BagInfoView, { source: "description", face })
                .catch(() => { /* 框架已反馈打开失败。 */ });
        }, () => this.confirmPurchase(row, shop.shelfVersion, shop.currencyItemId));
    }

    /** 复用旧货架的购买确认交互，报价换版时撤下确认，服务端仍核验版本和扣费。 */
    private confirmPurchase(row: BlessingShopProduct, shelfVersion: number, currencyItemId: number): void {
        const controller = BlessingPoolController.instance;
        if (controller.balance(currencyItemId) < row.price) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("blessing.shop.insufficient"));
            return;
        }
        const offer: MarketOffer = {
            productId: row.productId, itemId: row.itemId, quantity: row.quantity,
            costItemId: currencyItemId, costQuantity: row.price,
            purchaseLimit: row.limit, purchased: row.bought, purchasable: true, discount: 0,
        };
        void GlobalUI.instance.openChild(this, MarketBuyView, {
            offer,
            refreshOn: [BlessingPoolEvent.Updated],
            read: () => {
                const shop = BlessingPoolModel.instance.shop;
                const current = shop?.products.find(product => product.productId === row.productId);
                if (shop?.shelfVersion !== shelfVersion || !current) {
                    return null;
                }
                const affordable = controller.balance(currencyItemId) >= current.price;
                return {
                    offer: { ...offer, purchased: current.bought },
                    maximum: affordable ? current.limit - current.bought : 0,
                    busy: controller.busy,
                };
            },
            buy: () => controller.buy(shelfVersion, row.productId),
        }).catch(() => { /* 框架已反馈打开失败。 */ });
    }
}
