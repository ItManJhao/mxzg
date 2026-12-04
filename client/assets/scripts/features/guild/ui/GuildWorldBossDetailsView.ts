/**
 * 世界首领附属窗口，分别显示两类奖励、可掠夺对手或攻防战报。
 * 内容取自控制器已提交的活动 Model，窗口只决定当前页签及用户选择。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { WorldBossDetailsMode } from "../data/GuildViewData";
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type {
    GuildDungeonReward, GuildWorldBossHistoryEntry, GuildWorldBossOpponent, GuildWorldBossRankKind, GuildWorldBossRankReward,
} from "../../../game/protocol/Protocol";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { GuildWorldBossController } from "../GuildWorldBossController";
import { GuildWorldBossModel } from "../GuildWorldBossModel";
import { GuildDungeonRankingCell } from "./GuildDungeonRankingCell";
import { GuildWorldBossDetailsCell } from "./GuildWorldBossDetailsCell";
import { GuildEvent } from "../utils/GuildEvent";

const { ccclass, property } = _decorator;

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
    @property(UIStateSwitch) private panelStates: UIStateSwitch | null = null;

    @property(UITabGroup) private rewardGroup: UITabGroup | null = null;
    /** 奖励复用公会副本物品行。 */
    @property(SuperScroll) private rewardList: SuperScroll | null = null;
    /** 当前猎手名单或历史攻防列表。 */
    @property(SuperScroll) private memberList: SuperScroll | null = null;
    /** 无匹配对象时显示明确的页面状态。 */
    @property(Label) private emptyLabel: Label | null = null;
    /** 当前选中榜单的有效名次。 */
    @property(Label) private rankLabel: Label | null = null;
    /** 当前排名能否命中原有奖励区间的说明。 */
    @property(Label) private rankMessage: Label | null = null;
    /** 按照命中名次展示该档位的物品，点击使用已有的物品详情。 */
    @property(SuperScroll) private rankRewards: SuperScroll | null = null;

    @property(RewardStrip) private rewardStrip: RewardStrip | null = null;
    /** 从记录页读取最近一场挑战。 */
    @property(Button) private lastButton: Button | null = null;
    /** 世界首领奖励默认展示公会榜。 */
    private kind: GuildWorldBossRankKind = "GUILD";

    /** 根据用途连接滚动列表与对应的服务器查询。 */
    public onOpen(args?: DetailsArgs): void {
        super.onOpen(args);
        if (!args || !this.panel || !this.closeButton || !this.titleLabel || !this.tipLabel || !this.historyHeading
            || !this.panelStates || !this.rewardGroup || !this.rewardList || !this.memberList || !this.emptyLabel
            || !this.rankLabel || !this.rankMessage || !this.rankRewards || !this.rewardStrip || !this.lastButton) {
            throw new Error("世界首领详情窗预制体绑定缺失");
        }
        this.rewardList.validateBindings();
        this.memberList.validateBindings();
        this.rankRewards.validateBindings();
        this.onClick(this.closeButton, () => this.close());
        this.onClick(this.lastButton, () => GuildWorldBossController.instance.loadLast());
        this.ownListener(this.rewardGroup.onChange(key => this.selectReward(key === "GUILD" ? "GUILD" : "PERSONAL")));
        this.onEvent(GuildEvent.WorldBossUpdated, this.render);
        this.bindPanelScale(this.panel!);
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
        this.rewardStrip?.clear();
        for (const list of [this.memberList, this.rewardList]) {
            if (list?.node?.isValid && list.content?.isValid) {
                list.list.clear();
            }
        }
    }

    /** 按当前窗口用途显示真正存在的内容；两种奖励页签共用列表。 */
    private render(): void {
        const mode = this.args?.mode;
        if (!mode) {
            return;
        }
        const model = GuildWorldBossModel.instance;
        this.titleLabel!.string = { rewards: GlobalI18n.instance.t("guild.bossRewards"), history: GlobalI18n.instance.t("guild.plunderHistory"), plunder: GlobalI18n.instance.t("guild.plunder") }[mode];
        this.panelStates!.setState(mode === "rewards" ? "rewards" : "members");
        this.lastButton!.node.active = mode === "history";
        this.tipLabel!.node.active = mode === "plunder";
        this.historyHeading!.active = mode === "history";
        if (mode === "rewards") {
            this.rewardGroup!.select(this.kind, false);
            const state = model.state;
            const tiers = (this.kind === "GUILD" ? state?.guildRewards : state?.personalRewards) ?? [];
            this.rewardList!.list.setData(tiers, (node, row) => node.getComponent(GuildDungeonRankingCell)!
                .paintRewards({ first: row.fromRank, last: row.toRank, rewards: row.rewards }, reward => this.inspect(reward), true));
            this.renderRankRewards(model.rankings.get(this.kind)?.personal.rank ?? 0, tiers);
            this.renderEmpty(tiers.length, GlobalI18n.instance.t("guild.bossRewardsEmpty"));
            return;
        }
        if (mode === "history") {
            const rows = model.history?.entries ?? [];
            this.memberList!.list.setData(rows, (node, row: GuildWorldBossHistoryEntry) =>
                node.getComponent(GuildWorldBossDetailsCell)!.paintHistory(row,
                    () => GuildWorldBossController.instance.loadReplay(row.recordId)));
            this.renderEmpty(rows.length, model.history ? "" : GlobalI18n.instance.t("guild.plunderHistoryLoading"));
            return;
        }
        const rows = model.opponents?.entries ?? [];
        this.memberList!.list.setData(rows, (node, row: GuildWorldBossOpponent) =>
            node.getComponent(GuildWorldBossDetailsCell)!.paintOpponent(row, () => this.choose(row.roleId)));
        this.renderEmpty(rows.length, model.opponents ? GlobalI18n.instance.t("guild.plunderEmpty") : GlobalI18n.instance.t("guild.plunderLoading"));
    }

    /** 有服务器记录时移除空态标签，保留真正空列表。 */
    private renderEmpty(count: number, text: string): void {
        this.emptyLabel!.node.active = count === 0 && text !== "";
        this.emptyLabel!.string = text;
    }

    /** 从服务器给出的当前名次查找奖励档，只提供物品预览。 */
    private renderRankRewards(rank: number, tiers: readonly GuildWorldBossRankReward[]): void {
        const tier = rank > 0 ? tiers.find(item => item.fromRank <= rank && rank <= item.toRank) : undefined;
        this.rankLabel!.string = GlobalI18n.instance.t(this.kind === "GUILD" ? "guild.ownGuildRank" : "guild.ownRank", rank ? String(rank) : GlobalI18n.instance.t("guild.unranked"));
        this.rankMessage!.string = tier ? GlobalI18n.instance.t("guild.keepRank") : GlobalI18n.instance.t("guild.noRankRewards");
        const prizes = tier?.rewards ?? [];
        const strip = this.rankRewards!;
        strip.node.active = prizes.length > 0;
        const list = strip.list;
        const capacity = list.columns;
        list.paddingLeft = Math.max(0, capacity - prizes.length) * (list.explicitCellSize.width + list.spacingX);
        this.rewardStrip!.configure(prizes, reward => this.inspect(reward));
        strip.toStart();
    }

    /** 奖励窗口的页签只改变窗口所查的排名。 */
    private selectReward(kind: GuildWorldBossRankKind): void {
        this.kind = kind;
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
        void GlobalUI.instance.openChild(this, BagInfoView, {
            source: "description", face: BagItemCatalog.face(reward.itemId, reward.quantity),
        }).catch(() => { /* 通用开窗入口提示。 */ });
    }
}
