/** 两列货架格。道具详情和购买分开点击，价格取本次上架时冻结的 cost。 */
import { _decorator, Component, Node } from "cc";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { ShelterOffer } from "../data/ShelterData";

const { ccclass, property } = _decorator;

@ccclass("ShelterShopCell")
export class ShelterShopCell extends Component {
    @property(UIButton) private buy!: UIButton;
    @property(UIButton) private info!: UIButton;
    @property(Node) private icon!: Node;
    @property(Node) private rim!: Node;
    @property(Node) private currency!: Node;
    @property(I18nText) private title!: I18nText;
    @property(I18nText) private quantity!: I18nText;
    @property(I18nText) private price!: I18nText;
    @property(I18nText) private discount!: I18nText;
    @property(I18nText) private status!: I18nText;
    private purchase?: () => void;
    private describe?: () => void;

    /** 滚动复用时只替换操作对象。 */
    protected onLoad(): void {
        this.buy.onClick(() => this.purchase?.());
        this.info.onClick(() => this.describe?.());
    }

    public show(offer: ShelterOffer, busy: boolean, buy: () => void, info: () => void): void {
        this.purchase = buy;
        this.describe = info;
        const item = offer.reward;
        const face = BagItemCatalog.face(item.itemId, item.quantity);
        GlobalRes.setSprite(this.rim, face.frame);
        GlobalRes.setSprite(this.icon, [face.icon, face.fallback]);
        GlobalRes.setSprite(this.currency, GameAssetPathUtils.item(900002));
        this.title.setKey("shelter.value", face.title);
        this.quantity.setKey("shelter.qty", item.quantity);
        this.price.setKey("shelter.value", offer.cost);
        this.discount.setKey("shelter.discount", GlobalI18n.instance.locale === "ja" ? 100 - offer.discount : offer.discount / 10);
        this.status.setKey(offer.purchased ? "shelter.sold" : "shelter.once");
        this.buy.setDisabled(offer.purchased || busy);
    }
}
