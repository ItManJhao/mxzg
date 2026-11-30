/**
 * 公会战单路战况，交战时显示实时对局、双方真实候战队列与历史。
 * 当前和历史对局均可查看冻结阵容；结算后只保留历史页签。
 */
import { _decorator, Button, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { BaseView } from "../../../framework/ui/BaseView";
import { SuperContent } from "../../../framework/ui/SuperContent";
import { SuperScroll } from "../../../framework/ui/SuperScroll";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIManager } from "../../../framework/ui/UIManager";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import type { GuildWarActiveRoad, GuildWarActiveTeam, GuildWarBattleResults, GuildWarDuel } from "../../../platform/Protocol";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { GuildWarController } from "../GuildWarController";
import { GuildWarModel } from "../GuildWarModel";
import { GuildWarBattleInfoView } from "./GuildWarBattleInfoView";
import { GuildWarHistoryCell } from "./GuildWarHistoryCell";

const { ccclass, property } = _decorator;

/** 等待队伍按服务顺序左右一一配对，单边队伍耗尽时另一列照常展示。 */
interface GuildWarQueueRow {
    /** 当前行己方候战队伍，进度已超过该边队列时为空。 */
    readonly own: GuildWarActiveTeam | undefined;
    /** 当前行对方候战队伍，进度已超过该边队列时为空。 */
    readonly opponent: GuildWarActiveTeam | undefined;
}

/** 地图传入路号和回放宿主。 */
export interface GuildWarHistoryArgs {
    /** 左、中、右对应 1、2、3。 */
    readonly road: number;
    /** 当前角色所在公会的显示名。 */
    readonly ownName: string;
    /** 对手公会的显示名，缺失时用“对方公会”。 */
    readonly opponentName: string | undefined;
    /** 双方的区服标题，供战况卡片显示。 */
    readonly sides: readonly [string, string];
    /** 将已确认的战报交还战场播放。 */
    readonly play: (bytes: Uint8Array) => void;
}

@UIRegistry.view({
    id: "guild-war-history",
    prefab: "bundles/module/guild/prefabs/GuildWarHistoryView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GuildWarHistoryView")
export class GuildWarHistoryView extends BaseView<GuildWarHistoryArgs> {
    /** 战况面板的设计尺寸，按设备等比适配。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 预制体关闭按钮。 */
    @property(Button) private closeButton: Button | null = null;
    /** 动态设置左路、中路或右路战场。 */
    @property(Label) private title: Label | null = null;
    /** 当前、历史和仅历史三种标签按钮。 */
    @property([Button]) private tabs: Button[] = [];
    /** 当前未选中、当前选中、历史未选中、历史选中四张旧版标签底图。 */
    @property([SpriteFrame]) private tabFrames: SpriteFrame[] = [];
    /** 当前战况区域，结算后隐藏。 */
    @property(Node) private livePanel: Node | null = null;
    /** 双方标题，左侧己方与右侧敌方。 */
    @property([Label]) private guildNames: Label[] = [];
    /** 双方本路存活/总队数。 */
    @property([Label]) private teamCounts: Label[] = [];
    /** 实时对局下方的等待队伍标题。 */
    @property(Label) private liveCaption: Label | null = null;
    /** 当前正在交手的固定卡，战报可用时点击展开。 */
    @property(GuildWarHistoryCell) private latest: GuildWarHistoryCell | null = null;
    /** 固定卡上打开对局详情的按钮。 */
    @property(Button) private latestButton: Button | null = null;
    /** 当前交战中间的旧版双剑动画挂点。 */
    @property(Node) private swordEffect: Node | null = null;
    /** 实时待战队伍的滚动区域，与历史列表独立保留位置。 */
    @property(SuperScroll) private liveQueue: SuperScroll | null = null;
    /** 等候队伍还未同步或为空时的提示。 */
    @property(Label) private liveEmpty: Label | null = null;
    /** 历史页的竖向滚动列表。 */
    @property(SuperScroll) private history: SuperScroll | null = null;
    /** 历史尚未同步或本路没有已结束对局的提示。 */
    @property(Label) private empty: Label | null = null;
    /** 当前展示的模式，交战时默认当前，结算后切换为历史。 */
    private currentTab: "live" | "history" = "live";
    /** 本路最近一版已确认战况，用于避免重复绑定相同历史。 */
    private result: GuildWarBattleResults | null = null;
    /** 当前战线正在展示的权威对局与候战队列，关页后清空。 */
    private liveResult: GuildWarActiveRoad | null = null;
    /** 剑光资源加载后替换当前对局的备用标志，关页时清空。 */
    private swordReady = false;
    /** 从视图就绪到关闭为 true，避免关闭操作触发的同步事件再次绘制。 */
    private opened = false;

    /** 绑定页签与战况事件，打开对应路况供控制器随战线推进补读。 */
    public onOpen(args?: GuildWarHistoryArgs): void {
        super.onOpen(args);
        if (!args || ![1, 2, 3].includes(args.road) || !this.panel || !this.closeButton || !this.title
            || this.tabs.length !== 3 || this.tabFrames.length !== 4 || !this.livePanel
            || this.guildNames.length !== 2 || this.teamCounts.length !== 2 || !this.liveCaption
            || !this.latest || !this.latestButton || !this.history || !this.empty
            || !this.liveQueue || !this.liveEmpty || !this.swordEffect) {
            throw new Error("公会战战况预制体或路号无效");
        }
        this.opened = true;
        this.currentTab = GuildWarModel.instance.snapshot?.battle?.status === "FIGHTING" ? "live" : "history";
        this.title.string = ["左路战场", "中路战场", "右路战场"][args.road - 1];
        this.guildNames[0].string = args.ownName;
        this.guildNames[1].string = args.opponentName ?? "对方公会";
        this.latest.validateBindings();
        this.history.validateBindings();
        this.liveQueue.validateBindings();
        const list = this.history.list.node;
        const queue = this.liveQueue.list.node;
        list.on(SuperContent.RENDER_ITEM, this.renderRow, this);
        list.on(SuperContent.SELECT_ITEM, this.openDetails, this);
        queue.on(SuperContent.RENDER_ITEM, this.renderWaiting, this);
        this.ownListener(() => {
            if (list.isValid) {
                list.off(SuperContent.RENDER_ITEM, this.renderRow, this);
                list.off(SuperContent.SELECT_ITEM, this.openDetails, this);
            }
            if (queue.isValid) {
                queue.off(SuperContent.RENDER_ITEM, this.renderWaiting, this);
            }
        });
        this.listen(this.closeButton, () => this.close());
        this.listen(this.tabs[0], () => this.showTab("live"));
        this.listen(this.tabs[1], () => this.showTab("history"));
        this.listen(this.latestButton, () => {
            const duel = this.liveResult?.currentDuel;
            if (duel) {
                this.openDetails(duel);
            }
        });
        this.ownListener(EventDispatcher.instance.on("guild.war.updated", this, this.render));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.fit();
        if (this.currentTab === "live") {
            BattleSpineService.instance.mountNamedSpine(this.swordEffect, "battle-sword", "stand", {
                loop: true,
                onReady: () => {
                    if (this.opened) {
                        this.swordReady = true;
                        this.render();
                    }
                },
            });
        }
        this.render();
        GuildWarController.instance.readHistory(args.road);
    }

    /** 关窗时解除控制器对这条路况的主动查询，销毁前清理列表。 */
    public onClose(): void {
        this.opened = false;
        if (this.args) {
            GuildWarController.instance.closeHistory(this.args.road);
        }
        this.result = null;
        this.liveResult = null;
        this.swordReady = false;
        for (const scroll of [this.history, this.liveQueue]) {
            if (scroll?.node.isValid && scroll.content?.isValid) {
                scroll.list.clear();
            }
        }
    }

    /** 维持旧版两枚页签与滚动面板的相对尺寸。 */
    private fit(): void {
        const size = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, size.width * 0.98 / panel.width, size.height * 0.88 / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 按钮点击仅在宿主窗口有效，重复打开不会叠加监听。 */
    private listen(button: Button, action: () => void): void {
        const node = button.node;
        node.on(Button.EventType.CLICK, action, this);
        this.ownListener(() => {
            if (node.isValid) {
                node.off(Button.EventType.CLICK, action, this);
            }
        });
    }

    /** 切换页签时请求当前路况，仍以同一快照维护历史数据。 */
    private showTab(tab: "live" | "history"): void {
        if (tab !== this.currentTab) {
            this.currentTab = tab;
            this.render();
            GuildWarController.instance.readHistory(this.args!.road);
        }
    }

    /** 依据真实战况切换标签与历史行，已结算时展示单标签。 */
    private render(): void {
        if (!this.opened) {
            return;
        }
        const model = GuildWarModel.instance;
        const args = this.args!;
        const state = model.history(args.road);
        const war = model.snapshot?.battle ?? state;
        const road = war?.roads.find(row => row.road === args.road);
        const live = war?.status === "FIGHTING";
        if (!live) {
            this.currentTab = "history";
        }
        const showLive = this.currentTab === "live";
        this.tabs[0].node.active = this.tabs[1].node.active = live;
        this.tabs[2].node.active = !live;
        this.tabs[0].node.getComponent(Sprite)!.spriteFrame = this.tabFrames[showLive ? 1 : 0];
        this.tabs[1].node.getComponent(Sprite)!.spriteFrame = this.tabFrames[showLive ? 2 : 3];
        this.livePanel!.active = showLive;
        this.history!.node.active = !showLive;
        const duels = state?.roads.find(row => row.road === args.road)?.duels ?? [];
        if (this.result !== state) {
            this.result = state;
            this.history!.list.setData(duels);
        }
        if (showLive) {
            const active = model.activeRoad(args.road);
            this.teamCounts[0].string = road ? `剩余队伍：${road.ownAlive}/${road.ownTotal}` : "";
            this.teamCounts[1].string = road ? `剩余队伍：${road.opponentAlive}/${road.opponentTotal}` : "";
            this.renderLive(active);
        }
        this.empty!.node.active = !showLive && !duels.length;
        this.empty!.string = state ? "本路暂无交战记录" : "正在读取历史战况";
    }

    /** 将真实正在交手的双方单列在顶部，其余参与者按剩余队列成对展示。 */
    private renderLive(active: GuildWarActiveRoad | null): void {
        const duel = active?.currentDuel ?? null;
        this.latest!.render(duel, active?.guildId ?? "", this.args!.sides, true);
        this.latest!.showCurrentSword(this.swordReady || !duel);
        this.swordEffect!.active = this.swordReady && !!duel;
        this.liveCaption!.string = duel ? "等待队伍" : "本路候战队伍";
        if (this.liveResult !== active) {
            this.liveResult = active;
            const sides = duel ? [duel.attacker, duel.defender] : [];
            const ownRole = sides.find(side => side.guildId === active?.guildId)?.roleId;
            const opponentRole = sides.find(side => side.guildId === active?.opponentGuildId)?.roleId;
            const own = active?.ownTeams.filter(team => team.roleId !== ownRole) ?? [];
            const opponent = active?.opponentTeams.filter(team => team.roleId !== opponentRole) ?? [];
            const count = Math.max(own.length, opponent.length);
            const waiting: GuildWarQueueRow[] = Array.from({ length: count }, (_, index) => ({
                own: own[index],
                opponent: opponent[index],
            }));
            this.liveQueue!.list.setData(waiting);
            this.liveEmpty!.node.active = count === 0;
        }
        this.liveEmpty!.string = active ? "本路暂无其他待战队伍" : "正在读取当前战况";
    }

    /** 将当前队列的左右真实条目交给共用卡片。 */
    private renderWaiting(node: Node, row: GuildWarQueueRow): void {
        node.getComponent(GuildWarHistoryCell)!.renderQueue(row.own, row.opponent, this.args!.sides);
    }

    /** 渲染一场已交战的历史，左右阵营固定为己方和对手。 */
    private renderRow(node: Node, duel: GuildWarDuel): void {
        node.getComponent(GuildWarHistoryCell)!.render(duel, this.result!.guildId, this.args!.sides);
    }

    /** 只打开当前对决或权威历史里的冻结对局，拒绝被回收的旧行。 */
    private openDetails(duel: GuildWarDuel): void {
        const result = this.result;
        const active = this.liveResult;
        const guildId = duel === active?.currentDuel ? active.guildId
            : result?.roads.find(row => row.road === this.args!.road)?.duels.includes(duel) ? result.guildId : null;
        if (!duel.battleId || !guildId) {
            return;
        }
        void UIManager.instance.openChild(this, GuildWarBattleInfoView, {
            duel,
            guildId,
            play: this.args!.play,
        }).catch(() => {
            // 预制体加载失败使用框架反馈。
        });
    }
}
