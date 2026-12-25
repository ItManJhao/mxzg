/**
 * 幻境之塔通关奖励窗：按服务端状态绘制各档奖励。
 * 领取交给塔控制器，前往挑战交给宿主页。奖励反馈和物品详情与本窗使用同一弹窗层，打开后覆盖本窗。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { TowerMilestone, TowerReward } from "../data/TowerModelData";
import type { TowerMilestoneViewArgs } from "../data/TowerViewData";
import { _decorator, Button, Label, type Node, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { TowerController } from "../TowerController";
import { TowerModel } from "../TowerModel";
import { TowerMilestoneCell } from "./TowerMilestoneCell";
import { TowerEvent } from "../utils/TowerEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "tower-milestone",
    prefab: "bundles/module/tower/prefabs/TowerMilestoneView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("TowerMilestoneView")
export class TowerMilestoneView extends BaseView<TowerMilestoneViewArgs> {
    /** 窄屏整体缩放的领奖面板。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 当前服务端确认的最高层数。 */
    @property(Label) private progressLabel: Label | null = null;
    /** 返回塔层列表。 */
    @property(Button) private closeButton: Button | null = null;
    /** 按各档独立渲染并复用格子的奖励列表。 */
    @property(SuperScroll) private milestones: SuperScroll | null = null;

    /** 绑定本次打开期的关闭按钮、渲染事件、最新塔状态与视口变化。 */
    public onOpen(args?: TowerMilestoneViewArgs): void {
        super.onOpen(args);
        if (!this.panel || !this.progressLabel || !this.closeButton || !this.milestones) {
            throw new Error("幻境之塔通关奖励窗绑定不完整");
        }
        const button = this.closeButton.node;
        const close = (): void => this.close();
        this.onClick(button, close);
        this.milestones.validateBindings();
        this.bindScroll(this.milestones, this.renderRow);
        this.onEvent(TowerEvent.Updated, this.createRefreshListener(this.render));
        this.bindPanelScale(this.panel!);
        this.render();
        // 首次定位到未领奖档，全领后展示末档。领取中的刷新保持当前滚动位置。
        const rows = TowerModel.instance.state?.milestones;
        if (rows?.length) {
            const index = rows.findIndex(row => !row.claimed);
            this.milestones.centerItem(index < 0 ? rows.length - 1 : index);
        }
    }

    /** 从服务器状态刷新进度与每档按钮，重试期间由控制器统一禁用领取。 */
    private render = (): void => {
        const state = TowerModel.instance.state;
        if (!state) {
            this.close();
            return;
        }
        this.progressLabel!.string = GlobalI18n.instance.t("tower.highest", state.highestCleared);
        this.milestones!.list.setData(state.milestones);
    };

    /** 用最新进度绘制复用格子；操作只携带档位编号，点击时重新核对资格。 */
    private renderRow(node: Node, row: TowerMilestone): void {
        const state = TowerModel.instance.state;
        if (!state) {
            return;
        }
        node.getComponent(TowerMilestoneCell)!.render(row, state.highestCleared, TowerController.instance.busy,
            !!this.args?.jump && state.highestCleared < state.maxFloor,
            () => this.actOnMilestone(row.id), reward => this.inspectReward(reward));
    }

    /** 达成档位交给控制器领取；未达成则关窗后转到服务器确认的下一层。 */
    private actOnMilestone(milestoneId: number): void {
        const controller = TowerController.instance;
        const state = TowerModel.instance.state;
        const row = state?.milestones.find(item => item.id === milestoneId);
        if (controller.busy || !state || !row || row.claimed) {
            return;
        }
        if (row.floor <= state.highestCleared) {
            controller.claimMilestone(milestoneId);
            return;
        }
        const nextFloor = state.highestCleared + 1;
        const jump = this.args?.jump;
        if (jump && nextFloor <= state.maxFloor && GlobalUI.instance.close(this)) {
            jump(nextFloor);
        }
    }

    /** 物品图标复用背包描述窗，随本奖励窗一起关闭。 */
    private inspectReward(reward: TowerReward): void {
        const face = BagItemCatalog.face(reward.itemId, reward.quantity);
        void GlobalUI.instance.openChild(this, BagInfoView, { source: "description", face })
            .catch(() => { /* 由页面管理器反馈加载异常。 */ });
    }
}
