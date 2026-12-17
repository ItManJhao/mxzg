/** 秘境商城货位打开的购买窗。只保存本次份数，余额读背包，购买及到账由控制器和全局奖励通道处理。 */
import { _decorator, Button, Color, Label, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagModel } from "../../bag/BagModel";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { SecretShopBuyArgs } from "../data/SecretShopData";
import { SecretShopController } from "../SecretShopController";
import { SecretShopEvent } from "../utils/SecretShopEvent";

const { ccclass, property } = _decorator;
const ink = new Color(79, 42, 26);
const warning = new Color(176, 42, 28);

@UIRegistry.view({
    id: "secret-shop-buy",
    prefab: "bundles/module/commerce/prefabs/SecretShopBuyView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("SecretShopBuyView")
export class SecretShopBuyView extends BaseView<SecretShopBuyArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(BagItemView) private item!: BagItemView;
    @property(Label) private itemName!: Label;
    @property(Label) private ownedShards!: Label;
    @property(UIButton) private minusButton!: UIButton;
    @property(UIButton) private plusButton!: UIButton;
    @property(UIButton) private maxButton!: UIButton;
    @property(Label) private countLabel!: Label;
    @property(Label) private totalLabel!: Label;
    @property(Label) private costLabel!: Label;
    @property(Label) private balanceLabel!: Label;
    @property(Node) private insufficient!: Node;
    @property(Label) private available!: Label;
    @property(UIButton) private confirmButton!: UIButton;

    private opened = false;
    private count = 1;

    /** 单实例重开仅替换商品及份数，本次显示期的按钮和刷新监听复用至关窗。 */
    public onOpen(args: SecretShopBuyArgs): void {
        super.onOpen(args);
        if (!this.opened) {
            this.opened = true;
            this.bindPanelScale(this.panel, 0.97, 0.91);
            this.onClick(this.closeButton, this.close);
            this.onClick(this.item.button!, this.inspect);
            this.onClick(this.minusButton.node, () => this.step(this.count - 1));
            this.onClick(this.plusButton.node, () => this.step(this.count + 1));
            this.onClick(this.maxButton.node, () => this.step(this.maxQty));
            this.onClick(this.confirmButton.node, this.confirm);
            const refresh = this.createRefreshListener(this.render);
            this.onEvent(BagEvent.BagUpdate, refresh);
            this.onEvent(SecretShopEvent.Changed, refresh);
            this.onEvent(SecretShopEvent.BuyCompleted, productId => {
                if (productId === this.args!.offer.productId) {
                    this.close();
                }
            });
            this.ownListener(GlobalI18n.instance.subscribe(() => {
                this.renderItem();
                refresh();
            }));
        }
        this.renderItem();
        this.step(1);
    }

    /** 基类释放本窗订阅，已提交的订单仍由角色会话接收。 */
    public onClose(): void {
        this.opened = false;
    }

    private get maxQty(): number {
        const offer = this.args!.offer;
        return Math.min(999, Math.floor(BagModel.instance.quantity(offer.costItemId) / offer.costQuantity));
    }

    /** 份数变化只改总计，避免反复加载同一个碎片头像。 */
    private renderItem(): void {
        const { offer } = this.args!;
        const face = BagItemCatalog.face(offer.itemId, offer.quantity);
        this.item.show(offer, false, face);
        this.itemName.string = GlobalI18n.instance.t("commerce.secretShop.buy.item", face.title, offer.quantity);
    }

    private inspect(): void {
        const { offer, openItemInfo } = this.args!;
        openItemInfo(this, offer.itemId, offer.quantity);
    }

    private step(count: number): void {
        this.count = count;
        this.render();
    }

    /** 余额下降时收缩至可购买上限。买不起一份仍展示单份报价并禁用提交。 */
    private render(): void {
        const { offer } = this.args!;
        const max = this.maxQty;
        const bag = BagModel.instance;
        const i18n = GlobalI18n.instance;
        this.count = Math.max(1, Math.min(this.count, max));
        this.ownedShards.string = i18n.t("commerce.secretShop.buy.shards", bag.quantity(offer.itemId));
        this.countLabel.string = String(this.count);
        this.totalLabel.string = String(offer.quantity * this.count);
        this.costLabel.string = String(offer.costQuantity * this.count);
        this.balanceLabel.string = String(bag.quantity(offer.costItemId));
        this.balanceLabel.color = max ? ink : warning;
        this.insufficient.active = max === 0;
        this.available.node.active = max > 0;
        this.available.string = i18n.t("commerce.secretShop.buy.available", max);

        const busy = SecretShopController.instance.busy;
        this.minusButton.setDisabled(busy || this.count <= 1);
        this.plusButton.setDisabled(busy || this.count >= max);
        this.maxButton.setDisabled(busy || this.count >= max);
        this.confirmButton.setDisabled(busy || max === 0);
    }

    /** 提交前按最新背包检查当前份数，余额更新时不擅自改为另一份数下单。 */
    private confirm(): void {
        const shop = SecretShopController.instance;
        if (this.opened && !shop.busy && this.count <= this.maxQty) {
            shop.buy(this.args!.offer.productId, this.count);
        }
    }
}
