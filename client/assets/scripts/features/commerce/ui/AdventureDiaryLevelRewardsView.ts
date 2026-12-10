/** 冒险日记等级奖励弹窗。读取 8 档当期配置，单独领取达到的等级奖励。 */
import { _decorator } from "cc";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { AdventureDiaryController } from "../AdventureDiaryController";
import { AdventureDiaryRewardDialog } from "./AdventureDiaryRewardDialog";

const { ccclass } = _decorator;

@UIRegistry.view({
    id: "adventure-diary-level-rewards",
    prefab: "bundles/module/commerce/prefabs/AdventureDiaryLevelRewardsView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("AdventureDiaryLevelRewardsView")
export class AdventureDiaryLevelRewardsView extends AdventureDiaryRewardDialog {
    /** 开窗时只显示本期等级和 XP 阈值，回执到达后从共享快照重新绘制。 */
    public onOpen(): void {
        this.openRewards(state => state.levelTiers, (cell, tier, state, busy) => {
            cell.show(["commerce.adventureDiary.levelTarget", tier.level],
                ["commerce.adventureDiary.xpTarget", tier.requiredXp], tier, state.xp >= tier.requiredXp, busy,
                () => AdventureDiaryController.instance.claimLevel(tier.level), this.inspect);
        });
    }
}
