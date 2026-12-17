/** 秘境商城货架格。虚拟列表重绑商品，碎片头像、角标、星级和数量由公共奖励格绘制。 */
import { _decorator, Component, Label, Node } from "cc";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { RewardStrip } from "../../common/ui/RewardStrip";
import type { SecretShopOffer } from "../data/SecretShopData";

const { ccclass, property } = _decorator;

@ccclass("SecretShopCell")
export class SecretShopCell extends Component {
    @property(Node) private board!: Node;
    @property(RewardStrip) private rewards!: RewardStrip;
    @property(UIButton) private buyButton!: UIButton;
    @property(Label) private price!: Label;
    private openBuy?: () => void;
    private stop?: () => void;

    /** 每排中间格绘制整块木板，复用时图标与价格牌同步换成当前报价。 */
    public show(offer: SecretShopOffer, index: number, openBuy: () => void): void {
        this.board.active = index % 3 === 1;
        this.rewards.configure([offer], openBuy);
        this.price.string = String(offer.costQuantity);
        this.openBuy = openBuy;
    }

    /** 价格牌仅在展示期间接收点击。 */
    protected onEnable(): void {
        this.stop = this.buyButton.onClick(() => this.openBuy?.());
    }

    /** 滚动池停用本格时释放按钮监听。 */
    protected onDisable(): void {
        this.stop?.();
        this.stop = undefined;
    }
}
