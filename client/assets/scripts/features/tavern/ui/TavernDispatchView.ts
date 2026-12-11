/**
 * 咖啡馆委托总览。按当前角色的快照展示任务、点数和刷新报价。
 * 派遣草稿由独立英雄窗口持有，刷新和领奖由 Controller 处理。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { _decorator, Button, Label, Node, ProgressBar, UITransform } from "cc";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalTimeUtils } from "../../../kernel/core/GlobalTimeUtils";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { TavernDispatchState, TavernDispatchTask } from "../../../game/protocol/Protocol";
import { BagModel } from "../../bag/BagModel";
import type { BagFaceData } from "../../bag/data/BagItemData";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { RulesView } from "../../common/ui/RulesView";
import { TavernDispatchController } from "../TavernDispatchController";
import { TavernDispatchModel } from "../TavernDispatchModel";
import { TavernDispatchCell } from "./TavernDispatchCell";
import { TavernDispatchPickerView } from "./TavernDispatchPickerView";
import { TavernEvent } from "../utils/TavernEvent";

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
    @property(CountdownLabel) private resetCountdown!: CountdownLabel;
    @property(UIStateSwitch) private listStates!: UIStateSwitch;
    /** 背包当前持有的委托刷新券数量。 */
    @property(Label) private refreshTicketLabel: Label | null = null;
    /** 免费刷新或打开付费确认。 */
    @property(Button) private refreshButton: Button | null = null;
    /** 当前可用的刷新方式与报价。 */
    @property(Label) private refreshLabel: Label | null = null;
    /** 将当前所有已完成任务交给 Controller 依次领奖。 */
    @property(UIButton) private claimAllButton: UIButton | null = null;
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
        this.bindScroll(this.tasks, this.renderRow);
        this.onClick(this.closeButton, () => this.close());
        this.onClick(this.rulesButton, () => this.openRules());
        this.onClick(this.refreshButton, () => this.refresh());
        this.onClick(this.claimAllButton.node, () => TavernDispatchController.instance.claimAll());

        const repaint = this.createRefreshListener(this.render);
        this.onEvent(TavernEvent.DispatchUpdated, repaint);
        this.onEvent(BagEvent.BagUpdate, repaint);
        this.bindPanelScale(this.panel!, 0.96, 0.9);
        this.schedule(this.updateTime, 1);
        TavernDispatchController.instance.setVisible(true);
        this.render();
    }

    /** 停止总览计时与主动读任务，已受理的派遣或领奖继续走模块回执。 */
    public onClose(): void {
        this.unschedule(this.updateTime);
        this.resetCountdown.stop();
        this.resetReadAt = null;
        TavernDispatchController.instance.setVisible(false);
        if (this.tasks?.content?.isValid) {
            this.tasks.list.clear();
        }
    }

    /** 每秒更新派遣时间，进入新自然日后按旧截止时间补读一次。 */
    private updateTime = (): void => {
        const state = TavernDispatchModel.instance.snapshot;
        const now = GlobalClock.instance.nowSeconds();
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
        const now = GlobalClock.instance.nowSeconds();
        const order = { claimable: 0, ready: 1, running: 2 };
        const rows = state ? [...state.tasks].sort((left, right) =>
            order[this.taskStatus(left, now)] - order[this.taskStatus(right, now)]
            || right.stars - left.stars || right.configId - left.configId) : [];

        this.listStates.setState(rows.length ? "tasks" : "empty");
        this.statusLabel!.string = state ? GlobalI18n.instance.t("tavern.empty") : busy ? GlobalI18n.instance.t("tavern.loading") : GlobalI18n.instance.t("tavern.notLoaded");
        this.tasks!.list.setData(rows);
        this.claimAllButton!.setDisabled(busy || !rows.some(task => this.taskStatus(task, now) === "claimable"));
        this.refreshButton!.interactable = !busy;
        this.refreshLabel!.string = state ? this.refreshText(state) : GlobalI18n.instance.t("tavern.reload");

        const meter = state && TavernDispatchController.instance.currentPoints(state);
        const limit = meter?.limit ?? 0;
        const points = meter?.adventureCount ?? 0;
        const shownPoints = LocalizedNumberUtils.formatCompact(points);
        this.pointsLabel!.string = state ? (limit > 0 ? shownPoints + "/" + LocalizedNumberUtils.formatCompact(limit) : shownPoints) : "—";
        this.pointsProgress!.progress = limit > 0 ? Math.min(1, points / limit) : 0;
        this.refreshTicketLabel!.string = state ? LocalizedNumberUtils.formatCompact(this.refreshTickets(state)) : "—";
        if (state) {
            this.resetCountdown.startUntil(state.resetAt, { prefixKey: "tavern.reset" });
        } else {
            this.resetCountdown.stop();
            this.resetLabel!.string = "";
        }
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
        const now = GlobalClock.instance.nowSeconds();
        const status = this.taskStatus(task, now);
        const reward = task.rewards[0];
        const face = reward ? BagItemCatalog.face(reward.itemId, reward.quantity) : null;
        const cell = node.getComponent(TavernDispatchCell)!;
        cell.show({
            taskId: task.taskId,
            title: ProjectConfigStore.instance.getConfig(GlobalConfig.Language, 44000 + task.configId)?.value
                || GlobalI18n.instance.t("tavern.starTask", task.stars),
            stars: task.stars,
            cost: LocalizedNumberUtils.formatCompact(task.pointCost),
            duration: GlobalTimeUtils.formatHoursMinutesSeconds(task.durationSeconds),
            deadline: task.endsAt,
            action: status === "ready" ? GlobalI18n.instance.t("tavern.dispatch") : status === "claimable" ? GlobalI18n.instance.t("mail.claim") : GlobalI18n.instance.t("tavern.running"),
            state: status,
            reward: face,
            rewardItem: reward,
            available: !TavernDispatchController.instance.busy && status !== "running",
            onAction: () => this.chooseTask(task.taskId),
            onReward: face ? () => this.inspectReward(face) : undefined,
        });
    }

    /** 点击时再次检查任务状态，避免对已经刷新或已领取的实例发操作。 */
    private chooseTask(taskId: string): void {
        const controller = TavernDispatchController.instance;
        const state = TavernDispatchModel.instance.snapshot;
        const task = state?.tasks.find(row => row.taskId === taskId);
        if (controller.busy || !state || !task) {
            return;
        }
        const status = this.taskStatus(task, GlobalClock.instance.nowSeconds());
        if (status === "claimable") {
            controller.claim(taskId);
        } else if (status === "ready") {
            if (controller.currentPoints(state).adventureCount < task.pointCost) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("tavern.notEnoughPoints"));
                return;
            }
            void GlobalUI.instance.openChild(this, TavernDispatchPickerView, { taskId }).catch(() => {
                // 开窗失败由 GlobalUI 提示。
            });
        }
    }

    /** 在原任务卡上查看这项奖励的只读物品说明。 */
    private inspectReward(face: BagFaceData): void {
        void GlobalUI.instance.openChild(this, BagInfoView, { source: "description", face }).catch(() => {
            // 开窗失败由 GlobalUI 提示。
        });
    }

    /** 显示已接通的玩法规则，关闭说明后回到原列表位置。 */
    private openRules(): void {
        void GlobalUI.instance.openChild(this, RulesView, {
            title: GlobalI18n.instance.t("tavern.title"),
            message: [
                GlobalI18n.instance.t("tavern.rule1"),
                GlobalI18n.instance.t("tavern.rule2"),
                GlobalI18n.instance.t("tavern.rule3"),
                GlobalI18n.instance.t("tavern.rule4"),
            ].join("\n\n"),
        }).catch(() => {
            // 开窗失败由 GlobalUI 提示。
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
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: GlobalI18n.instance.t("tavern.refreshTitle"),
            message: GlobalI18n.instance.t("tavern.refreshConfirm", quotedPrice),
            onConfirm: () => {
                const current = TavernDispatchModel.instance.snapshot;
                if (!current || this.refreshText(current) !== quotedPrice || current.assetRevision !== state.assetRevision) {
                    GlobalUI.instance.toast(GlobalI18n.instance.t("tavern.priceChanged"));
                    controller.refreshVisible();
                    return;
                }
                controller.refreshTasks(state.assetRevision);
            },
        }).catch(() => {
            // 开窗失败由 GlobalUI 提示。
        });
    }

    /** 按免费、刷新券、钻石的使用顺序显示当前报价。 */
    private refreshText(state: TavernDispatchState): string {
        if (state.freeRefreshes > 0) {
            return GlobalI18n.instance.t("tavern.free", LocalizedNumberUtils.formatCompact(state.freeRefreshes));
        }
        return this.refreshTickets(state) > 0 ? GlobalI18n.instance.t("tavern.ticket") : GlobalI18n.instance.t("tavern.diamonds", LocalizedNumberUtils.formatCompact(state.refreshGemCost));
    }

    /** 只读取服务端指定的刷新券，取当前背包同步的数量。 */
    private refreshTickets(state: TavernDispatchState): number {
        return state.refreshItemId ? BagModel.instance.quantity(state.refreshItemId) : 0;
    }
}
