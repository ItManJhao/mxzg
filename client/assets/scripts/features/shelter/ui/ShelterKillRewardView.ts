/** 五档击杀奖励。静态奖励取 V125 同源表，能否领取以本轮击杀数与已领取集合为准。 */
import { _decorator, Button, UITransform } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ShelterDialog } from "./ShelterDialog";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { SHELTER_KILL_TIERS } from "../data/ShelterData";
import { SHELTER_KILL_PRIZES } from "../data/ShelterPrizes";
const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "shelter-kill",
    prefab: "bundles/module/shelter/prefabs/ShelterKillRewardView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ShelterKillRewardView")
export class ShelterKillRewardView extends ShelterDialog {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(I18nText) private total!: I18nText;
    @property([I18nText]) private goals: I18nText[] = [];
    @property([I18nText]) private prizes: I18nText[] = [];
    @property([I18nText]) private captions: I18nText[] = [];
    @property([UIButton]) private buttons: UIButton[] = [];

    public onOpen(): void {
        this.buttons.forEach((button, i) => this.onClick(button.node,
            () => this.controller.claimKillReward(SHELTER_KILL_TIERS[i])));
        this.showPanel(this.panel, this.closeButton, () => this.render());
    }

    private render(): void {
        const state = this.state;
        this.total.setKey("shelter.kills", state.winTimes);
        SHELTER_KILL_TIERS.forEach((kills, i) => {
            const claimed = state.claimedKillRewards.includes(kills);
            const reached = state.winTimes >= kills;
            this.goals[i].setKey("shelter.goal", kills);
            const [stones, gold] = SHELTER_KILL_PRIZES[i];
            this.prizes[2 * i].setKey("shelter.qty", stones);
            this.prizes[2 * i + 1].setKey("shelter.qty", gold);
            this.captions[i].setKey(claimed ? "shelter.claimed" : reached ? "shelter.claim" : "shelter.pending");
            this.buttons[i].setDisabled(claimed || !reached || this.controller.busy);
        });
    }
}
