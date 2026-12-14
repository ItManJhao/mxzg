/** 公会根页。未入会时管理推荐、创建与查找页签，入会后展示公会大厅和独立弹窗入口。 */
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { GuildState, GuildSummary } from "../data/GuildModelData";
import type { GuildCellRow, GuildViewArgs } from "../data/GuildViewData";
import { _decorator, AudioSource, Button, Color, instantiate, Label, Node, Prefab, ScrollView, Sprite, UITransform } from "cc";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import type { AccountModel } from "../../account/AccountModel";
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";
import { GuildController } from "../GuildController";
import { GuildModel } from "../GuildModel";
import { GuildApprovalView } from "./GuildApprovalView";
import { GuildBadgeUtils } from "../utils/GuildBadgeUtils";
import { GuildCreateView } from "./GuildCreateView";
import { GuildDonationView } from "./GuildDonationView";
import { GuildDungeonView } from "./GuildDungeonView";
import { GuildHistoryView } from "./GuildHistoryView";
import { GuildListCell } from "./GuildListCell";
import { GuildMemberView } from "./GuildMemberView";
import { GuildRankingView } from "./GuildRankingView";
import { GuildShopView } from "./GuildShopView";
import { GuildTechnologyView } from "./GuildTechnologyView";
import { GuildWarView } from "./GuildWarView";
import { GuildWorldBossView } from "./GuildWorldBossView";
import { TextInputView } from "../../common/ui/TextInputView";
import { GuildEvent } from "../utils/GuildEvent";

/** 与旧版页签顺序一致，未入会首次进入时展示推荐。 */
type DirectoryTab = "recommend" | "create" | "search";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "guild",
    prefab: "bundles/module/guild/prefabs/GuildView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("GuildView")
export class GuildView extends BaseView<GuildViewArgs> {
    /** 原公会地图，按旧版横纵独立铺满并各保留约十分之一张图的余量。 */
    @property(UITransform) private _backdrop: UITransform | null = null;
    /** 正式服 640×860 的内容坐标系。 */
    @property(UITransform) private _panel: UITransform | null = null;
    /** 当前页退出时一并停播的公会配乐。 */
    @property(AudioSource) private _music: AudioSource | null = null;
    /** 未入会时显示的三页签及其选中底图。 */
    @property(Node) private _tabs: Node | null = null;
    /** 按推荐、创建、查找的顺序保存三个页签按钮。 */
    @property([Button]) private _tabButtons: Button[] = [];
    /** 随当前页签显隐的高亮底图。 */
    @property(UITabGroup) private _tabGroup: UITabGroup | null = null;
    @property(UIStateSwitch) private _pageStates: UIStateSwitch | null = null;
    /** 推荐内容区，包含独立列表和刷新按钮。 */
    @property(Node) private _recommend: Node | null = null;
    /** 创建表单的预制体与内嵌挂点，首次打开时实例化。 */
    @property(Prefab) private _createPanel: Prefab | null = null;
    @property(Node) private _createHost: Node | null = null;
    /** 查找内容区，只有点击查找按钮才发送名称条件。 */
    @property(Node) private _searchPanel: Node | null = null;
    /** 当前名称草稿或原版空值提示。 */
    @property(Label) private _query: Label | null = null;
    /** 点击名称框时打开共享输入窗。 */
    @property(Button) private _editQuery: Button | null = null;
    /** 用当前名称草稿重新查询第一页。 */
    @property(Button) private _search: Button | null = null;
    /** 推荐列表和查找结果各使用原版自己的视口高度。 */
    @property(SuperScroll) private _recommendList: SuperScroll | null = null;
    @property(SuperScroll) private _searchList: SuperScroll | null = null;
    /** 推荐刷新回第一页，后续页只在目录超过一页时出现。 */
    @property(Button) private _refresh: Button | null = null;
    @property(Button) private _previous: Button | null = null;
    @property(Button) private _next: Button | null = null;
    /** 目录空状态和退会冷却提示。 */
    @property(Label) private _status: Label | null = null;

    /** 入会后显示的公会概要及操作入口。 */
    @property(Node) private _hall: Node | null = null;
    @property(Sprite) private _badge: Sprite | null = null;
    @property(Label) private _guildName: Label | null = null;
    @property(Label) private _leader: Label | null = null;
    /** 服务器当前公会等级，不用角色等级或默认文案冒充。 */
    @property(Label) private _guildLevel: Label | null = null;
    /** 当前公会经验及对应等级的门槛。 */
    @property(Label) private _experience: Label | null = null;
    @property(Label) private _memberCount: Label | null = null;
    @property(Label) private _notice: Label | null = null;
    @property(ScrollView) private _noticeScroll: ScrollView | null = null;
    /** 公告卡右下编辑入口，由当前成员职务和请求状态约束。 */
    @property(Button) private _editNotice: Button | null = null;
    @property(Button) private _members: Button | null = null;
    @property(Button) private _applications: Button | null = null;
    /** 入会后可打开当前周的公会兑换窗口。 */
    @property(Button) private _shop: Button | null = null;
    /** 入会后可打开捐献和每日贡献宝箱窗口。 */
    @property(Button) private _donation: Button | null = null;
    /** 大厅可查询当前公会的最新事件。 */
    @property(Button) private _history: Button | null = null;
    /** 入会后可打开本服公会战力排行榜。 */
    @property(Button) private _ranking: Button | null = null;
    /** 入会后打开当前角色的四系科技。 */
    @property(Button) private _technology: Button | null = null;
    /** 入会后打开当前公会的共享首领进度。 */
    @property(Button) private _dungeon: Button | null = null;
    /** 入会后查看跨服世界首领的活动阶段和排名。 */
    @property(Button) private _worldBoss: Button | null = null;
    /** 入会后打开三路公会战地图，读取本会赛程和匹配结果。 */
    @property(Button) private _war: Button | null = null;
    /** 大厅捐献图块右上角的公会提醒定位。 */
    @property(Node) private _donationDotAnchor: Node | null = null;
    /** 审批提醒的可选定位节点，跟随原审批按钮层级。 */
    @property(Node) private _applicationDotAnchor: Node | null = null;

    /** 当前未入会页签。入会或离开页面时回到推荐。 */
    private tab: DirectoryTab = "recommend";
    /** 输入窗已确认但不一定提交查找的公会名。 */
    private queryDraft = "";
    /** 已提交的名称条件。null 表示查找页还未查询。 */
    private submittedQuery: string | null = null;
    /** 最后一次绘制的公告，用于保留玩家的滚动位置。 */
    private shownNotice: string | null = null;
    /** 当前大厅已请求的徽章编号，避免申请通知重复加载同一图。 */
    private shownBadge: number | undefined;

    /** 挂载大厅、目录及入会后的子窗入口，读取公会状态。 */
    public onOpen(args?: GuildViewArgs): void {
        super.onOpen(args);
        if (!args?.account.snapshot.role || !this._createPanel || !this._createHost || !this._editQuery || !this._query
            || !this._guildLevel || !this._experience || !this._editNotice
            || !this._shop || !this._donation || !this._ranking || !this._technology || !this._dungeon || !this._worldBoss || !this._war
            || !this._history || !this._donationDotAnchor
            || !this._tabGroup || !this._pageStates || this._tabButtons.length !== 3) {
            throw new Error("公会资料或页面挂点缺失");
        }

        const create = instantiate(this._createPanel);
        create.getComponent(GuildCreateView)!.configure(this, args.account);
        this._createHost.addChild(create);
        this.ownListener(this._tabGroup.onChange(key => this.selectTab(key as DirectoryTab)));
        this.onClick(this._search!, () => this.search());
        this.onClick(this._editQuery, () => this.editQuery());
        this.onClick(this._refresh!, () => this.showRecommended());
        this.onClick(this._previous!, () => this.turnPage(-1));
        this.onClick(this._next!, () => this.turnPage(1));
        this.onClick(this._members!, () => this.openMembers());
        this.onClick(this._applications!, () => this.openApplications());
        this.onClick(this._shop, () => this.openMemberFeature("shop"));
        this.onClick(this._donation, () => this.openDonation());
        this.onClick(this._history, () => this.openMemberFeature("history"));
        this.onClick(this._ranking, () => this.openMemberFeature("ranking"));
        this.onClick(this._technology, () => this.openTechnology());
        this.onClick(this._dungeon, () => this.openDungeon());
        this.onClick(this._worldBoss, () => this.openWorldBoss());
        this.onClick(this._war, () => this.openWar());
        this.onClick(this._editNotice, () => this.editNotice());
        const donationDot = RedDotBinding.atAnchor(this._donationDotAnchor, GameRedDotKey.GUILD_DONATION);
        this.ownListener(() => donationDot.dispose());
        if (this._applicationDotAnchor) {
            const binding = RedDotBinding.atAnchor(this._applicationDotAnchor, GameRedDotKey.GUILD_APPLICATIONS);
            this.ownListener(() => binding.dispose());
        }
        for (const list of [this._recommendList!, this._searchList!]) {
            this.bindScroll(list, this.renderCell);
        }
        this.onEvent(GuildEvent.Updated, this.render);
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        if (this._music) {
            AudioPreferences.playMusic(this._music);
        }
        GuildController.instance.setVisible(true);
    }

    /** 离开公会区域时停止主动查询、冷却刷新及当前音源。 */
    public onClose(): void {
        GuildController.instance.setVisible(false);
        this.unschedule(this.render);
        if (this._music) {
            AudioPreferences.stopMusic(this._music);
        }
    }

    /** 原场景背景沿各轴铺满，内部纸面按屏幕内容安全区等比缩放。 */
    private fit(): void {
        const box = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this._panel!;
        this._backdrop!.setContentSize(box.width + 64, box.height + 96);
        const scale = Math.min(1, box.width / (panel.width + 20), Math.max(1, box.height - 210) / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 切页关闭关联弹窗，推荐重新读取，查找保留上次已提交条件。 */
    private selectTab(tab: DirectoryTab): void {
        GlobalUI.instance.closeChildren(this);
        this.tab = tab;
        if (tab === "recommend") {
            this.showRecommended();
        } else if (tab === "search" && this.submittedQuery !== null) {
            GuildController.instance.list(this.submittedQuery, 1);
        }
        this.render();
    }

    /** 查询推荐页并把该列表移回首行。 */
    private showRecommended(): void {
        GuildController.instance.list("", 1);
        this._recommendList!.scrollToTop(0);
    }

    /** 输入窗回填名称草稿，留到玩家点击查找后再发送协议。 */
    private editQuery(): void {
        const state = GuildModel.instance.snapshot;
        if (!state || state.guild) {
            return;
        }
        const panel = this._searchPanel!;
        void GlobalUI.instance.openChild(this, TextInputView, {
            initialValue: this.queryDraft,
            maxLength: state.nameLimit,
            onConfirm: value => {
                if (panel.isValid && panel.activeInHierarchy) {
                    this.queryDraft = value.trim();
                    this.renderQuery();
                }
            },
        }).catch(() => {
            // 开窗失败已由 GlobalUI 提示。
        });
    }

    /** 名称为空时在原输入框内显示提示，不另在页底重复。 */
    private renderQuery(): void {
        const placeholder = ProjectConfigStore.instance.requireConfig(GlobalConfig.Language, 41344).value ?? "";
        this._query!.string = this.queryDraft || placeholder;
        this._query!.color = this.queryDraft ? new Color(122, 71, 45) : new Color(156, 155, 151);
    }

    /** 搜索按钮提交已确认名称；查询期间继续保留已提交的条件。 */
    private search(): void {
        if (GuildController.instance.busy) {
            return;
        }
        const query = this.queryDraft;
        if (!query) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.inputName"));
            return;
        }
        this.submittedQuery = query;
        GuildController.instance.list(query, 1);
        this._searchList!.scrollToTop(0);
    }

    /** 目录有后续数据时按原查询条件翻页。 */
    private turnPage(offset: -1 | 1): void {
        const state = GuildModel.instance.snapshot;
        if (state && (offset < 0 ? state.page > 1 : state.hasMore)) {
            const search = this.tab === "search";
            GuildController.instance.list(search ? this.submittedQuery ?? "" : "", state.page + offset);
            (search ? this._searchList! : this._recommendList!).scrollToTop(0);
        }
    }

    /** 打开成员窗并刷新同一份名单，显示其他成员最近保存的主阵容战力。 */
    private openMembers(): void {
        const guild = GuildModel.instance.snapshot?.guild;
        const role = this.args?.account.snapshot.role;
        if (guild && role) {
            GuildController.instance.list("", 1);
            void GlobalUI.instance.openChild(this, GuildMemberView, { guildId: guild.id, roleId: role.id }).catch(() => {});
        }
    }

    /** 审批只由大厅会长入口打开，实际权限仍由服务端校验。 */
    private openApplications(): void {
        const guild = GuildModel.instance.snapshot?.guild;
        const role = this.args?.account.snapshot.role;
        if (guild && role) {
            void GlobalUI.instance.openChild(this, GuildApprovalView, { guildId: guild.id, roleId: role.id }).catch(() => {});
        }
    }

    /** 入口任务复用大厅的会员校验与捐献窗。 */
    public openDonation(): void {
        this.openMemberFeature("donation");
    }

    /** 仅在当前已入会时打开功能窗，离开大厅后统一清理子窗。 */
    private openMemberFeature(feature: "shop" | "donation" | "history" | "ranking"): void {
        const guildId = GuildModel.instance.snapshot?.guild?.id;
        if (!guildId) {
            return;
        }
        const ui = GlobalUI.instance;
        const opening = feature === "shop" ? ui.openChild(this, GuildShopView, { guildId })
            : feature === "donation" ? ui.openChild(this, GuildDonationView, { guildId })
            : feature === "history" ? ui.openChild(this, GuildHistoryView, { guildId })
            : ui.openChild(this, GuildRankingView);
        void opening.catch(() => {
            // GlobalUI 统一反馈资源或绑定失败。
        });
    }

    /** 仅大厅当前公会成员能打开科技，页面关闭或变更公会由父子生命周期清理。 */
    private openTechnology(): void {
        const guildId = GuildModel.instance.snapshot?.guild?.id;
        const account = this.args?.account;
        if (!guildId || !account) {
            return;
        }
        void GlobalUI.instance.openChild(this, GuildTechnologyView, { guildId, account }).catch(() => {
            // GlobalUI 统一反馈资源或绑定失败。
        });
    }

    /** 当前大厅成员可以查看共享首领；副本随公会大厅关闭。 */
    public openDungeon(): void {
        const guildId = GuildModel.instance.snapshot?.guild?.id;
        if (guildId) {
            void GlobalUI.instance.openChild(this, GuildDungeonView, { guildId }).catch(() => {
                // GlobalUI 统一反馈资源或绑定失败。
            });
        }
    }

    /** 当前公会成员可查看世界首领预告和双榜，关大厅时一并释放页面。 */
    private openWorldBoss(): void {
        const guildId = GuildModel.instance.snapshot?.guild?.id;
        if (guildId) {
            void GlobalUI.instance.openChild(this, GuildWorldBossView, { guildId }).catch(() => {
                // GlobalUI 统一反馈资源或绑定失败。
            });
        }
    }

    /** 打开当前公会的战争地图，返回时保留父级大厅已同步的状态。 */
    private openWar(): void {
        const guildId = GuildModel.instance.snapshot?.guild?.id;
        if (guildId) {
            void GlobalUI.instance.openChild(this, GuildWarView, { guildId }).catch(() => {
                // GlobalUI 统一反馈资源或绑定失败。
            });
        }
    }

    /** 只有当前公会会长能提交新公告；关闭输入窗不会改动大厅文字。 */
    private editNotice(): void {
        const state = GuildModel.instance.snapshot;
        const guild = state?.guild;
        if (!guild || GuildController.instance.busy) {
            return;
        }
        if (!GuildModel.canApprove(state, this.args?.account.snapshot.role?.id)) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.leaderCanEdit"));
            return;
        }
        void GlobalUI.instance.openChild(this, TextInputView, {
            initialValue: guild.description ?? "",
            maxLength: GuildModel.noticeLimit,
            onConfirm: value => {
                const current = GuildModel.instance.snapshot;
                const description = value.trim();
                if (current?.guild?.id === guild.id && description !== (current.guild.description ?? "")) {
                    GuildController.instance.change({ action: "UPDATE_NOTICE", guildId: guild.id, description });
                }
            },
        }).catch(() => {
            // GlobalUI 负责开窗失败提示。
        });
    }

    /** 响应公会状态；跨越入会或退出边界时关闭旧子窗。 */
    private readonly render = (): void => {
        this.unschedule(this.render);
        const state = GuildModel.instance.snapshot;
        const guild = state?.guild;
        if ((guild && this._tabs!.active) || (state && !guild && this._hall!.active)) {
            GlobalUI.instance.closeChildren(this);
        }
        this._pageStates!.setState(guild ? "hall" : this.tab);
        if (guild) {
            this.tab = "recommend";
            this.submittedQuery = null;
            this.queryDraft = "";
            this.renderHall(guild, state!);
        } else {
            this.renderDirectory(state);
        }
    };

    /** 展示权威等级、经验、公告及会长的审批入口；回包未提供的数值不伪造。 */
    private renderHall(guild: GuildSummary, state: GuildState): void {
        const leader = state.members.find(member => member.leader);
        this._guildName!.string = guild.name;
        this._leader!.string = leader ? GlobalI18n.instance.t("guild.leaderName", leader.nickname) : "";
        this._guildLevel!.string = guild.level === undefined ? "" : GlobalI18n.instance.t("guild.levelHall", guild.level);
        this._experience!.string = guild.experience === undefined || guild.nextLevelExperience === undefined
            ? "" : `EXP：${guild.experience}/${guild.nextLevelExperience}`;
        this._memberCount!.string = GlobalI18n.instance.t("guild.memberCount", guild.memberCount, guild.capacity);
        const badge = guild.badgeId ?? 0;
        if (badge !== this.shownBadge) {
            this.shownBadge = badge;
            GlobalRes.setSprite(this._badge?.node ?? null, GuildBadgeUtils.source(badge));
        }
        const notice = guild.description ?? "";
        if (notice !== this.shownNotice) {
            this.shownNotice = notice;
            this._notice!.string = notice;
            this._notice!.updateRenderData(true);
            this._noticeScroll!.stopAutoScroll();
            this._noticeScroll!.scrollToTop(0);
        }
        const manager = GuildModel.canApprove(state, this.args?.account.snapshot.role?.id);
        this._applications!.node.active = manager;
        this._editNotice!.interactable = !GuildController.instance.busy;
    }

    /** 更新当前目录的查找草稿、分页状态及退会冷却。 */
    private renderDirectory(state: GuildState | null): void {
        const busy = GuildController.instance.busy;
        const tabIndex = this.tab === "recommend" ? 0 : this.tab === "create" ? 1 : 2;
        this._tabGroup!.select(this.tab, false);
        this._tabButtons.forEach((button, index) => { button.interactable = !busy && index !== tabIndex; });
        const searching = this.tab === "search";
        const directory = this.tab !== "create";
        const queried = !searching || this.submittedQuery !== null;
        const now = GlobalClock.instance.nowSeconds();
        const rejoinAt = state?.rejoinAtSeconds ?? 0;
        const remaining = now === null || rejoinAt <= 0 ? 0 : rejoinAt - now + 1;
        if (remaining > 0) {
            this.scheduleOnce(this.render, remaining);
        }
        const status = busy ? GlobalI18n.instance.t("guild.directoryLoading") : remaining > 0 ? GlobalI18n.instance.t("guild.leaveCooldown")
            : queried && !state?.guilds.length ? GlobalI18n.instance.t("guild.directoryEmpty") : "";
        this._status!.node.active = directory && !!status;
        this._status!.string = status;
        this._refresh!.interactable = !busy;
        this._search!.interactable = !busy;
        this._editQuery!.interactable = !!state && !busy;
        if (searching) {
            this.renderQuery();
        }
        this._previous!.node.active = directory && queried && !!state && state.page > 1;
        this._next!.node.active = directory && queried && !!state?.hasMore;
        this._previous!.interactable = !busy;
        this._next!.interactable = !busy;
        if (directory) {
            const list = searching ? this._searchList! : this._recommendList!;
            list.list.setData(queried && state
                ? state.guilds.map(guild => this.directoryRow(guild, state, busy))
                : []);
        }
    }

    /** 显示服务端提供的公会徽章、等级和人数；点击加入直接提交申请。 */
    private directoryRow(guild: GuildSummary, state: GuildState, disabled: boolean): GuildCellRow {
        const applied = state.appliedGuildIds.includes(guild.id);
        const full = guild.memberCount >= guild.capacity;
        return {
            title: guild.name,
            detail: GlobalI18n.instance.t("guild.memberCount", guild.memberCount, guild.capacity),
            levelText: guild.level === undefined ? "" : GlobalI18n.instance.t("guild.directoryLevel", guild.level),
            badgeId: guild.badgeId ?? 0,
            actionText: applied ? GlobalI18n.instance.t("guild.awaitApproval") : full ? GlobalI18n.instance.t("guild.full") : GlobalI18n.instance.t("guild.join"),
            action: applied || full || disabled ? undefined : () => this.joinGuild(guild.id),
        };
    }

    /** 冷却期间点击加入时显示剩余时间；其余情况直接交给服务端判定。 */
    private joinGuild(guildId: string): void {
        const rejoinAt = GuildModel.instance.snapshot?.rejoinAtSeconds ?? 0;
        const now = GlobalClock.instance.nowSeconds();
        if (rejoinAt > 0 && now !== null && rejoinAt >= now) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.rejoinWait", Math.ceil((rejoinAt - now + 1) / 60)));
            return;
        }
        GuildController.instance.change({ action: "APPLY", guildId });
    }

    /** 绑定当前虚拟格，滚出视口时由列表回收。 */
    private renderCell(node: Node, row: GuildCellRow): void {
        node.getComponent(GuildListCell)!.render(row);
    }
}
