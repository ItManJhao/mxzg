/**
 * 公会战己方三路队列。各列独立滚动，拖动只提交目标路线和顺序。
 * 页面只展示控制器确认的队伍，等待期间不预先交换席位。
 */
import { _decorator, Button, EventTouch, Label, Node, UITransform, Vec3 } from "cc";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { BaseView } from "../../../framework/ui/BaseView";
import { SuperContent } from "../../../framework/ui/SuperContent";
import { SuperScroll } from "../../../framework/ui/SuperScroll";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIManager } from "../../../framework/ui/UIManager";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import type { GuildWarLineup, GuildWarRoadMember } from "../../../platform/Protocol";
import { GuildWarController } from "../GuildWarController";
import { GuildWarModel } from "../GuildWarModel";
import { GuildWarLineupCell } from "./GuildWarLineupCell";
import { GuildWarMemberDetailView } from "./GuildWarMemberDetailView";

const { ccclass, property } = _decorator;

/** 设计单位内的手指抖动仍算点击；达到阈值后只锁定一次手势方向。 */
const DRAG_THRESHOLD = 10;

/** 当前触点和起始队伍，仅在一次拖动判定期间持有。 */
interface TeamGesture {
    /** Creator 触点编号，其余手指不会覆盖此手势。 */
    readonly touchId: number;
    /** 起始卡片，换绑或销毁后使本次拖动失效。 */
    readonly origin: GuildWarLineupCell;
    /** 开始时的权威队伍，拖动期间不跟随单元格复用变化。 */
    readonly team: GuildWarRoadMember;
    /** 起点转换到窗口主体的设计坐标，用于判定横向拖动。 */
    readonly start: Vec3;
    /** 横向拖动达到判定条件后为真；纵向拖动始终交给滚动列表。 */
    moving: boolean;
}

@UIRegistry.view({
    id: "guild-war-lineup",
    prefab: "bundles/module/guild/prefabs/GuildWarLineupView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GuildWarLineupView")
export class GuildWarLineupView extends BaseView {
    /** 预制体中用于视口适配与触摸坐标转换的固定窗口主体。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 关闭队列窗，回到战场地图。 */
    @property(Button) private closeButton: Button | null = null;
    /** 说明本阶段允许调整的对象或只读状态。 */
    @property(Label) private hint: Label | null = null;
    /** 从左到右三个独立的单列虚拟滚动列表。 */
    @property([SuperScroll]) private roads: SuperScroll[] = [];
    /** 各路线已提交的人数，顺序与滚动列表一致。 */
    @property([Label]) private roadCounts: Label[] = [];
    /** 仅在自己出战的列显示本人顺序，顺序与滚动列表一致。 */
    @property([Label]) private ownOrders: Label[] = [];
    /** 拖动时跨列显示的跟手卡片，静态绑定并独立于列表池。 */
    @property(GuildWarLineupCell) private ghost: GuildWarLineupCell | null = null;
    /** 当前界面正在展示的权威阵容引用，关闭时释放。 */
    private lineup: GuildWarLineup | null = null;
    /** 当前手势，滚动、放手、阶段变化或关闭后清空。 */
    private gesture: TeamGesture | null = null;

    /** 校验三路窗口和卡片，绑定滚动及拖动，读取当前备战快照。 */
    public onOpen(): void {
        if (!this.panel || !this.closeButton || !this.hint || !this.ghost
            || [this.roads, this.roadCounts, this.ownOrders].some(entries => entries.length !== 3)) {
            throw new Error("公会战队列预制体绑定不完整");
        }
        this.ghost.validateBindings();
        this.ghost.node.active = false;
        const close = this.closeButton.node;
        close.on(Button.EventType.CLICK, this.close, this);
        this.ownListener(() => {
            if (close.isValid) {
                close.off(Button.EventType.CLICK, this.close, this);
            }
        });
        for (const road of this.roads) {
            road.validateBindings();
            const node = road.list.node;
            node.on(SuperContent.RENDER_ITEM, this.renderTeam, this);
            node.on(SuperContent.SELECT_ITEM, this.inspectTeam, this);
            this.ownListener(() => {
                if (node.isValid) {
                    node.off(SuperContent.RENDER_ITEM, this.renderTeam, this);
                    node.off(SuperContent.SELECT_ITEM, this.inspectTeam, this);
                }
            });
        }
        this.bindGestures();
        this.ownListener(EventDispatcher.instance.on("guild.war.updated", this, this.render));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.fit();
        this.render();
    }

    /** 释放正在进行的拖动和列表引用，避免关页时残留浮动卡片。 */
    public onClose(): void {
        this.cancelGesture();
        this.lineup = null;
        for (const road of this.roads) {
            if (road.node.isValid && road.content?.isValid) {
                road.list.clear();
            }
        }
    }

    /** 固定三列尺寸和边距，等比缩小整个窗口以适配可见区。 */
    private fit(): void {
        const size = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, size.width * 0.98 / panel.width, size.height * 0.88 / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 收到新的权威队列后更新各列，离开备战及调整阶段时关窗。 */
    private render(): void {
        const state = GuildWarModel.instance.snapshot;
        if (!state?.lineup || (state.stage !== "PREPARE" && state.stage !== "ADJUST")) {
            this.close();
            return;
        }
        const lineup = state.lineup;
        if (this.lineup === lineup) {
            return;
        }
        this.cancelGesture();
        this.lineup = lineup;
        const ownId = GuildWarController.instance.currentRoleId;
        this.hint!.string = lineup.canAdjustOthers ? "拖动成员的队伍可以调整路线与顺序"
            : lineup.canSave ? "拖动自己的队伍可以调整路线与顺序"
                : state.stage === "ADJUST" ? "当前阶段仅会长和副会长可调整出战顺序"
                    : "本轮可以查看己方出战队列";
        this.roads.forEach((road, index) => {
            const teams = lineup.members.filter(team => team.road === index + 1);
            const own = teams.find(team => team.roleId === ownId);
            this.roadCounts[index].string = `出战队伍：${teams.length}`;
            this.ownOrders[index].string = own ? `我的顺序：${own.sort}` : "";
            road.list.setData(teams);
        });
    }

    /** 绑定复用卡片，通过当前登录角色显示本人标记。 */
    private renderTeam(node: Node, team: GuildWarRoadMember): void {
        node.getComponent(GuildWarLineupCell)!.render(team, team.roleId === GuildWarController.instance.currentRoleId);
    }

    /** 轻点读取该成员已提交的整套出战阵容，关详情后保留原列表位置。 */
    private inspectTeam(team: GuildWarRoadMember): void {
        if (this.gesture?.moving || !this.lineup?.members.includes(team)) {
            return;
        }
        void UIManager.instance.openChild(this, GuildWarMemberDetailView, {
            roleId: team.roleId,
        }).catch(() => {
            // 加载失败由通用框架反馈。
        });
    }

    /** 在三列共用的父层捕获手势，竖滑仍由原生滚动处理。 */
    private bindGestures(): void {
        const panel = this.panel!.node;
        panel.on(Node.EventType.TOUCH_START, this.onTouchStart, this, true);
        panel.on(Node.EventType.TOUCH_MOVE, this.onTouchMove, this, true);
        panel.on(Node.EventType.TOUCH_END, this.onTouchRelease, this, true);
        panel.on(Node.EventType.TOUCH_CANCEL, this.onTouchRelease, this, true);
        this.ownListener(() => {
            if (panel.isValid) {
                panel.off(Node.EventType.TOUCH_START, this.onTouchStart, this, true);
                panel.off(Node.EventType.TOUCH_MOVE, this.onTouchMove, this, true);
                panel.off(Node.EventType.TOUCH_END, this.onTouchRelease, this, true);
                panel.off(Node.EventType.TOUCH_CANCEL, this.onTouchRelease, this, true);
            }
        });
    }

    /** 从手指实际命中的复用卡启动可移动队伍的判定。 */
    private onTouchStart(event: EventTouch): void {
        const touchId = event.getID();
        const origin = (event.target as Node | null)?.getComponent(GuildWarLineupCell);
        const team = origin?.team;
        const mayMove = this.lineup?.canAdjustOthers
            || (this.lineup?.canSave && team?.roleId === GuildWarController.instance.currentRoleId);
        if (touchId !== null && !this.gesture && origin && team && mayMove) {
            this.gesture = {
                touchId,
                origin,
                team,
                start: this.panel!.convertToNodeSpaceAR(this.touchPoint(event)),
                moving: false,
            };
        }
    }

    /** 先判定横向开始，之后浮动卡片可在列内走位或跨列到任意队伍。 */
    private onTouchMove(event: EventTouch): void {
        const gesture = this.gesture;
        if (!gesture || gesture.touchId !== event.getID()) {
            return;
        }
        if (!gesture.origin.isValid || gesture.origin.team !== gesture.team) {
            this.cancelGesture();
            return;
        }
        const point = this.panel!.convertToNodeSpaceAR(this.touchPoint(event));
        if (!gesture.moving) {
            const dx = Math.abs(point.x - gesture.start.x);
            const dy = Math.abs(point.y - gesture.start.y);
            if (dx < DRAG_THRESHOLD && dy < DRAG_THRESHOLD) {
                return;
            }
            if (dx <= 2 * dy) {
                this.cancelGesture();
                return;
            }
            gesture.moving = true;
            this.roads[gesture.team.road - 1].stopAutoScroll();
            // 已确认为拖动，取消行按钮的按下态；滚动组件仍接收真实的抬手事件。
            const cancel = new EventTouch(event.getTouches(), true, Node.EventType.TOUCH_CANCEL);
            cancel.touch = event.touch;
            cancel.simulate = true;
            gesture.origin.node.dispatchEvent(cancel);
            this.ghost!.render(gesture.team, gesture.team.roleId === GuildWarController.instance.currentRoleId);
            this.ghost!.node.active = true;
        }
        this.ghost!.node.setPosition(point);
        event.propagationStopped = true;
    }

    /** 手指释放后按可见卡片实际位置计算插入点，系统取消时只恢复画面。 */
    private onTouchRelease(event: EventTouch): void {
        const gesture = this.gesture;
        if (!gesture || event.simulate || gesture.touchId !== event.getID()) {
            return;
        }
        this.cancelGesture();
        // Creator 会把离开源卡片的真实 TOUCH_END 重新派为节点取消，原始触摸类型仍为结束。
        if (!gesture.moving || event.getEventCode() !== Node.EventType.TOUCH_END) {
            return;
        }
        const point = this.touchPoint(event);
        const target = this.roads.findIndex(road => {
            const port = road.content!.parent!.getComponent(UITransform)!;
            const local = port.convertToNodeSpaceAR(point);
            return Math.abs(local.x) <= port.width * 0.5 && Math.abs(local.y) <= port.height * 0.5;
        });
        if (target < 0) {
            return;
        }
        const road = target + 1;
        const sort = this.dropOrder(this.roads[target], point, gesture.team);
        if (road !== gesture.team.road || sort !== gesture.team.sort) {
            GuildWarController.instance.adjust(gesture.team.roleId, road, sort);
        }
    }

    /** 根据目标列已布局的可见格中心确定插入点，再扣掉同路被移出的原席位。 */
    private dropOrder(road: SuperScroll, point: Vec3, moving: GuildWarRoadMember): number {
        let firstBelow = Infinity;
        let lastVisible = 0;
        for (const node of road.content!.children) {
            const team = node.active ? node.getComponent(GuildWarLineupCell)?.team : null;
            if (team) {
                lastVisible = Math.max(lastVisible, team.sort);
                if (point.y >= node.worldPosition.y) {
                    firstBelow = Math.min(firstBelow, team.sort);
                }
            }
        }
        const raw = firstBelow === Infinity ? lastVisible + 1 : firstBelow;
        const count = this.lineup!.members.filter(team => team.road === this.roads.indexOf(road) + 1).length;
        const sameRoad = this.roads[moving.road - 1] === road;
        const index = sameRoad && raw > moving.sort ? raw - 1 : raw;
        return Math.max(1, Math.min(sameRoad ? count : count + 1, index));
    }

    /** 引擎 UI 触点包含视口缩放，可直接转换为面板局部坐标。 */
    private touchPoint(event: EventTouch): Vec3 {
        const point = event.getUILocation();
        return new Vec3(point.x, point.y, this.panel!.node.worldPosition.z);
    }

    /** 恢复静态列表外观；没有手势时可安全重复调用。 */
    private cancelGesture(): void {
        this.gesture = null;
        if (this.ghost?.node.isValid) {
            this.ghost.node.active = false;
        }
    }
}
