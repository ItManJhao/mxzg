/** 每日任务的虚拟列表行。复用时覆盖描述、进度、经验和当前点击动作。 */
import { _decorator, Component, Label } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { AdventureDiaryTaskData } from "../data/AdventureDiaryData";
import { AdventureDiaryDisplayUtils } from "../utils/AdventureDiaryDisplayUtils";
import { AdventureDiaryAction } from "./AdventureDiaryAction";

const { ccclass, property } = _decorator;

@ccclass("AdventureDiaryTaskCell")
export class AdventureDiaryTaskCell extends Component {
    @property(Label) private xp!: Label;
    @property(I18nText) private description!: I18nText;
    @property(I18nText) private progress!: I18nText;
    @property(AdventureDiaryAction) private action!: AdventureDiaryAction;
    private click?: () => void;
    private stop?: () => void;

    /** 领取交给日记控制器，前往由主面板调用宿主导航。 */
    public show(task: AdventureDiaryTaskData, claimable: boolean, busy: boolean, click: () => void): void {
        this.xp.string = String(task.xp);
        const { key, values } = AdventureDiaryDisplayUtils.taskCopy(task);
        this.description.setKey(key, ...values);
        this.progress.setKey("commerce.adventureDiary.taskProgress",
            LocalizedNumberUtils.formatCompact(task.progress), LocalizedNumberUtils.formatCompact(task.goal));
        this.action.show(task.claimed ? "claimed" : claimable ? "claim" : "go", busy);
        this.click = click;
    }

    /** 按钮订阅仅随当前显示的虚拟格存在。 */
    protected onEnable(): void {
        this.stop = UIButton.bind(this.action.node, () => this.click?.());
    }

    protected onDisable(): void {
        this.stop?.();
        this.stop = undefined;
        this.click = undefined;
    }
}
