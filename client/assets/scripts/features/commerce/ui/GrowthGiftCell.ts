/** 成长礼包滚动格。复用奖励条显示原始顺序，展示门槛、钻价及本档唯一可用操作。 */
import { _decorator, Component, Label, Node } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { GrowthGiftItem, GrowthGiftTierState } from "../data/GrowthGiftData";
import { GrowthGiftUtils } from "../utils/GrowthGiftUtils";

const { ccclass, property } = _decorator;

@ccclass("GrowthGiftCell")
export class GrowthGiftCell extends Component {
    @property(I18nText) private threshold!: I18nText;
    @property(I18nText) private progress!: I18nText;
    @property(RewardStrip) private rewards!: RewardStrip;
    @property(Node) private price!: Node;
    @property(Label) private cost!: Label;
    @property(UIButton) private button!: UIButton;
    @property(I18nText) private actionLabel!: I18nText;
    @property(Node) private purchased!: Node;
    private action?: () => void;
    private stop?: () => void;

    /** 复用格只绑定一次点击，滚出视口时释放。 */
    protected onEnable(): void {
        this.stop = this.button.onClick(() => this.action?.());
    }

    protected onDisable(): void {
        this.stop?.();
        this.stop = undefined;
    }

    /** 同一物品可占多个奖励格，按回包逐格预览，已购档隐藏钻价和购买入口。 */
    public show(tier: GrowthGiftTierState, total: string, busy: boolean,
        action: () => void, inspect: (item: GrowthGiftItem) => void): void {
        const target = GrowthGiftUtils.money(tier.needRecharge);
        this.threshold.setKey("commerce.growthGift.total", target);
        this.progress.setKey("commerce.growthGift.progress", total, target);
        this.rewards.configure(tier.rewards, inspect, this.paintReward);
        this.purchased.active = tier.purchased;
        this.price.active = !tier.purchased;
        this.button.node.active = !tier.purchased;
        this.cost.string = String(tier.costDiamonds);
        this.actionLabel.setKey(tier.unlocked ? "commerce.growthGift.buy" : "commerce.growthGift.recharge");
        this.button.setDisabled(tier.unlocked && busy);
        this.action = tier.purchased ? undefined : action;
    }

    /** 数量仅在格内缩写，详情仍接收完整奖励数量。 */
    private readonly paintReward = (node: Node, item: GrowthGiftItem | null): void => {
        const view = node.getComponent(BagItemView)!;
        view.show(item, false, item ? BagItemCatalog.face(item.itemId, item.quantity) : undefined);
        if (item) {
            view.count!.string = LocalizedNumberUtils.formatCompact(item.quantity);
        }
    };
}
