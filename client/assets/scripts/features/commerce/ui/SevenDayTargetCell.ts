/** 七日目标与巨惠共用的任务格。复用奖励条，滚动复用时覆盖价格、状态和操作。 */
import { _decorator, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { RewardStripItemData } from "../../common/data/CommonComponentData";
import { RewardStrip } from "../../common/ui/RewardStrip";
import type { SevenDayTargetTaskData } from "../data/SevenDayTargetData";
import { SevenDayTargetUtils } from "../utils/SevenDayTargetUtils";

const { ccclass, property } = _decorator;

@ccclass("SevenDayTargetCell")
export class SevenDayTargetCell extends Component {
    @property(Node) private taskSkin!: Node;
    @property(Node) private dealSkin!: Node;
    @property(Label) private description!: Label;
    @property(RewardStrip) private rewards!: RewardStrip;
    @property(Node) private progress!: Node;
    @property(Sprite) private fill!: Sprite;
    @property(Label) private amount!: Label;
    @property(UIButton) private button!: UIButton;
    @property(Sprite) private face!: Sprite;
    @property(SpriteFrame) private claimFrame!: SpriteFrame;
    @property(SpriteFrame) private goFrame!: SpriteFrame;
    @property(I18nText) private caption!: I18nText;
    @property(Node) private price!: Node;
    @property(Label) private cost!: Label;
    @property(Node) private offerPreview!: Node;
    @property(Label) private lockedCost!: Label;
    @property(Node) private dot!: Node;
    private action?: () => void;
    private release?: () => void;

    protected onEnable(): void {
        this.release = this.button.onClick(() => this.action?.());
    }

    protected onDisable(): void {
        this.release?.();
        this.release = undefined;
    }

    /** 付钻巨惠仅显示价格，不提示免费红点。未满足累充条件时先提供充值入口。 */
    public show(task: SevenDayTargetTaskData, busy: boolean, action: () => void,
        inspect: (reward: RewardStripItemData) => void): void {
        this.action = action;
        const offer = task.kind === 2;
        this.taskSkin.active = !offer;
        this.dealSkin.active = offer;
        this.description.string = SevenDayTargetUtils.description(task);
        this.rewards.configure(task.rewards, inspect);
        this.progress.active = !offer || task.metric === "TOTAL_RECHARGE";
        if (this.progress.active) {
            this.amount.string = SevenDayTargetUtils.progress(task);
            this.fill.fillRange = Math.min(1, task.progress / task.target);
        }
        const claimed = task.state === "CLAIMED";
        const locked = task.state === "LOCKED";
        this.face.spriteFrame = locked ? this.goFrame : this.claimFrame;
        this.offerPreview.active = locked && task.diamondCost > 0;
        if (this.offerPreview.active) {
            this.lockedCost.string = String(task.diamondCost);
        }
        this.price.active = task.state === "CLAIMABLE" && task.diamondCost > 0;
        this.caption.node.active = !this.price.active;
        this.dot.active = offer && task.state === "CLAIMABLE" && task.diamondCost === 0;
        if (this.price.active) {
            this.cost.string = String(task.diamondCost);
        } else if (claimed) {
            this.caption.setKey("commerce.retention.claimed");
        } else if (locked) {
            this.caption.setKey(offer ? "commerce.sevenTarget.goRecharge" : "commerce.sevenTarget.go");
        } else {
            this.caption.setKey(offer ? "commerce.sevenTarget.free" : "commerce.retention.claim");
        }
        this.button.setDisabled(claimed || busy);
    }
}
