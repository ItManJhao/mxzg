/**
 * 世界首领附属窗口，分别显示两类奖励、可掠夺对手或攻防战报。
 * 内容取自控制器已提交的活动 Model，窗口只决定当前页签及用户选择。
 */
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { BaseView } from "../../../framework/ui/BaseView";
import { SuperContent } from "../../../framework/ui/SuperContent";
import { SuperScroll } from "../../../framework/ui/SuperScroll";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIManager } from "../../../framework/ui/UIManager";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import type {
    GuildDungeonReward, GuildWorldBossHistoryEntry, GuildWorldBossOpponent, GuildWorldBossRankKind, GuildWorldBossRankReward,
} from "../../../platform/Protocol";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { GuildWorldBossController } from "../GuildWorldBossController";
import { GuildWorldBossModel } from "../GuildWorldBossModel";
import { GuildDungeonRankingCell } from "./GuildDungeonRankingCell";
import { GuildWorldBossDetailsCell } from "./GuildWorldBossDetailsCell";

const { ccclass, property } = _decorator;

export type WorldBossDetailsMode = "rewards" | "history" | "plunder";

interface DetailsArgs {
    /** 本次窗口的内容来源，由主界面选择。 */
    readonly mode: WorldBossDetailsMode;
    /** 选择候选后打开附属于此窗的独立布阵。 */
    readonly openFormation: (targetRoleId: string, owner: GuildWorldBossDetailsView) => void;
}

@UIRegistry.view({
    id: "guild-world-boss-details",
    prefab: "bundles/module/guild/prefabs/GuildWorldBossDetailsView",
    layer: UILayer.Popup,
    cache: false,
    allowMultiple: false,
    hostId: "remake-modal",
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("GuildWorldBossDetailsView")
export class GuildWorldBossDetailsView extends BaseView<DetailsArgs> {
    /** 按设计宽高缩放的窗体内层。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 关闭当前活动子窗。 */
    @property(Button) private closeButton: Button | null = null;
    /** 按模式显示排行榜奖励、掠夺和掠夺记录。 */
    @property(Label) private titleLabel: Label | null = null;
    /** 掠夺积分提示，只在候选窗口显示。 */
    @property(Label) private tipLabel: Label | null = null;
    /** 历史记录的两列标题和浅色花纹底。 */
    @property(Node) private historyHeading: Node | null = null;
    /** 候选和战报窗使用较高的底框。 */
    @property(Node) private memberPaper: Node | null = null;
    /** 奖励列表使用与固定本人栏相邻的浅底框。 */
    @property(Node) private rewardPaper: Node | null = null;
    /** 奖励窗的公会、个人榜切换按钮。 */
    @property([Button]) private rewardTabs: Button[] = [];
    /** 仅亮起当前榜单对应的底图。 */
    @property([Node]) private rewardHighlights: Node[] = [];
    /** 奖励复用公会副本物品行。 */
    @property(SuperScroll) private rewardList: SuperScroll | null = null;
    /** 当前猎手名单或历史攻防列表。 */
    @property(SuperScroll) private memberList: SuperScroll | null = null;
    /** 无匹配对象时显示明确的页面状态。 */
    @property(Label) private emptyLabel: Label | null = null;
    /** 奖励页固定显示本会或本人排名，切至其他弹窗时整组隐藏。 */
    @property(Node) private rankFooter: Node | null = null;
    /** 当前选中榜单的有效名次。 */
    @property(Label) private rankLabel: Label | null = null;
    /** 当前排名能否命中原有奖励区间的说明。 */
    @property(Label) private rankMessage: Label | null = null;
    /** 按照命中名次展示该档位的物品，点击使用已有的物品详情。 */
    @property(SuperScroll) private rankRewards: SuperScroll | null = null;
    /** 从记录页读取最近一场挑战。 */
    @property(Button) private lastButton: Button | null = null;
    /** 世界首领奖励默认展示公会榜。 */
    private kind: GuildWorldBossRankKind = "GUILD";

    /** 根据用途连接滚动列表与对应的服务器查询。 */
    public onOpen(args?: DetailsArgs): void {
        super.onOpen(args);
        if (!args || !this.panel || !this.closeButton || !this.titleLabel || !this.tipLabel || !this.historyHeading
            || !this.memberPaper || !this.rewardPaper
            || !this.rewardList || !this.memberList || !this.emptyLabel || !this.rankFooter
            || !this.rankLabel || !this.rankMessage || !this.rankRewards || !this.lastButton
            || this.rewardTabs.length !== 2 || this.rewardHighlights.length !== 2) {
            throw new Error("世界首领详情窗预制体绑定缺失");
        }
        this.rewardList.validateBindings();
        this.memberList.validateBindings();
        this.rankRewards.validateBindings();
        const rewardsOwner = this.rankRewards.list.node;
        rewardsOwner.on(SuperContent.SELECT_ITEM, this.inspect, this);
        this.ownListener(() => {
            if (rewardsOwner.isValid) {
                rewardsOwner.off(SuperContent.SELECT_ITEM, this.inspect, this);
            }
        });
        this.bind(this.closeButton, () => this.close());
        this.bind(this.lastButton, () => GuildWorldBossController.instance.loadLast());
        this.rewardTabs.forEach((tab, index) => this.bind(tab, () => this.selectReward(index)));
        this.ownListener(EventDispatcher.instance.on("guild.worldboss.updated", this, this.render));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        const controller = GuildWorldBossController.instance;
        switch (args.mode) {
            case "plunder":
                controller.loadOpponents();
                break;
            case "history":
                controller.loadHistory();
                break;
            case "rewards":
                controller.selectRanking(this.kind, false);
                break;
        }
        this.render();
    }

    /** 清除待回收数据以及缓存列表中的窗口回调。 */
    public onClose(): void {
        for (const list of [this.memberList, this.rewardList, this.rankRewards]) {
            if (list?.node?.isValid && list.content?.isValid) {
                list.list.clear();
            }
        }
    }

    /** 窄屏保持纸框比例，父活动界面可继续显示遮罩背景。 */
    private fit(): void {
        const viewport = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, viewport.width / panel.width, viewport.height / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 同一交互的退订随本次窗口打开周期管理。 */
    private bind(button: Button, action: () => void): void {
        const node = button.node;
        node.on(Button.EventType.CLICK, action);
        this.ownListener(() => {
            if (node.isValid) {
                node.off(Button.EventType.CLICK, action);
            }
        });
    }

    /** 按当前窗口用途显示真正存在的内容；两种奖励页签共用列表。 */
    private render(): void {
        const mode = this.args?.mode;
        if (!mode) {
            return;
        }
        const model = GuildWorldBossModel.instance;
        this.titleLabel!.string = { rewards: "首领奖励", history: "掠夺记录", plunder: "掠夺" }[mode];
        this.rewardPaper!.active = mode === "rewards";
        this.memberPaper!.active = mode !== "rewards";
        this.rewardList!.node.active = mode === "rewards";
        this.memberList!.node.active = mode !== "rewards";
        this.rankFooter!.active = mode === "rewards";
        this.lastButton!.node.active = mode === "history";
        this.tipLabel!.node.active = mode === "plunder";
        this.historyHeading!.active = mode === "history";
        this.rewardTabs.forEach(tab => { tab.node.active = mode === "rewards"; });
        this.rewardHighlights.forEach((highlight, index) => {
            highlight.active = mode === "rewards" && index === (this.kind === "GUILD" ? 0 : 1);
        });
        if (mode === "rewards") {
            const state = model.state;
            const tiers = (this.kind === "GUILD" ? state?.guildRewards : state?.personalRewards) ?? [];
            this.rewardList!.list.setData(tiers, (node, row) => node.getComponent(GuildDungeonRankingCell)!
                .paintRewards({ first: row.fromRank, last: row.toRank, rewards: row.rewards }, reward => this.inspect(reward), true));
            this.renderRankRewards(model.rankings.get(this.kind)?.personal.rank ?? 0, tiers);
            this.renderEmpty(tiers.length, "暂无排行奖励");
            return;
        }
        if (mode === "history") {
            const rows = model.history?.entries ?? [];
            this.memberList!.list.setData(rows, (node, row: GuildWorldBossHistoryEntry) =>
                node.getComponent(GuildWorldBossDetailsCell)!.paintHistory(row,
                    () => GuildWorldBossController.instance.loadReplay(row.recordId)));
            this.renderEmpty(rows.length, model.history ? "" : "正在读取掠夺记录…");
            return;
        }
        const rows = model.opponents?.entries ?? [];
        this.memberList!.list.setData(rows, (node, row: GuildWorldBossOpponent) =>
            node.getComponent(GuildWorldBossDetailsCell)!.paintOpponent(row, () => this.choose(row.roleId)));
        this.renderEmpty(rows.length, model.opponents ? "暂无可以掠夺的对手" : "正在寻找可掠夺的对手…");
    }

    /** 有服务器记录时移除空态标签，保留真正空列表。 */
    private renderEmpty(count: number, text: string): void {
        this.emptyLabel!.node.active = count === 0 && text !== "";
        this.emptyLabel!.string = text;
    }

    /** 从服务器给出的当前名次查找奖励档，只提供物品预览。 */
    private renderRankRewards(rank: number, tiers: readonly GuildWorldBossRankReward[]): void {
        const tier = rank > 0 ? tiers.find(item => item.fromRank <= rank && rank <= item.toRank) : undefined;
        this.rankLabel!.string = (this.kind === "GUILD" ? "本会排名 " : "我的排名 ") + (rank ? String(rank) : "未上榜");
        this.rankMessage!.string = tier ? "保持排名可获得" : "无排名奖励";
        const prizes = tier?.rewards ?? [];
        const strip = this.rankRewards!;
        strip.node.active = prizes.length > 0;
        const list = strip.list;
        const capacity = list.columns;
        list.paddingLeft = Math.max(0, capacity - prizes.length) * (list.explicitCellSize.width + list.spacingX);
        list.setData(prizes, (node, reward) =>
            node.getComponent(BagItemView)!.show(reward, false, BagItemCatalog.face(reward.itemId, reward.quantity)));
        strip.toStart();
    }

    /** 奖励窗口的页签只改变窗口所查的排名。 */
    private selectReward(index: number): void {
        this.kind = index === 0 ? "GUILD" : "PERSONAL";
        this.rewardList!.toStart();
        GuildWorldBossController.instance.selectRanking(this.kind, false);
        this.render();
    }

    /** 在候选窗上打开布阵，取消时仍可选择其他目标。 */
    private choose(roleId: string): void {
        this.args?.openFormation(roleId, this);
    }

    /** 打开奖励物品的常规只读详情。 */
    private inspect(reward: GuildDungeonReward): void {
        void UIManager.instance.openChild(this, BagInfoView, {
            source: "description", face: BagItemCatalog.face(reward.itemId, reward.quantity),
        }).catch(() => { /* 通用开窗入口提示。 */ });
    }
}
