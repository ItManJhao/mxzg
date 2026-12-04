/** 显示单档充值报价，格子复用时换绑当前商品的点击意图。 */
import { _decorator, Component, Label, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { PriceButton } from "../../common/ui/PriceButton";
import type { CommerceProductData } from "../data/CommerceData";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";

const { ccclass, property } = _decorator;

@ccclass("RechargeProductCell")
export class RechargeProductCell extends Component {
    @property(Label) private diamondText!: Label;
    @property(Node) private bonusBadge!: Node;
    @property(Label) private bonusText!: Label;
    @property(Node) private priceButton!: Node;

    /** 首购角标取服务端目录，价格按钮只交付当前商品的点击意图。 */
    public render(product: CommerceProductData, disabled: boolean, checkout: () => void): void {
        const i18n = GlobalI18n.instance;
        this.diamondText.string = i18n.t("commerce.diamonds", product.baseDiamonds);
        this.bonusBadge.active = product.firstBonusAvailable;
        this.bonusText.string = i18n.t("commerce.firstBonus", product.firstBonusDiamonds);
        this.priceButton.getComponent(PriceButton)!.configure({
            kind: "realMoney",
            price: CommerceDisplayUtils.formatPrice(product.currency, product.priceMinor, i18n.locale),
            disabled,
        }, checkout);
    }
}
