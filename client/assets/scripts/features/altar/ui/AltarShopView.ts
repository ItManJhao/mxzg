/** 祭坛商店显示权威货架及碎片余额。固定每档单份，购买与手动补货均使用当前货架版本报价。 */
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { AltarController } from "../AltarController";
import { AltarModel } from "../AltarModel";
import { ALTAR_CURRENCY_ITEM_ID, type AltarShopArgs, type AltarShopProductData } from "../data/AltarData";
import { AltarEvent } from "../utils/AltarEvent";
import { AltarShopCell } from "./AltarShopCell";
import { AltarSourceGuideView } from "./AltarSourceGuideView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "altar-shop",
    prefab: "bundles/module/altar/prefabs/AltarShopView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("AltarShopView")
export class AltarShopView extends BaseView<AltarShopArgs> {
    @property(UITransform) private _panel!: UITransform;
    @property(SuperScroll) private _products!: SuperScroll;
    @property(Button) private _close!: Button;
    @property(Button) private _refresh!: Button;
    @property(Label) private _refreshCost!: Label;
    @property(Label) private _balance!: Label;
    @property(Label) private _status!: Label;
    private visible = false;

    /** 订阅货架与资产更新，维持独立的长驻限购状态。 */
    public onOpen(): void {
        this.visible = true;
        this.bindPanelScale(this._panel, 0.97, 0.92);
        this.bindScroll(this._products, this.renderProduct, this.confirmPurchase);
        this.onClick(this._close, this.close);
        this.onClick(this._refresh, this.confirmRefresh);
        this.onEvent(AltarEvent.Updated, this.render);
        this.render();
    }

    /** 封闭可能晚到的通用确认回调。 */
    public onClose(): void {
        this.visible = false;
    }

    /** 从最新货架与统一背包显示报价，余额不足时仍允许点击查看获取途径。 */
    private render(): void {
        const shop = AltarModel.instance.snapshot;
        const controller = AltarController.instance;
        this._products.list.setData(shop?.products ?? []);
        this._balance.string = "灵魂石碎片 " + controller.balance(shop?.currencyItemId ?? ALTAR_CURRENCY_ITEM_ID);
        this._refreshCost.string = shop ? shop.refreshCost + " 刷新" : "刷新";
        this._refresh.interactable = !!shop && !controller.busy;
        this._status.node.active = !shop;
    }

    /** 货位更新只读模型，点击回调从列表取得此刻正在显示的商品。 */
    private renderProduct(node: Node, row: AltarShopProductData): void {
        node.getComponent(AltarShopCell)!.render(row, AltarController.instance.busy);
    }

    /** 购买前确认单档报价，余额不足时转向获取途径。 */
    private confirmPurchase(row: AltarShopProductData): void {
        const shop = AltarModel.instance.snapshot;
        const controller = AltarController.instance;
        if (!shop || controller.busy || row.bought >= row.limit) {
            return;
        }
        if (controller.balance(shop.currencyItemId) < row.price) {
            this.openSource(shop.currencyItemId);
            return;
        }
        const item = BagItemCatalog.face(row.itemId, row.quantity);
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: "购买",
            message: "消耗 " + row.price + " 灵魂石碎片购买" + item.title + " ×" + row.quantity + "？",
            onConfirm: () => {
                if (this.visible) {
                    controller.buy(shop.shelfVersion, row.productId);
                }
            },
        }).catch(() => {});
    }

    /** 防误触确认付费补货。关闭商店后，已打开的确认也随父窗取消。 */
    private confirmRefresh(): void {
        const shop = AltarModel.instance.snapshot;
        const controller = AltarController.instance;
        if (!shop || controller.busy) {
            return;
        }
        if (controller.balance(shop.currencyItemId) < shop.refreshCost) {
            this.openSource(shop.currencyItemId);
            return;
        }
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: "刷新祭坛商店",
            message: "消耗 " + shop.refreshCost + " 灵魂石碎片补货并重置所有商品限购？",
            onConfirm: () => {
                if (this.visible) {
                    controller.refresh(shop.shelfVersion);
                }
            },
        }).catch(() => {});
    }

    /** 按父窗归属打开获取途径，引导返回遣散页签。 */
    private openSource(itemId: number): void {
        void GlobalUI.instance.openChild(this, AltarSourceGuideView, {
            itemId,
            onNavigate: () => {
                const onSacrifice = this.args?.onSacrifice;
                this.close();
                onSacrifice?.();
            },
        }).catch(() => {});
    }
}
