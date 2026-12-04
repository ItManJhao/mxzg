/** 幻境之塔通关奖励格子：显示逐档进度、奖品及可用操作，虚拟复用时替换奖品和点击目标。 */
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { TowerMilestone, TowerReward } from "../data/TowerModelData";
import { _decorator, Button, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { RewardStrip } from "../../common/ui/RewardStrip";

const { ccclass, property } = _decorator;

@ccclass("TowerMilestoneCell")
export class TowerMilestoneCell extends Component {
    /** 当前楼层档及已达进度。 */
    @property(Label) private title: Label | null = null;
    /** 当前模板为每件奖品绑定按钮、品质框、图标与数量。 */
    @property([Button]) private rewardButtons: Button[] = [];
    /** 按奖品位置显示原品级背景。 */
    @property([Node]) private rewardFrames: Node[] = [];
    /** 按奖品位置显示物品图标。 */
    @property([Node]) private rewardIcons: Node[] = [];
    /** 按奖品位置显示待领数量。 */
    @property([Label]) private quantities: Label[] = [];
    /** 保留原来两格奖品位置，由公共奖励条管理显示。 */
    @property(RewardStrip) private rewards!: RewardStrip;
    /** 当前档位的前往、领取或已领按钮。 */
    @property(Button) private actionButton: Button | null = null;
    /** 与当前档位状态对应的按钮文案。 */
    @property(UIStateSwitch) private actionStates!: UIStateSwitch;
    /** 跟随当前操作切换按钮底图和灰态。 */
    @property(Sprite) private actionBackground: Sprite | null = null;
    /** 可领取状态下使用的橙色按钮底图。 */
    @property(SpriteFrame) private claimFrame: SpriteFrame | null = null;
    /** 未达成且可前往时使用的绿色按钮底图。 */
    @property(SpriteFrame) private jumpFrame: SpriteFrame | null = null;

    /** 格子当前绑定的点击回调，重绘时用新的档位数据覆盖。 */
    private action: (() => void) | null = null;
    /** 本次绑定的奖品及其详情回调，离开格子时释放。 */
    private preview: ((slot: number) => void) | null = null;
    private stops: (() => void)[] = [];

    /** 只绑定一次按钮，随后由列表设置当前档位。 */
    protected onLoad(): void {
        this.stops = [UIButton.bind(this.actionButton!.node, () => this.action?.()),
            ...this.rewardButtons.map((button, index) => UIButton.bind(button.node, () => this.preview?.(index)))];
    }

    /** 按真实进度绘制档位和操作状态，从配置读取奖品并收回复用的空槽。 */
    public render(row: TowerMilestone, highest: number, busy: boolean, canJump: boolean, act: () => void,
                  preview: (reward: TowerReward) => void): void {
        this.title!.string = GlobalI18n.instance.t("tower.milestoneProgress", row.floor, Math.min(highest, row.floor), row.floor);
        const reached = highest >= row.floor;
        const enabled = !row.claimed && !busy && (reached || canJump);
        this.actionStates.setState(row.claimed ? "claimed" : reached ? "claimable" : canJump ? "jump" : "locked");
        this.actionBackground!.spriteFrame = reached ? this.claimFrame : this.jumpFrame;
        this.actionBackground!.grayscale = row.claimed || (!reached && !canJump);
        this.actionButton!.interactable = enabled;
        this.action = enabled ? act : null;
        this.preview = slot => {
            const reward = row.rewards[slot];
            if (reward) {
                preview(reward);
            }
        };

        this.rewards.configure(row.rewards, undefined, (node, reward) => {
            const index = this.rewardButtons.findIndex(button => button.node === node);
            const face = reward ? BagItemCatalog.face(reward.itemId, reward.quantity) : null;
            GlobalRes.setSprite(this.rewardFrames[index], face?.frame ?? null);
            GlobalRes.setSprite(this.rewardIcons[index], face ? [face.icon, face.fallback] : null);
            this.quantities[index].string = reward ? LocalizedNumberUtils.formatCompact(reward.quantity) : "";
        });
    }

    /** 父节点销毁时只从有效按钮解除监听。 */
    protected onDestroy(): void {
        this.stops?.forEach(stop => stop());
        this.action = null;
        this.preview = null;
    }
}
