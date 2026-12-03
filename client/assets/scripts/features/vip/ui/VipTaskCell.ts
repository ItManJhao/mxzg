/** 契约任务列表格子，展示当前任务的条件、奖励和操作，不持有角色状态。 */
import type { VipTaskDisplay } from "../data/VipViewData";
import { _decorator, Button, Component, Label, Node, RichText } from "cc";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { RewardStrip } from "../../common/ui/RewardStrip";

const { ccclass, property } = _decorator;

@ccclass("VipTaskCell")
export class VipTaskCell extends Component {
    /** 任务条件及进度，预制体在奖励格上方为两行高亮文字留出空间。 */
    @property(RichText) private title: RichText | null = null;
    /** 契约奖励沿用公共物品图、数量和预览入口。 */
    @property(RewardStrip) private rewards!: RewardStrip;
    /** 对已接通任务呈现领取或前往。 */
    @property(Button) private actionButton: Button | null = null;
    /** 受格子复用状态驱动的操作标签。 */
    @property(Label) private actionText: Label | null = null;
    /** 没有操作时显示当前真实状态。 */
    @property(Label) private status: Label | null = null;
    @property(UIStateSwitch) private actionState!: UIStateSwitch;
    /** 领取红点的可选锚点，由预制体保存位置和尺寸。 */
    @property(Node) private reminderAnchor: Node | null = null;

    /** 当前复用行的操作，重绘时更新。 */
    private runAction: (() => void) | null = null;
    private stopAction?: () => void;
    /** 当前任务是否可领取，供格子激活时恢复红点。 */
    private claimable = false;
    /** 当前格的公共红点绑定，同一行实例重复使用。 */
    private reminder: RedDotBinding | null = null;

    /** 绑定一次静态按钮。格子复用只替换数据和回调。 */
    protected onLoad(): void {
        this.stopAction = UIButton.bind(this.actionButton!.node, this.onAction, this);
    }

    /** 绘制当前任务；提交期间禁用领取按钮，缺少红点时仍可刷新任务。 */
    public render(task: VipTaskDisplay, claiming: boolean, action: () => void, reward: () => void): void {
        this.title!.string = task.description;
        this.status!.string = task.status;
        this.actionText!.string = task.actionText;
        this.actionState.setState(task.actionText ? "action" : task.status ? "status" : "quiet");
        this.actionButton!.interactable = !task.claimable || !claiming;
        this.claimable = task.claimable;
        if (this.enabled && this.node.activeInHierarchy) {
            this.refreshReminder();
        }
        this.runAction = action;
        this.rewards.configure([task.reward], reward);
    }

    /** 把当前格子的操作交回页面。 */
    private onAction(): void { this.runAction?.(); }

    /** 格子激活后按当前任务恢复提醒。 */
    protected onEnable(): void {
        this.refreshReminder();
    }

    /** 离开视口时隐藏红点，保留实例供格子复用。 */
    protected onDisable(): void {
        this.reminder?.setVisible(false);
    }

    /** 当前任务可领时按需显示公共红点。 */
    private refreshReminder(): void {
        if (this.claimable && !this.reminder && this.reminderAnchor?.isValid) {
            this.reminder = RedDotBinding.atAnchor(this.reminderAnchor);
        }
        this.reminder?.setVisible(this.claimable);
    }

    /** 销毁时只从有效节点解除监听，并释放格子图片和红点。 */
    protected onDestroy(): void {
        this.reminder?.dispose();
        this.stopAction?.();
        this.stopAction = undefined;
        this.runAction = null;
    }
}
