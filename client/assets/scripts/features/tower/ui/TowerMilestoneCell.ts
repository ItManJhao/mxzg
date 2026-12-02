/** 幻境之塔通关奖励格子：显示逐档进度、奖品及可用操作，虚拟复用时替换奖品和点击目标。 */
import type { TowerMilestone, TowerReward } from "../data/TowerModelData";
import { _decorator, Button, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";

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
    /** 当前档位的前往、领取或已领按钮。 */
    @property(Button) private actionButton: Button | null = null;
    /** 与当前档位状态对应的按钮文案。 */
    @property(Label) private actionLabel: Label | null = null;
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

    /** 只绑定一次按钮，随后由列表设置当前档位。 */
    protected onLoad(): void {
        this.actionButton!.node.on(Button.EventType.CLICK, this.onAction, this);
        for (const button of this.rewardButtons) {
            button.node.on(Button.EventType.CLICK, this.onReward, this);
        }
    }

    /** 按真实进度绘制档位和操作状态，从配置读取奖品并收回复用的空槽。 */
    public render(row: TowerMilestone, highest: number, busy: boolean, canJump: boolean, act: () => void,
                  preview: (reward: TowerReward) => void): void {
        this.title!.string = `通关第 ${row.floor} 层（${Math.min(highest, row.floor)}/${row.floor}）`;
        const reached = highest >= row.floor;
        const enabled = !row.claimed && !busy && (reached || canJump);
        this.actionLabel!.string = row.claimed ? "已领取" : reached ? "领取" : canJump ? "前往" : "未达成";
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

        for (const [index, button] of this.rewardButtons.entries()) {
            const reward = row.rewards[index];
            const face = reward ? BagItemCatalog.face(reward.itemId, reward.quantity) : null;
            button.node.active = !!reward;
            GlobalRes.setSprite(this.rewardFrames[index], face?.frame ?? null);
            GlobalRes.setSprite(this.rewardIcons[index], face ? [face.icon, face.fallback] : null);
            this.quantities[index].string = reward ? String(reward.quantity) : "";
        }
    }

    /** 点击只触发当前绑定且仍可用的档位操作。 */
    private onAction(): void {
        this.action?.();
    }

    /** 将按钮对应的当前奖品交给奖励窗打开描述。 */
    private onReward(button: Button): void {
        this.preview?.(this.rewardButtons.indexOf(button));
    }

    /** 父节点销毁时只从有效按钮解除监听。 */
    protected onDestroy(): void {
        const action = this.actionButton?.node;
        if (action?.isValid) {
            action.off(Button.EventType.CLICK, this.onAction, this);
        }
        for (const button of this.rewardButtons) {
            const node = button?.node;
            if (node?.isValid) {
                node.off(Button.EventType.CLICK, this.onReward, this);
            }
        }
        this.action = null;
        this.preview = null;
    }
}
