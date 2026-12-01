/**
 * 幻境之塔楼层详情。用当前塔状态展示守军、战力与首通奖励，再将挑战交给塔主页出阵。
 * 页内展示的楼层编号在打开时固定，体力或资格变化时重新读取服务端状态。
 */
import { _decorator, Button, Label, Sprite, UITransform } from "cc";
import { ResManager } from "../../../framework/assets/ResManager";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { BaseView } from "../../../framework/ui/BaseView";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIManager } from "../../../framework/ui/UIManager";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { UiKitUtils } from "../../../framework/ui/UiKitUtils";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { TowerController } from "../TowerController";
import { TowerModel, type TowerFloor, type TowerReward } from "../TowerModel";

const { ccclass, property } = _decorator;

/** 楼层详情由塔主页提供楼层和继续出阵的操作。 */
export interface TowerFloorDetailArgs {
    /** 本次打开对应的楼层，后续从 Model 读取当前进度。 */
    readonly floor: TowerFloor;
    /** 主页判断本层仍可挑战，点击出阵前再次核对。 */
    readonly canChallenge: () => boolean;
    /** 关闭详情后转给主页打开塔专用布阵。 */
    readonly challenge: () => void;
}

@UIRegistry.view({
    id: "tower-floor-detail",
    prefab: "bundles/module/tower/prefabs/TowerFloorDetailView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("TowerFloorDetailView")
export class TowerFloorDetailView extends BaseView<TowerFloorDetailArgs> {
    /** 纸面整体随可用视口缩放。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 关闭详情并留在当前塔页。 */
    @property(Button) private closeButton: Button | null = null;
    /** 当前预览楼层。 */
    @property(Label) private titleLabel: Label | null = null;
    /** 策划配置中的推荐战力。 */
    @property(Label) private powerLabel: Label | null = null;
    /** 守军头像用卡片中的固定六个展示槽。 */
    @property([Sprite]) private enemyIcons: Sprite[] = [];
    /** 同一顺序的守军等级与名称。 */
    @property([Label]) private enemyLabels: Label[] = [];
    /** 奖励图标槽点击后打开已有物品说明。 */
    @property([Button]) private rewardButtons: Button[] = [];
    /** 奖励品质边框由已有物品展示配置决定。 */
    @property([Sprite]) private rewardFrames: Sprite[] = [];
    /** 奖励图标，加载随节点释放。 */
    @property([Sprite]) private rewardIcons: Sprite[] = [];
    /** 每份奖励的配置数量。 */
    @property([Label]) private rewardQuantities: Label[] = [];
    /** 当前楼层的可挑战状态与钥匙条件。 */
    @property(Label) private statusLabel: Label | null = null;
    /** 满足条件时交给塔主页继续出阵。 */
    @property(Button) private challengeButton: Button | null = null;

    /** 加载楼层内容并订阅塔状态，所有交互在详情关闭时解除。 */
    public onOpen(): void {
        const args = this.args;
        if (!args || !this.panel || !this.closeButton || !this.titleLabel || !this.powerLabel
            || !this.challengeButton || !this.statusLabel || this.enemyIcons.length !== 6
            || this.enemyLabels.length !== 6 || this.rewardButtons.length < args.floor.firstRewards.length
            || this.rewardFrames.length !== this.rewardButtons.length || this.rewardIcons.length !== this.rewardButtons.length
            || this.rewardQuantities.length !== this.rewardButtons.length) {
            throw new Error("幻境之塔楼层详情绑定不完整");
        }
        this.listen(this.closeButton, () => this.close());
        this.listen(this.challengeButton, () => this.enterBattle());
        this.ownListener(EventDispatcher.instance.on("tower.updated", this, () => this.drawStatus()));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.titleLabel.string = `第 ${args.floor.floor} 层`;
        this.powerLabel.string = `推荐战力 ${UiKitUtils.formatAmount(args.floor.recommendedPower)}`;
        const enemies = [...args.floor.enemies].sort((first, second) => first.position - second.position);
        this.enemyIcons.forEach((sprite, index) => {
            const enemy = enemies[index];
            const face = enemy && HeroCatalog.find(enemy.templateId);
            sprite.node.parent!.active = !!enemy;
            ResManager.setSprite(sprite.node, face?.icon ?? null);
            this.enemyLabels[index].string = enemy ? `${face?.name ?? "塔层守军"}\nLv.${enemy.level}` : "";
        });
        this.rewardButtons.forEach((button, index) => {
            const reward = args.floor.firstRewards[index];
            button.node.active = !!reward;
            if (reward) {
                const face = BagItemCatalog.face(reward.itemId, reward.quantity);
                ResManager.setSprite(this.rewardFrames[index].node, face.frame);
                ResManager.setSprite(this.rewardIcons[index].node, [face.icon, face.fallback]);
                this.rewardQuantities[index].string = UiKitUtils.formatAmount(reward.quantity);
                this.listen(button, () => this.inspectReward(reward));
            }
        });
        this.drawStatus();
    }

    /** 只监听详情实际使用的按钮，关窗时解除对应监听。 */
    private listen(button: Button, callback: () => void): void {
        const node = button.node;
        node.on(Button.EventType.CLICK, callback);
        this.ownListener(() => {
            if (node.isValid) {
                node.off(Button.EventType.CLICK, callback);
            }
        });
    }

    /** 体力补充、层数或请求状态变化后重新判定挑战。 */
    private drawStatus(): void {
        const state = TowerModel.instance.state;
        const floor = this.args!.floor.floor;
        this.challengeButton!.interactable = this.args!.canChallenge();
        if (!state || TowerController.instance.busy) {
            this.statusLabel!.string = "正在同步挑战状态";
        } else if (floor <= state.highestCleared) {
            this.statusLabel!.string = "已通关";
        } else if (floor !== state.highestCleared + 1) {
            this.statusLabel!.string = `通关第 ${floor - 1} 层后开放`;
        } else {
            this.statusLabel!.string = state.energy > 0 ? "挑战获胜时保留钥匙" : "钥匙不足，请等待恢复";
        }
    }

    /** 确认仍可挑战后关闭详情，再打开主页面下的布阵。 */
    private enterBattle(): void {
        const args = this.args;
        if (args?.canChallenge()) {
            this.close();
            args.challenge();
        }
    }

    /** 从原服务端奖励预览打开同样的物品说明。 */
    private inspectReward(reward: TowerReward): void {
        void UIManager.instance.openChild(this, BagInfoView, {
            source: "description",
            face: BagItemCatalog.face(reward.itemId, reward.quantity),
        }).catch(() => { /* 加载失败由页面管理器反馈。 */ });
    }

    /** 将整个详情纸面等比适配当前视口。 */
    private fit(): void {
        const box = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, box.width / panel.width, box.height / panel.height);
        panel.node.setScale(scale, scale, 1);
    }
}
