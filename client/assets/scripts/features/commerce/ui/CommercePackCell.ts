/** 日、周、月礼包的复用货架格，显示真实奖励与剩余次数，并转交当前绑定的点击。 */
import { _decorator, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { RewardStripItemData } from "../../common/data/CommonComponentData";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { RewardStrip } from "../../common/ui/RewardStrip";
import type { CommercePackReward, PackOfferData, PackPeriodType } from "../data/CommercePacksData";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";

const { ccclass, property } = _decorator;
const DAILY_TITLES = [
    "commerce.packs.dailyPack.green",
    "commerce.packs.dailyPack.purple",
    "commerce.packs.dailyPack.orange",
    "commerce.packs.dailyPack.red",
];

@ccclass("CommercePackCell")
export class CommercePackCell extends Component {
    @property(Node) private dailySkin!: Node;
    @property(Node) private periodSkin!: Node;
    @property(Sprite) private dailyStripe!: Sprite;
    @property([SpriteFrame]) private dailyStripes: SpriteFrame[] = [];
    @property(Label) private dailyName!: Label;
    @property(Label) private dailyDiamondRewards!: Label;
    @property(Label) private dailyRemaining!: Label;
    @property(Label) private periodRemaining!: Label;
    @property(Label) private dailyPrice!: Label;
    @property(Label) private periodPrice!: Label;
    @property(UIButton) private dailyBuy!: UIButton;
    @property(UIButton) private periodBuy!: UIButton;
    @property(RewardStrip) private dailyRewards!: RewardStrip;
    @property(RewardStrip) private periodRewards!: RewardStrip;
    @property(Node) private monthlyBadges!: Node;
    @property(Label) private multiplier!: Label;
    @property(Label) private discount!: Label;

    private buy?: () => void;
    private stops: (() => void)[] = [];

    /** 重绑时先替换奖励与回调，再显示当前档位对应的原版卡片。 */
    public show(offer: PackOfferData, period: PackPeriodType, disabled: boolean,
        buy: () => void, openReward: (reward: CommercePackReward) => void): void {
        this.buy = buy;
        const daily = period === "DAILY";
        const monthly = period === "MONTHLY";
        this.dailySkin.active = daily;
        this.periodSkin.active = !daily;
        this.monthlyBadges.active = monthly;
        const i18n = GlobalI18n.instance;
        const remaining = daily ? this.dailyRemaining : this.periodRemaining;
        const price = daily ? this.dailyPrice : this.periodPrice;
        const button = daily ? this.dailyBuy : this.periodBuy;
        const rewards = daily ? this.dailyRewards : this.periodRewards;
        if (daily) {
            const index = offer.sortOrder - 1;
            this.dailyStripe.spriteFrame = this.dailyStripes[index];
            this.dailyName.string = i18n.t(DAILY_TITLES[index]);
            const diamonds = offer.rewards.find(reward => reward.itemId === 900002)?.quantity ?? 0;
            this.dailyDiamondRewards.node.active = diamonds > 0;
            this.dailyDiamondRewards.string = i18n.t("commerce.packs.dailyDiamondRewards", diamonds);
        }
        if (monthly) {
            this.multiplier.string = offer.bonusMultiplierText
                ? i18n.t("commerce.packs.multiplier", Number.parseFloat(offer.bonusMultiplierText)) : "";
            this.discount.string = offer.discountTag ? i18n.t("commerce.packs.deluxe") : "";
        }
        const soldOut = offer.remaining === 0;
        remaining.string = i18n.t("commerce.packs.remaining", offer.remaining);
        price.string = soldOut ? i18n.t("commerce.packs.soldOut") : i18n.t("commerce.packs.price",
            CommerceDisplayUtils.formatPrice(offer.currency, offer.priceMinor, i18n.locale));
        rewards.configure(offer.rewards, openReward, this.paintReward);
        button.setDisabled(soldOut || disabled);
    }

    /** 格上缩写大额数量，点击详情仍交付实际数量。 */
    private readonly paintReward = (node: Node, item: RewardStripItemData | null): void => {
        const view = node.getComponent(BagItemView)!;
        view.show(item, false, item ? BagItemCatalog.face(item.itemId, item.quantity) : undefined);
        if (item) {
            view.count!.string = LocalizedNumberUtils.formatCompact(item.quantity);
        }
    };

    /** 两种原皮的购买按钮在格子启用期共用一次绑定。 */
    protected onEnable(): void {
        this.stops = [this.dailyBuy, this.periodBuy].map(button => button.onClick(() => this.buy?.()));
    }

    /** 滚动池停用格子时释放按钮点击，回收后使用下次绑定的商品。 */
    protected onDisable(): void {
        for (const stop of this.stops ?? []) {
            stop();
        }
        this.stops = [];
        this.buy = undefined;
    }
}
