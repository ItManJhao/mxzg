/** 女神幻化任务复用格。按进度及领奖状态展示，整格点击由主窗的 SuperScroll 统一交付。 */
import { _decorator, Component, Label, Sprite } from "cc";
import { GODDESS_FASHION_RULES } from "../../../game/config/GoddessFashionRules.generated";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { GoddessFashionTask } from "../data/GoddessFashionData";
import { GoddessFashionUtils } from "../utils/GoddessFashionUtils";

const { ccclass, property } = _decorator;

@ccclass("GoddessFashionTaskCell")
export class GoddessFashionTaskCell extends Component {
    @property(I18nText) private taskName!: I18nText;
    @property(Label) private progressText!: Label;
    @property(Sprite) private progressFill!: Sprite;
    @property(Label) private reward!: Label;
    @property(I18nText) private status!: I18nText;
    @property(UIButton) private button!: UIButton;

    /** 任务描述取本服语言键，100200 采用幻境之塔目标，进度不在本地累加。 */
    public show(task: GoddessFashionTask, unlocked: boolean): void {
        const row = GODDESS_FASHION_RULES.tasks.find(item => item.taskId === task.taskId)!;
        this.taskName.setKey("goddess.fashion.task." + task.taskId);
        this.progressText.string = task.progress + " / " + task.target;
        this.progressFill.fillRange = task.progress / task.target;
        this.reward.string = String(row.rewardQuantity);
        const claimable = GoddessFashionUtils.claimable(task) && unlocked;
        const key = task.claimed ? "claimed" : !unlocked ? "locked" : claimable ? "claim" : "pending";
        this.status.setKey("goddess.fashion." + key);
        this.button.setDisabled(!claimable);
    }
}
