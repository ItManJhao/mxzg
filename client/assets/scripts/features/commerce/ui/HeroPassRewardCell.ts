/** 战令虚拟列表行。奖励格沿用公共 RewardStrip，回收时覆盖上一行的动作。 */
import { _decorator, Component, Label, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { RewardStrip } from "../../common/ui/RewardStrip";
import type { HeroPassRewardData, HeroPassTierData, HeroPassTrack } from "../data/HeroPassData";

const { ccclass, property } = _decorator;

@ccclass("HeroPassRewardCell")
export class HeroPassRewardCell extends Component {
    @property(Label) private level!: Label;
    @property(RewardStrip) private freeRewards!: RewardStrip;
    @property(RewardStrip) private premiumRewards!: RewardStrip;
    @property(Node) private freeClaimed!: Node;
    @property(Node) private premiumClaimed!: Node;
    @property(Node) private freeClaimable!: Node;
    @property(Node) private premiumClaimable!: Node;

    /** 当前可领的格直接领该档，否则只看道具详情。 */
    public show(tier: HeroPassTierData, currentLevel: number, premium: boolean, busy: boolean,
                claim: (track: HeroPassTrack) => void, inspect: (reward: HeroPassRewardData) => void): void {
        this.level.string = GlobalI18n.instance.t("commerce.heroPass.levelBadge", tier.level);
        const reached = tier.level <= currentLevel;
        const claimFree = reached && !tier.freeClaimed && tier.freeRewards.length > 0;
        const claimPremium = reached && premium && !tier.premiumClaimed && tier.premiumRewards.length > 0;
        this.freeClaimed.active = tier.freeClaimed;
        this.premiumClaimed.active = tier.premiumClaimed;
        this.freeClaimable.active = claimFree;
        this.premiumClaimable.active = claimPremium;
        this.freeRewards.configure(tier.freeRewards, reward => {
            if (claimFree && !busy) {
                claim("FREE");
            } else {
                inspect(reward);
            }
        });
        this.premiumRewards.configure(tier.premiumRewards, reward => {
            if (claimPremium && !busy) {
                claim("PREMIUM");
            } else {
                inspect(reward);
            }
        });
    }
}
