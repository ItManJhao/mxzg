/** 任务虚拟列表行。从权威进度派生领取、前往与完成态，复用格子时覆盖动作。 */
import { _decorator, Button, Component, Label, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { HeroPassTaskData } from "../data/HeroPassData";
import { HeroPassModel } from "../HeroPassModel";
import { HeroPassDisplayUtils as Display } from "../utils/HeroPassDisplayUtils";

const { ccclass, property } = _decorator;

@ccclass("HeroPassTaskCell")
export class HeroPassTaskCell extends Component {
    @property(Label) private xp!: Label;
    @property(Label) private progress!: Label;
    @property(Label) private description!: Label;
    @property(Node) private claimButton!: Node;
    @property(Node) private goButton!: Node;
    @property(Node) private claimedState!: Node;
    @property(Node) private claimDot!: Node;
    private claim?: () => void;
    private go?: () => void;
    private subscriptions?: (() => void)[];

    /** 领取状态变化只刷新当前格子，输入被列表滑动消费时不会误点动作按钮。 */
    public show(task: HeroPassTaskData, busy: boolean, claim: () => void, go: () => void): void {
        const i18n = GlobalI18n.instance;
        const claimable = HeroPassModel.instance.canClaim(task);
        this.xp.string = String(task.xp);
        this.progress.string = i18n.t("commerce.heroPass.taskProgress", LocalizedNumberUtils.formatCompact(task.progress),
            LocalizedNumberUtils.formatCompact(task.goal));
        this.description.string = Display.description(task);
        this.claimButton.active = claimable;
        this.claimButton.getComponent(Button)!.interactable = claimable && !busy;
        this.goButton.active = !task.claimed && !claimable;
        this.claimedState.active = task.claimed;
        this.claimDot.active = claimable;
        this.claim = claim;
        this.go = go;
    }

    protected onEnable(): void {
        this.subscriptions = [
            UIButton.bind(this.claimButton, () => this.claim?.()),
            UIButton.bind(this.goButton, () => this.go?.()),
        ];
    }

    protected onDisable(): void {
        this.subscriptions?.forEach(stop => stop());
        this.subscriptions = undefined;
        this.claim = undefined;
        this.go = undefined;
    }
}
