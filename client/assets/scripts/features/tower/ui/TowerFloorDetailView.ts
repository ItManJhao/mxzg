/**
 * 幻境之塔楼层详情。用当前塔状态展示守军、战力与首通奖励，再将挑战交给塔主页出阵。
 * 页内展示的楼层编号在打开时固定，体力或资格变化时重新读取服务端状态。
 */
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { TowerFloorData, TowerReward } from "../data/TowerModelData";
import type { TowerFloorDetailArgs } from "../data/TowerViewData";
import { _decorator, Button, Label, Sprite, UITransform } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { TowerController } from "../TowerController";
import { TowerModel } from "../TowerModel";
import { TowerEvent } from "../utils/TowerEvent";

const { ccclass, property } = _decorator;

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
    /** 原三格奖励区按配置顺序显示。 */
    @property(RewardStrip) private rewards!: RewardStrip;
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
        this.onClick(this.closeButton, () => this.close());
        this.onClick(this.challengeButton, () => this.enterBattle());
        this.onEvent(TowerEvent.Updated, () => this.drawStatus());
        this.bindPanelScale(this.panel!);
        this.titleLabel.string = GlobalI18n.instance.t("progressUi.floor", args.floor.floor);
        this.powerLabel.string = GlobalI18n.instance.t("tower.power", LocalizedNumberUtils.formatCompact(args.floor.recommendedPower));
        const enemies = [...args.floor.enemies].sort((first, second) => first.position - second.position);
        this.enemyIcons.forEach((sprite, index) => {
            const enemy = enemies[index];
            const face = enemy && HeroCatalog.find(enemy.templateId);
            sprite.node.parent!.active = !!enemy;
            GlobalRes.setSprite(sprite.node, face?.icon ?? null);
            this.enemyLabels[index].string = enemy ? GlobalI18n.instance.t("tower.guardLevel", face?.name ?? GlobalI18n.instance.t("tower.guardFallback"), enemy.level) : "";
        });
        args.floor.firstRewards.forEach((reward, index) => {
            this.onClick(this.rewardButtons[index], () => this.inspectReward(reward));
        });
        this.rewards.configure(args.floor.firstRewards, undefined, (node, reward) => {
            const index = this.rewardButtons.findIndex(button => button.node === node);
            const face = reward ? BagItemCatalog.face(reward.itemId, reward.quantity) : null;
            GlobalRes.setSprite(this.rewardFrames[index].node, face?.frame ?? null);
            GlobalRes.setSprite(this.rewardIcons[index].node, face ? [face.icon, face.fallback] : null);
            this.rewardQuantities[index].string = reward ? LocalizedNumberUtils.formatCompact(reward.quantity) : "";
        });
        this.drawStatus();
    }

    /** 体力补充、层数或请求状态变化后重新判定挑战。 */
    private drawStatus(): void {
        const state = TowerModel.instance.state;
        const floor = this.args!.floor.floor;
        this.challengeButton!.interactable = this.args!.canChallenge();
        if (!state || TowerController.instance.busy) {
            this.statusLabel!.string = GlobalI18n.instance.t("tower.syncing");
        } else if (floor <= state.highestCleared) {
            this.statusLabel!.string = GlobalI18n.instance.t("progressUi.floorCleared");
        } else if (floor !== state.highestCleared + 1) {
            this.statusLabel!.string = GlobalI18n.instance.t("tower.unlockAfter", floor - 1);
        } else {
            this.statusLabel!.string = state.energy > 0 ? GlobalI18n.instance.t("tower.keyRetained") : GlobalI18n.instance.t("tower.keyInsufficient");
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
        void GlobalUI.instance.openChild(this, BagInfoView, {
            source: "description",
            face: BagItemCatalog.face(reward.itemId, reward.quantity),
        }).catch(() => { /* 加载失败由页面管理器反馈。 */ });
    }
}
