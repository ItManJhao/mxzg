/** 章节星箱的本章进度与奖励详情。只按服务端的领取记录切换按钮状态。 */
import { _decorator, Button, Sprite } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import type { RuinsChest } from "../data/RuinsData";
import { RuinsRulesUtils as Rules } from "../utils/RuinsRulesUtils";
import { RuinsItemSlot } from "./RuinsItemSlot";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RuinsDialog } from "./RuinsDialog";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "ruins-chest",
    prefab: "bundles/module/ruins/prefabs/RuinsChestView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("RuinsChestView")
export class RuinsChestView extends RuinsDialog<RuinsChest> {
    @property(I18nText) private status!: I18nText;
    @property([RuinsItemSlot]) private rewards: RuinsItemSlot[] = [];
    @property(Button) private claim!: Button;
    @property(Sprite) private claimFrame!: Sprite;
    @property(I18nText) private claimLabel!: I18nText;

    /** 可提前查看未解锁奖励，领取必须由服务器确认。 */
    public onOpen(chest: RuinsChest): void {
        this.rewards.forEach((slot, i) => {
            slot.show(chest.rewards[i]);
            this.onClick(slot.node, () => slot.inspect(this));
        });
        this.onClick(this.claim, () => {
            if (!this.controller.busy && this.claim.interactable) {
                this.close();
                this.controller.claim(chest.rewardId);
            }
        });
        this.showPanel(() => {
            const state = this.controller.state;
            if (!state) {
                this.close();
                return;
            }
            const stars = state.levels.reduce((sum, level) =>
                Rules.mission(level.missionId).chapter === chest.chapter ? sum + level.bestTargets.length : sum, 0);
            const claimed = state.claimedRewardIds.includes(chest.rewardId);
            this.status.setKey("ruins.chestProgress", stars, chest.needStar);
            this.claim.interactable = !claimed && stars >= chest.needStar;
            this.claimFrame.grayscale = !this.claim.interactable;
            this.claimLabel.setKey(claimed ? "ruins.claimed" : stars >= chest.needStar ? "ruins.claim" : "ruins.notEnough");
        });
    }
}
