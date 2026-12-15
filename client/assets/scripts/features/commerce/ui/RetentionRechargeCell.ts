/** 积天档位格。展示按日累计金额、真实奖励与当前可执行动作，回收时覆盖点击目标。 */
import { _decorator, Component, Node } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { RewardStripItemData } from "../../common/data/CommonComponentData";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { RetentionTierData } from "../data/RetentionData";

const { ccclass, property } = _decorator;
const ACTION_KEYS = {
    CLAIMABLE: "commerce.retention.claim",
    CLAIMED: "commerce.retention.claimed",
    MAILED: "commerce.retention.mailed",
    LOCKED: "commerce.retention.locked",
};

@ccclass("RetentionRechargeCell")
export class RetentionRechargeCell extends Component {
    @property(I18nText) private days!: I18nText;
    @property(I18nText) private paid!: I18nText;
    @property(RewardStrip) private rewards!: RewardStrip;
    @property(UIButton) private button!: UIButton;
    @property(I18nText) private label!: I18nText;
    @property(Node) private dot!: Node;
    private action?: () => void;
    private release?: () => void;

    /** 启用时仅注册一次，切换页签后继续使用当前档位。 */
    protected onEnable(): void {
        this.release = this.button.onClick(() => this.action?.());
    }

    protected onDisable(): void {
        this.release?.();
        this.release = undefined;
    }

    /** 服务器区分手领与补信，两种已到账状态均不可重复提交。 */
    public show(tier: RetentionTierData, amount: string, target: string, go: boolean, busy: boolean,
        action: () => void, inspect: (reward: RewardStripItemData) => void): void {
        this.days.setKey("commerce.retention.days", tier.tierIndex);
        this.paid.setKey("commerce.retention.paid", amount, target);
        this.rewards.configure(tier.rewards, inspect, this.paintReward);
        this.action = action;
        this.dot.active = tier.state === "CLAIMABLE";
        this.label.setKey(go ? "commerce.retention.shop" : ACTION_KEYS[tier.state]);
        this.button.setDisabled(!go && (busy || tier.state !== "CLAIMABLE"));
    }

    /** 缩写只影响数量标签，详情仍展示原始数量。 */
    private readonly paintReward = (node: Node, reward: RewardStripItemData | null): void => {
        const view = node.getComponent(BagItemView)!;
        view.show(reward, false, reward ? BagItemCatalog.face(reward.itemId, reward.quantity) : undefined);
        if (reward) {
            view.count!.string = LocalizedNumberUtils.formatCompact(reward.quantity);
        }
    };
}
