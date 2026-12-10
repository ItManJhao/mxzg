/** 冒险日记期间累充奖励弹窗。显示报价币种与 7 档阈值，按档提交领取。 */
import { _decorator } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { AdventureDiaryController } from "../AdventureDiaryController";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";
import { AdventureDiaryRewardDialog } from "./AdventureDiaryRewardDialog";

const { ccclass } = _decorator;

@UIRegistry.view({
    id: "adventure-diary-recharge-rewards",
    prefab: "bundles/module/commerce/prefabs/AdventureDiaryRechargeRewardsView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("AdventureDiaryRechargeRewardsView")
export class AdventureDiaryRechargeRewardsView extends AdventureDiaryRewardDialog {
    /** 开窗时显示本期累计目标；达到未领的档位才开放领取。 */
    public onOpen(): void {
        this.openRewards(state => state.rechargeTiers, (cell, tier, state, busy) => {
            const i18n = GlobalI18n.instance;
            const amount = CommerceDisplayUtils.formatPrice(state.currency, tier.requiredMinor, i18n.locale);
            cell.show(["commerce.adventureDiary.rechargeTarget", amount], null, tier,
                state.accruedMinor >= tier.requiredMinor, busy,
                () => AdventureDiaryController.instance.claimRecharge(tier.tierId), this.inspect);
        });
    }
}
