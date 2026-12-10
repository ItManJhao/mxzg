/** 等级与累充奖励共用的虚拟列表行。道具格展示详情，操作钮负责单档领取。 */
import { _decorator, Component } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { RewardStripItemData } from "../../common/data/CommonComponentData";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { AdventureDiaryAction } from "./AdventureDiaryAction";

const { ccclass, property } = _decorator;
type RewardText = readonly [key: string, value: string | number];

@ccclass("AdventureDiaryRewardCell")
export class AdventureDiaryRewardCell extends Component {
    @property(I18nText) private title!: I18nText;
    @property(I18nText) private detail!: I18nText;
    @property(RewardStrip) private rewards!: RewardStrip;
    @property(AdventureDiaryAction) private action!: AdventureDiaryAction;
    private claim?: () => void;
    private stop?: () => void;

    /** 覆盖复用格当前档位、奖励及领取动作。 */
    public show(title: RewardText, detail: RewardText | null, tier: { rewards: readonly RewardStripItemData[]; claimed: boolean },
        reached: boolean, busy: boolean, claim: () => void, inspect: (reward: RewardStripItemData) => void): void {
        this.title.setKey(...title);
        this.detail.node.active = detail !== null;
        if (detail) {
            this.detail.setKey(...detail);
        }
        this.rewards.configure(tier.rewards, inspect);
        this.action.show(tier.claimed ? "claimed" : reached ? "claim" : "locked", busy);
        this.claim = claim;
    }

    /** 只接收当前可见格的操作，销毁与复用可重复解除订阅。 */
    protected onEnable(): void {
        this.stop = UIButton.bind(this.action.node, () => this.claim?.());
    }

    protected onDisable(): void {
        this.stop?.();
        this.stop = undefined;
        this.claim = undefined;
    }
}
