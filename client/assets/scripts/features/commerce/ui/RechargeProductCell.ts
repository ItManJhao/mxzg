/** 显示单档充值报价，格子复用时换绑当前商品的点击意图。 */
import { _decorator, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { PriceButton } from "../../common/ui/PriceButton";
import type { CommerceProductData } from "../data/CommerceData";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";

const { ccclass, property } = _decorator;

/** 按报价 ID 绑定无字原画。新档未配美术时先显示基础晶钻。 */
const DIAMOND_ART_INDEX = new Map<string, number>([
    ["recharge_gem_1", 0],
    ["recharge_gem_2", 1],
    ["recharge_gem_3", 2],
    ["recharge_gem_4", 3],
    ["recharge_gem_5", 4],
    ["recharge_gem_6", 5],
    ["recharge_gem_7", 6],
]);

@ccclass("RechargeProductCell")
export class RechargeProductCell extends Component {
    @property(Sprite) private diamondPile!: Sprite;
    @property([SpriteFrame]) private diamondPileFrames: SpriteFrame[] = [];
    @property(Label) private diamondText!: Label;
    @property(Node) private bonusBadge!: Node;
    @property(Label) private bonusText!: Label;
    @property(Node) private priceButton!: Node;

    /** 首购角标取服务端目录，价格按钮只交付当前商品的点击意图。 */
    public render(product: CommerceProductData, disabled: boolean, checkout: () => void): void {
        const i18n = GlobalI18n.instance;
        this.diamondPile.spriteFrame = this.diamondPileFrames[DIAMOND_ART_INDEX.get(product.productId) ?? 0];
        this.diamondText.string = i18n.t("commerce.diamonds", product.baseDiamonds);
        this.bonusText.string = i18n.t("commerce.bonusDiamonds", product.firstBonusDiamonds);
        this.bonusBadge.active = product.firstBonusAvailable;
        this.priceButton.getComponent(PriceButton)!.configure({
            kind: "realMoney",
            price: CommerceDisplayUtils.formatPrice(product.currency, product.priceMinor, i18n.locale),
            disabled,
        }, checkout);
    }
}
