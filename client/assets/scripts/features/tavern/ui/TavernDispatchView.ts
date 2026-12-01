/**
 * 咖啡馆委托总览。按当前角色的快照展示任务、点数和刷新报价。
 * 派遣草稿由独立英雄窗口持有，刷新和领奖由 Controller 处理。
 */
import { _decorator, Button, Label, Node, ProgressBar, UITransform } from "cc";
import { GConfig } from "../../../config/GConfig";
import { GameConfig } from "../../../config/GameConfig";
import { DurationUtils } from "../../../core/DurationUtils";
import { ServerClock } from "../../../core/ServerClock";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { BaseView } from "../../../framework/ui/BaseView";
import { SuperContent } from "../../../framework/ui/SuperContent";
import { SuperScroll } from "../../../framework/ui/SuperScroll";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIManager } from "../../../framework/ui/UIManager";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import type { TavernDispatchState, TavernDispatchTask } from "../../../platform/Protocol";
import { BagModel } from "../../bag/BagModel";
import type { BagFace } from "../../bag/data/BagItemDataUtils";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { RulesView } from "../../common/ui/RulesView";
import { TavernDispatchController } from "../TavernDispatchController";
import { TavernDispatchModel } from "../TavernDispatchModel";
import { TavernDispatchCell } from "./TavernDispatchCell";
import { TavernDispatchPickerView } from "./TavernDispatchPickerView";

const { ccclass, property } = _decorator;

/** 委托在列表中只区分待派遣、进行中和可领取。 */
type TaskStatus = "ready" | "running" | "claimable";

@UIRegistry.view({
    id: "tavern-dispatch",
    prefab: "bundles/module/tavern/prefabs/TavernDispatchView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("TavernDispatchView")
export class TavernDispatchView extends BaseView {
    /** 咖啡馆整体面板，按可用视口等比缩放。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 退出咖啡馆，总览拥有的选人和规则窗一并关闭。 */
    @property(Button) private closeButton: Button | null = null;
    /** 顶部横幅的规则入口。 */
    @property(Button) private rulesButton: Button | null = null;
    /** 服务端结算的冒险点余额与阶段上限。 */
    @property(Label) private pointsLabel: Label | null = null;
    /** 将当前点数在上限内的比例填入面板点数条。 */
    @property(ProgressBar) private pointsProgress: ProgressBar | null = null;
    /** 距离委托日更的剩余时间。 */
    @property(Label) private resetLabel: Label | null = null;
    /** 背包当前持有的委托刷新券数量。 */
    @property(Label) private refreshTicketLabel: Label | null = null;
    /** 免费刷新或打开付费确认。 */
    @property(Button) private refreshButton: Button | null = null;
    /** 当前可用的刷新方式与报价。 */
    @property(Label) private refreshLabel: Label | null = null;
    /** 将当前所有已完成任务交给 Controller 依次领奖。 */
    @property(Button) private claimAllButton: Button | null = null;
    /** 展示读取中或空列表。 */
    @property(Label) private statusLabel: Label | null = null;
    /** 复用委托卡片，滚动布局由 Prefab 管理。 */
    @property(SuperScroll) private tasks: SuperScroll | null = null;

    /** 当前跨日截止时间已触发查询时记录一次，关闭时清空。 */
    private resetReadAt: number | null = null;

    /** 校验绑定，订阅快照和库存，主动读取该角色的任务。 */
    public onOpen(): void {
        super.onOpen();
        if (!this.panel || !this.closeButton || !this.rulesButton || !this.pointsLabel || !this.pointsProgress
            || !this.resetLabel || !this.refreshTicketLabel || !this.refreshButton || !this.refreshLabel
            || !this.claimAllButton || !this.statusLabel || !this.tasks) {
            throw new Error("咖啡馆总览缺少预制体绑定");
        }
        this.tasks.validateBindings();
        const content = this.tasks.list.node;
        content.on(SuperContent.RENDER_ITEM, this.renderRow, this);
        this.ownListener(() => {
            if (content.isValid) {
                content.off(SuperContent.RENDER_ITEM, this.renderRow, this);
            }
        });
        this.bindClick(this.closeButton, () => this.close());
        this.bindClick(this.rulesButton, () => this.openRules());
        this.bindClick(this.refreshButton, () => this.refresh());
        this.bindClick(this.claimAllButton, () => TavernDispatchController.instance.claimAll());

        const repaint = this.createRefreshListener(this.render);
        this.ownListener(EventDispatcher.instance.on("tavern.dispatch.updated", this, repaint));
        this.ownListener(EventDispatcher.instance.on(BagEvent.BagUpdate, this, repaint));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fitPanel()));
        this.schedule(this.updateTime, 1);
        TavernDispatchController.instance.setVisible(true);
        this.render();
    }

    /** 停止总览计时与主动读任务，已受理的派遣或领奖继续走模块回执。 */
    public onClose(): void {
        this.unschedule(this.updateTime);
        this.resetReadAt = null;
        TavernDispatchController.instance.setVisible(false);
        if (this.tasks?.content?.isValid) {
            this.tasks.list.clear();
        }
    }

    /** 为本次显示登记按钮，关闭时解除自己的监听。 */
    private bindClick(button: Button, action: () => void): void {
        const node = button.node;
        node.on(Button.EventType.CLICK, action, this);
        this.ownListener(() => {
            if (node.isValid) {
                node.off(Button.EventType.CLICK, action, this);
            }
        });
    }

    /** 按安全视口缩放整个面板，卡片间距和裁剪范围仍由 Prefab 控制。 */
    private fitPanel(): void {
        const visible = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, visible.width * 0.96 / panel.width, visible.height * 0.9 / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 每秒更新派遣时间，进入新自然日后按旧截止时间补读一次。 */
    private updateTime = (): void => {
        const state = TavernDispatchModel.instance.snapshot;
        const now = ServerClock.instance.nowSeconds();
        if (state && now !== null && state.resetAt <= now && this.resetReadAt !== state.resetAt
            && !TavernDispatchController.instance.busy) {
            this.resetReadAt = state.resetAt;
            TavernDispatchController.instance.refreshVisible();
        }
        if (state) {
            this.render();
        }
    };

    /** 按可领奖、待派遣、进行中排序，已加载的静态位置与图标由卡片复用。 */
    private render(): void {
        const state = TavernDispatchModel.instance.snapshot;
        const busy = TavernDispatchController.instance.busy;
        const now = ServerClock.instance.nowSeconds();
        const order = { claimable: 0, ready: 1, running: 2 };
        const rows = state ? [...state.tasks].sort((left, right) =>
            order[this.taskStatus(left, now)] - order[this.taskStatus(right, now)]
            || right.stars - left.stars || right.configId - left.configId) : [];

        this.statusLabel!.node.active = rows.length === 0;
        this.statusLabel!.string = state ? "暂无委托" : busy ? "正在读取委托…" : "委托尚未加载";
        this.tasks!.list.setData(rows);
        this.claimAllButton!.interactable = !busy && rows.some(task => this.taskStatus(task, now) === "claimable");
        this.refreshButton!.interactable = !busy;
        this.refreshLabel!.string = state ? this.refreshText(state) : "重新读取";

        const limit = state?.adventurePointLimit ?? 0;
        const points = state?.adventurePoints ?? 0;
        this.pointsLabel!.string = state ? (limit > 0 ? `${points}/${limit}` : String(points)) : "—";
        this.pointsProgress!.progress = limit > 0 ? Math.min(1, points / limit) : 0;
        this.refreshTicketLabel!.string = state ? String(this.refreshTickets(state)) : "—";
        this.resetLabel!.string = state && now !== null
            ? `更新 ${DurationUtils.formatHoursMinutesSeconds(state.resetAt - now)}` : "";
    }

    /** 用真实开始/结束时刻判定卡片，未同步服务器时钟时暂停领奖。 */
    private taskStatus(task: TavernDispatchTask, now: number | null): TaskStatus {
        if (task.endsAt === 0) {
            return "ready";
        }
        return now !== null && task.endsAt <= now ? "claimable" : "running";
    }

    /** 委托名查策划语言表，奖品和消耗取当前任务快照。 */
    private renderRow(node: Node, task: TavernDispatchTask): void {
        const now = ServerClock.instance.nowSeconds();
        const status = this.taskStatus(task, now);
        const reward = task.rewards[0];
        const face = reward ? BagItemCatalog.face(reward.itemId, reward.quantity) : null;
        const cell = node.getComponent(TavernDispatchCell)!;
        cell.show({
            taskId: task.taskId,
            title: GameConfig.instance.getConfig(GConfig.Language, 44000 + task.configId)?.value
                || `${task.stars} 星委托`,
            stars: task.stars,
            cost: String(task.pointCost),
            time: status === "running"
                ? (now === null ? "时间同步中" : DurationUtils.formatHoursMinutesSeconds(task.endsAt - now))
                : DurationUtils.formatHoursMinutesSeconds(task.durationSeconds),
            action: status === "ready" ? "派遣" : status === "claimable" ? "领取" : "派遣中",
            state: status,
            reward: face,
            rewardQuantity: reward ? String(reward.quantity) : "",
            available: !TavernDispatchController.instance.busy && status !== "running",
            onAction: () => this.chooseTask(task.taskId),
            onReward: face ? () => this.inspectReward(face) : undefined,
        });
    }

    /** 点击时再次检查任务状态，避免对已经刷新或已领取的实例发操作。 */
    private chooseTask(taskId: string): void {
        const controller = TavernDispatchController.instance;
        const task = TavernDispatchModel.instance.snapshot?.tasks.find(row => row.taskId === taskId);
        if (controller.busy || !task) {
            return;
        }
        const status = this.taskStatus(task, ServerClock.instance.nowSeconds());
        if (status === "claimable") {
            controller.claim(taskId);
        } else if (status === "ready") {
            void UIManager.instance.openChild(this, TavernDispatchPickerView, { taskId }).catch(() => {
                // 开窗失败由 UIManager 提示。
            });
        }
    }

    /** 在原任务卡上查看这项奖励的只读物品说明。 */
    private inspectReward(face: BagFace): void {
        void UIManager.instance.openChild(this, BagInfoView, { source: "description", face }).catch(() => {
            // 开窗失败由 UIManager 提示。
        });
    }

    /** 显示已接通的玩法规则，关闭说明后回到原列表位置。 */
    private openRules(): void {
        void UIManager.instance.openChild(this, RulesView, {
            title: "咖啡馆",
            message: [
                "1. 刷新可获得新委托，品质越高，奖励越丰厚。已派遣的委托会保留。",
                "2. 每天可免费刷新，用完后优先消耗刷新券，没有刷新券时可用钻石刷新。",
                "3. 派遣会消耗冒险点。队伍需满足委托要求，已派遣的英雄在领奖后可以再次派遣。",
                "4. 派遣完成后可单独领取，也可在列表底部一键领取。",
            ].join("\n\n"),
        }).catch(() => {
            // 开窗失败由 UIManager 提示。
        });
    }

    /** 免费直接提交，其他方式确认当前报价，费用取服务端和库存状态。 */
    private refresh(): void {
        const controller = TavernDispatchController.instance;
        const state = TavernDispatchModel.instance.snapshot;
        if (controller.busy) {
            return;
        }
        if (!state) {
            controller.refreshVisible();
            return;
        }
        if (state.freeRefreshes > 0) {
            controller.refreshTasks(state.assetRevision);
            return;
        }
        const quotedPrice = this.refreshText(state);
        void UIManager.instance.openChild(this, ConfirmView, {
            title: "刷新委托",
            message: `确认按「${quotedPrice}」刷新当前委托？`,
            onConfirm: () => {
                const current = TavernDispatchModel.instance.snapshot;
                if (!current || this.refreshText(current) !== quotedPrice || current.assetRevision !== state.assetRevision) {
                    UIManager.instance.toast("刷新费用已变化，请重新确认。");
                    controller.refreshVisible();
                    return;
                }
                controller.refreshTasks(state.assetRevision);
            },
        }).catch(() => {
            // 开窗失败由 UIManager 提示。
        });
    }

    /** 按免费、刷新券、钻石的使用顺序显示当前报价。 */
    private refreshText(state: TavernDispatchState): string {
        if (state.freeRefreshes > 0) {
            return `免费刷新 ${state.freeRefreshes}`;
        }
        return this.refreshTickets(state) > 0 ? "刷新券 ×1" : `钻石 ×${state.refreshGemCost}`;
    }

    /** 只读取服务端指定的刷新券，取当前背包同步的数量。 */
    private refreshTickets(state: TavernDispatchState): number {
        return state.refreshItemId ? BagModel.instance.quantity(state.refreshItemId) : 0;
    }
}
