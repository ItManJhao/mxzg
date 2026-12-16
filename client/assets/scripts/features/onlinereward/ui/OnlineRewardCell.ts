/** 固定奖励格只绘制奖励内容和领取状态，点击意图由弹窗按最新档位处理。 */
import { _decorator, Button, Component, Label, Node, Sprite } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import type { OnlineRewardAction, OnlineRewardTierData } from "../data/OnlineRewardData";

const { ccclass, property } = _decorator;
const actionText = {
    normal: "onlineReward.ready",
    double: "onlineReward.double",
    guide: "onlineReward.guide",
    claimed: "onlineReward.claimed",
};

@ccclass("OnlineRewardCell")
export class OnlineRewardCell extends Component {
    @property(Button) button!: Button;
    @property(Sprite) private frame!: Sprite;
    @property(Sprite) private icon!: Sprite;
    @property(Node) private heroBadge!: Node;
    @property(Label) private amount!: Label;
    @property(Node) private glow!: Node;
    @property(Node) private shade!: Node;
    @property(I18nText) private caption!: I18nText;

    private action?: OnlineRewardAction;

    /** 整英雄使用模板头像与独立四星角标，普通道具沿用背包品质框。 */
    public setReward(tier: OnlineRewardTierData): void {
        const hero = HeroCatalog.find(tier.rewardItemId);
        const item = BagItemCatalog.face(tier.rewardItemId, tier.rewardCount);
        this.heroBadge.active = !!hero;
        this.amount.node.active = !hero;
        this.frame.node.active = !hero;
        if (!hero) {
            GlobalRes.setSprite(this.frame.node, item.frame);
            this.amount.string = LocalizedNumberUtils.formatCompact(tier.rewardCount);
        }
        GlobalRes.setSprite(this.icon.node, hero?.icon ?? item.icon);
    }

    /** 已领格禁用，未持卡的二领格仍可查看门槛。 */
    public show(action: OnlineRewardAction): void {
        if (this.action === action) {
            return;
        }
        this.action = action;
        this.button.interactable = action !== "claimed";
        this.glow.active = action === "normal" || action === "double";
        this.shade.active = action === "claimed" || action === "guide";
        this.caption.node.active = action !== "waiting";
        if (action !== "waiting") {
            this.caption.setKey(actionText[action]);
        }
    }
}
