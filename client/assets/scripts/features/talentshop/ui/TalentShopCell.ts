/** 技能店单个可复用货位。图标打开说明，卡片其余区域打开价格确认，不自行发包。 */
import { _decorator, Component, Node, Sprite } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { TalentShopItem } from "../data/TalentShopData";

const { ccclass, property } = _decorator;

@ccclass("TalentShopCell")
export class TalentShopCell extends Component {
    @property(UIButton) private buyButton!: UIButton;
    @property(UIButton) private infoButton!: UIButton;
    @property(I18nText) private nameText!: I18nText;
    @property(Sprite) private itemIcon!: Sprite;
    @property(Sprite) private quality!: Sprite;
    @property(I18nText) private quantity!: I18nText;
    @property(Sprite) private currency!: Sprite;
    @property(I18nText) private price!: I18nText;
    @property(Node) private discount!: Node;
    @property(Node) private learned!: Node;
    @property(I18nText) private limit!: I18nText;

    private describe?: () => void;
    private purchase?: () => void;

    /** 每个池节点只绑定一次，重排时点击使用最新渲染的格位。 */
    protected onLoad(): void {
        this.infoButton.onClick(() => this.describe?.());
        this.buyButton.onClick(() => this.purchase?.());
    }

    /** 同石双价独立置灰。折扣只影响角标，价格直接显示服务端实收数。 */
    public render(offer: TalentShopItem, learned: boolean, busy: boolean, describe: () => void, buy: () => void): void {
        this.describe = describe;
        this.purchase = buy;
        const face = BagItemCatalog.face(offer.itemId, offer.quantity);
        this.nameText.setKey("talentShop.value", face.title);
        GlobalRes.setSprite(this.itemIcon.node, [face.icon, face.fallback]);
        GlobalRes.setSprite(this.quality.node, face.frame);
        this.quantity.setKey("talentShop.value", offer.quantity);
        GlobalRes.setSprite(this.currency.node, GameAssetPathUtils.item(offer.price.itemId));
        this.price.setKey("talentShop.value", offer.price.quantity);
        this.discount.active = offer.discount === 80;
        this.learned.active = learned;
        if (offer.purchased) {
            this.limit.setKey("talentShop.sold");
        } else {
            this.limit.setKey("blackmarket.limit", 0, 1);
        }
        this.buyButton.setDisabled(busy || offer.purchased);
    }
}
