/**
 * 幻境之塔通关奖励窗：按服务端状态绘制各档奖励。
 * 领取交给塔控制器，前往挑战交给宿主页。奖励反馈和物品详情与本窗使用同一弹窗层，打开后覆盖本窗。
 */
import { _decorator, Button, Label, type Node, UITransform } from "cc";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { BaseView } from "../../../framework/ui/BaseView";
import { SuperContent } from "../../../framework/ui/SuperContent";
import { SuperScroll } from "../../../framework/ui/SuperScroll";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIManager } from "../../../framework/ui/UIManager";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { TowerController } from "../TowerController";
import { TowerModel, type TowerMilestone, type TowerReward } from "../TowerModel";
import { TowerMilestoneCell } from "./TowerMilestoneCell";

const { ccclass, property } = _decorator;

/** 收起奖励窗后由宿主定位当前可挑战层。 */
export interface TowerMilestoneViewArgs {
    /** 参数为服务端确认的下一层；未提供宿主操作时禁用前往。 */
    readonly jump?: (floor: number) => void;
}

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
        button.on(Button.EventType.CLICK, close);
        this.ownListener(() => {
            if (button.isValid) {
                button.off(Button.EventType.CLICK, close);
            }
        });
        this.milestones.validateBindings();
        const content = this.milestones.list.node;
        content.on(SuperContent.RENDER_ITEM, this.renderRow, this);
        this.ownListener(() => {
            if (content.isValid) {
                content.off(SuperContent.RENDER_ITEM, this.renderRow, this);
            }
        });
        this.ownListener(EventDispatcher.instance.on("tower.updated", this, this.createRefreshListener(this.render)));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, this.fit));
        this.render();
    }

    /** 从服务器状态刷新进度与每档按钮，重试期间由控制器统一禁用领取。 */
    private render = (): void => {
        const state = TowerModel.instance.state;
        if (!state) {
            this.close();
            return;
        }
        this.progressLabel!.string = `最高通关第 ${state.highestCleared} 层`;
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
        if (jump && nextFloor <= state.maxFloor && UIManager.instance.close(this)) {
            jump(nextFloor);
        }
    }

    /** 物品图标复用背包描述窗，随本奖励窗一起关闭。 */
    private inspectReward(reward: TowerReward): void {
        const face = BagItemCatalog.face(reward.itemId, reward.quantity);
        void UIManager.instance.openChild(this, BagInfoView, { source: "description", face })
            .catch(() => { /* 由页面管理器反馈加载异常。 */ });
    }

    /** 让奖品列表和按钮整体保持在可见画布内。 */
    private fit = (): void => {
        const box = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, box.width / panel.width, box.height / panel.height);
        panel.node.setScale(scale, scale, 1);
    };
}
