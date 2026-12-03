/** 商店通用货架格。绘制服务器报价，商品说明与购买按钮各自交回所属页面。 */
import type { MarketOffer } from "../data/MarketModelData";
import { _decorator, Button, Component, Label, Node, Sprite } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { PriceButton } from "../../common/ui/PriceButton";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";

const { ccclass, property } = _decorator;

@ccclass("MarketItemCell")
export class MarketItemCell extends Component {
    /** 本格商品图片。 */
    @property(Sprite) private _itemIcon: Sprite | null = null;
    /** 物品配置里的品质底框。 */
    @property(Sprite) private _qualityFrame: Sprite | null = null;
    /** 每次购买发放的件数。 */
    @property(Label) private _quantityLabel: Label | null = null;
    /** 价格对应的货币图片。 */
    @property(Sprite) private _currencyIcon: Sprite | null = null;
    /** 直接显示服务器单次价格。 */
    @property(Label) private _priceLabel: Label | null = null;
    /** 配置折扣标签，无折扣时隐藏。 */
    @property(Label) private _discountLabel: Label | null = null;
    /** 已达限购时覆盖货架格。 */
    @property(Node) private _soldOut: Node | null = null;
    /** 商品图标事件，仅打开物品说明。 */
    @property(Button) private _itemButton: Button | null = null;
    /** 价台事件，仅打开当前商品的购买窗口。 */
    @property(Button) private _buyButton: Button | null = null;
    /** 神装商店等需要标题的格子绑定商品名称，普通市场沿用仅图标样式。 */
    @property(Label) private _nameLabel: Label | null = null;
    /** 需要显示每日限购进度的货架绑定此标签，不限购商品留空。 */
    @property(Label) private _limitLabel: Label | null = null;
    /** 当前复用格的说明操作，换绑时更新。 */
    private describe: (() => void) | null = null;
    /** 当前复用格的购买操作，换绑时更新。 */
    private buy: (() => void) | null = null;
    private stopDescription?: () => void;
    private stopPurchase?: () => void;

    /** 对两个静态按钮各登记一次，复用格不创建额外监听。 */
    protected onLoad(): void {
        this.stopDescription = UIButton.bind(this._itemButton!.node, this.openDescription, this);
        if (!this._buyButton!.node.getComponent(PriceButton)) {
            this.stopPurchase = UIButton.bind(this._buyButton!.node, this.openBuy, this);
        }
    }

    /** 列表回收不发生析构；节点销毁时解除最终绑定。 */
    protected onDestroy(): void {
        this.stopDescription?.();
        this.stopPurchase?.();
        this.describe = null;
        this.buy = null;
    }

    /** 按配置名单绘制图片、折扣与售罄外观，并更新交互映射。 */
    public render(offer: MarketOffer, busy: boolean, describe: () => void, buy: () => void, affordable = true): void {
        this.describe = describe;
        this.buy = buy;
        const face = BagItemCatalog.face(offer.itemId, offer.quantity);
        GlobalRes.setSprite(this._itemIcon!.node, [face.icon, face.fallback]);
        GlobalRes.setSprite(this._qualityFrame!.node, face.frame);
        this._quantityLabel!.string = String(offer.quantity);
        const i18n = GlobalI18n.instance;
        if (this._nameLabel) {
            this._nameLabel.string = face.title;
        }
        if (this._limitLabel) {
            this._limitLabel.string = offer.purchaseLimit > 0
                ? i18n.t("shop.quantity.bought", offer.purchased, offer.purchaseLimit) : "";
        }
        this._discountLabel!.node.parent!.active = offer.discount > 0 && offer.discount < 100;
        this._discountLabel!.string = i18n.t("shop.discount", 100 - offer.discount);
        const soldOut = offer.purchaseLimit > 0 && offer.purchased >= offer.purchaseLimit;
        this._soldOut!.active = soldOut;
        this._itemIcon!.grayscale = soldOut;
        this._qualityFrame!.grayscale = soldOut;
        const price = this._buyButton!.node.getComponent(PriceButton);
        if (price) {
            price.configure(soldOut ? { kind: "done", textKey: "shop.soldOut" } : {
                kind: "currency", itemId: offer.costItemId, amount: offer.costQuantity,
                amountText: LocalizedNumberUtils.formatCompact(offer.costQuantity), affordable, disabled: busy,
            }, buy);
        } else {
            // 神装货架继续使用自己的原价签布局。
            GlobalRes.setSprite(this._currencyIcon!.node, GameAssetPathUtils.item(offer.costItemId));
            this._priceLabel!.string = LocalizedNumberUtils.formatCompact(offer.costQuantity);
            this._buyButton!.interactable = !busy && !soldOut;
        }
    }

    /** 将商品说明交给页面，由页面管理子窗口生命周期。 */
    private openDescription(): void {
        this.describe?.();
    }

    /** 将价台点击交给页面，格子本身不发送购买。 */
    private openBuy(): void {
        this.buy?.();
    }
}
