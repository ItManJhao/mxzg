/**
 * 单屏主城：安全区和长背景随功能页切换显隐，公共顶底栏挂到应用注入的独立场景层。
 * 当前主城会话管理顶底栏、目录绑定、活动订阅与背景音乐，离开根页时一起释放。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { AccountState } from "../../account/data/AccountModelData";
import type { IHomeActions, IHomeView } from "../data/HomeViewData";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { _decorator, AudioSource, instantiate, Node, Prefab } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import { CityChromeView } from "../../city/ui/CityChromeView";
import { CityDirectoryBinding } from "./CityDirectoryBinding";
import { CityChromeShell } from "../../city/ui/CityChromeShell";
import { CityNavigationUtils } from "../../../game/config/CityNavigationUtils";
import { EntryGateUtils } from "../../../game/config/EntryGateUtils";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { BagModel } from "../../bag/BagModel";
import { BagEvent } from "../../bag/utils/BagEvent";
import { FirstRechargeModel } from "../../commerce/FirstRechargeModel";
import { CommercePacksModel } from "../../commerce/CommercePacksModel";
import { HeroPassController } from "../../commerce/HeroPassController";
import { HeroPassEvent } from "../../commerce/utils/HeroPassEvent";
import { AdventureDiaryController } from "../../commerce/AdventureDiaryController";
import { SevenDayTargetController } from "../../commerce/SevenDayTargetController";
import { SevenDayTargetEvent } from "../../commerce/utils/SevenDayTargetEvent";
import { AdventureDiaryEvent } from "../../commerce/utils/AdventureDiaryEvent";
import { RetentionModel } from "../../commerce/RetentionModel";
import { ComicBattleEvent } from "../../battle/utils/ComicBattleEvent";
import { RetentionEvent } from "../../commerce/utils/RetentionEvent";
import { TriggerGiftController } from "../../commerce/TriggerGiftController";
import { TriggerGiftEvent } from "../../commerce/utils/TriggerGiftEvent";
import { CommercePacksEvent } from "../../commerce/utils/CommercePacksEvent";
import { CommerceEvent } from "../../commerce/utils/CommerceEvent";
import { GuildModel } from "../../guild/GuildModel";
import { GuildWarController } from "../../guild/GuildWarController";
import { GuildWarModel } from "../../guild/GuildWarModel";
import { GuildWorldBossController } from "../../guild/GuildWorldBossController";
import { GuildWorldBossModel } from "../../guild/GuildWorldBossModel";
import { GuildEvent } from "../../guild/utils/GuildEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "remake-home",
    prefab: "bundles/module/home/prefabs/HomeView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("RemakeHomeView")
export class HomeView extends BaseView implements IHomeView {
    @property(Prefab) chromePrefab: Prefab | null = null;
    @property(Node) contentRoot: Node | null = null;
    @property(Node) backgroundRoot: Node | null = null;
    @property(Node) btnDirectory: Node | null = null;
    @property(Node) btnMainline: Node | null = null;
    /** ApplicationPages 按场景注入，顶底栏只跟随主城会话，不随内容区隐藏。 */
    public chromeHost: Node | null = null;
    private chrome: CityChromeView | null = null;
    private directory: CityDirectoryBinding | null = null;
    private role: AccountState["role"] = null;
    private actions: IHomeActions | null = null;
    private closed = false;
    /** 当前激活的底栏或由目录打开的功能页。 */
    private currentFeature: "city" | "hero" | "bag" | "battle" | "summon" | "market" | "dungeon" | "clan" | "fetter" | "arena" | "tower" | "blessing" = "city";
    /** 当前覆盖主城的公会全屏页，最后一个关闭后再恢复主城。 */
    private readonly guildActivities = new Set<"world-boss" | "guild-war">();
    private promotionVisible = false;
    private readonly comicStages = new Set<object>();
    /** 英雄详情将顶栏右侧资源切到英雄经验，离开时立即复原为钻石。 */
    private showHeroExperience = false;
    /** 主城加载后绑定的循环音源。进入战斗专属页面时停止，关主城时清理。 */
    private musicSource: AudioSource | null = null;

    get bottomNavigationHeight(): number { return this.chrome?.bottomNavigationHeight ?? 0; }

    private get cityVisible(): boolean {
        return !this.closed && !this.promotionVisible && this.currentFeature === "city" && this.guildActivities.size === 0;
    }

    /** 浮层竞技场关闭后恢复当前主城内容自己的音乐。 */
    public resumeVisibleMusic(): void {
        if (!this.closed) {
            this.syncMusic();
        }
    }

    /** 切换底栏内容页，刷新主城、活动入口、音乐与顶栏。英雄详情显示英雄经验。 */
    showFeature(
        id: "city" | "hero" | "bag" | "battle" | "summon" | "market" | "dungeon" | "clan" | "fetter" | "arena" | "tower" | "blessing",
        showHeroExperience = false,
    ): void {
        if (this.closed) return;
        this.currentFeature = id;
        this.showHeroExperience = showHeroExperience;
        this.syncMusic();
        this.refreshCityVisibility();
        GlobalUI.instance.closeById("role-profile");
        this.showNotice("");
        this.paintRole();
    }

    /** 记录公会活动的展示期，避免同时开关时提前恢复主城活动组。 */
    public showGuildActivity(activity: "world-boss" | "guild-war", visible: boolean): void {
        if (!this.closed) {
            if (visible) {
                this.guildActivities.add(activity);
            } else {
                this.guildActivities.delete(activity);
            }
            this.refreshCityVisibility();
        }
    }

    /** 商业化壳覆盖主城时保留底栏及其真实导航，退出后恢复当前功能页的顶栏。 */
    public showPromotion(visible: boolean): void {
        if (!this.closed && this.promotionVisible !== visible) {
            this.promotionVisible = visible;
            this.chrome?.setBottomNavigationOnly(visible || this.comicStages.size > 0);
            this.refreshCityVisibility();
        }
    }

    /** 刷新主城专有入口；返回主城时立即重新读取或显示当前赛程。 */
    private refreshCityVisibility(): void {
        const cityVisible = this.cityVisible;
        if (!cityVisible) {
            // 主城会话在切页时仍保留，目录的在途请求必须随入口隐藏一同撤销。
            GlobalUI.instance.closeById("city-directory");
        }
        if (this.contentRoot?.isValid && this.backgroundRoot?.isValid) {
            this.contentRoot.active = cityVisible;
            this.backgroundRoot.active = cityVisible;
        }
        this.chrome?.setCityExtras(cityVisible);
        this.refreshTriggerGiftShortcut();
        this.refreshHeroPassShortcut();
        this.refreshAdventureDiaryShortcut();
        this.refreshLoginShortcut();
        this.refreshSevenDayTargetShortcut();
        this.refreshWorldBossShortcut();
        this.syncGuildWarShortcut();
    }

    /** 打开主城，订阅资源和活动状态，按秒刷新公会活动倒计时。 */
    onOpen(): void {
        if (this.chrome) {
            return;
        }
        this.closed = false;
        this.ownListener(GlobalEvent.instance.on(BagEvent.BagUpdate, this, () => {
            if (this.showHeroExperience) {
                this.paintCurrencies();
            }
        }));
        this.ownListener(GlobalEvent.instance.on(GuildEvent.WorldBossSchedule, this, this.refreshWorldBossShortcut));
        this.ownListener(GlobalEvent.instance.on(GuildEvent.Updated, this, this.syncGuildWarShortcut));
        this.ownListener(GlobalEvent.instance.on(GuildEvent.WarUpdated, this, this.refreshGuildWarShortcut));
        this.onEvent(CommerceEvent.FirstRechargeUpdated, this.refreshFirstRechargeShortcut);
        this.onEvent(CommercePacksEvent.Changed, this.refreshDailyPurchaseShortcut);
        this.onEvent(TriggerGiftEvent.Changed, this.refreshTriggerGiftShortcut);
        this.onEvent(HeroPassEvent.Changed, this.refreshHeroPassShortcut);
        this.onEvent(SevenDayTargetEvent.Changed, this.refreshSevenDayTargetShortcut);
        this.onEvent(AdventureDiaryEvent.Changed, this.refreshAdventureDiaryShortcut);
        this.comicStages.clear();
        this.onEvent(ComicBattleEvent.Visible, ({ owner, visible }) => {
            if (visible) {
                this.comicStages.add(owner);
            } else {
                this.comicStages.delete(owner);
            }
            this.chrome?.setBottomNavigationOnly(this.comicStages.size > 0 || this.promotionVisible);
        });
        this.onEvent(RetentionEvent.Changed, this.refreshLoginShortcut);
        const activityTicker = setInterval(() => {
            this.refreshWorldBossShortcut();
            if (this.cityVisible) {
                GuildWarController.instance.refreshAtBoundary();
                this.refreshGuildWarShortcut();
            }
        }, 1000);
        this.ownListener(() => clearInterval(activityTicker));
        this.beginOpen();
        void this.openCity();
    }

    /** 在场景独立挂点装配公共栏；主城就绪前退出时撤销目录与公共栏监听。 */
    private async openCity(): Promise<void> {
        try {
            if (!this.chromePrefab || !this.chromeHost?.isValid || !this.contentRoot || !this.backgroundRoot
                || !this.btnDirectory || !this.btnMainline) {
                throw new Error("单屏主城缺少安全区、背景、入口或公共栏挂点");
            }
            this.directory = new CityDirectoryBinding(this, this.btnDirectory, {
                level: () => this.role?.level ?? 0,
                openFeature: id => this.actions?.openFeature(id),
            });
            this.ownListener(() => {
                this.directory?.dispose();
                this.directory = null;
            });
            this.onClick(this.btnMainline, () => this.actions?.openFeature("mainline"));
            const chromeNode = instantiate(this.chromePrefab);
            this.chrome = chromeNode.getComponent(CityChromeView);
            if (!this.chrome) {
                chromeNode.destroy();
                throw new Error("公共栏预制体缺少 CityChromeView");
            }
            chromeNode.parent = this.chromeHost;
            this.chrome.runOpen({
                onTab: id => this.actions?.openFeature(id),
                actions: {
                    openActivity: () => this.actions?.openFeature("activity"),
                    openFirstRecharge: () => this.actions?.openFeature("first-recharge"),
                    openDailyPurchase: () => this.actions?.openFeature("daily-purchase"),
                    openTriggerGift: () => this.actions?.openFeature("trigger-gift"),
                    openHeroAdvice: () => this.actions?.openFeature("hero-advice"),
                    openHeroPass: () => this.actions?.openFeature("hero-pass"),
                    openAdventureDiary: () => this.actions?.openFeature("adventure-diary"),
                    openSevenDayTarget: () => this.actions?.openFeature("goal7"),
                    openSevenDayLogin: () => this.actions?.openFeature("seven-day-login"),
                    openMonthCard: () => this.actions?.openFeature("month-card"),
                    openMonthFund: () => this.actions?.openFeature("month-fund"),
                    openPrivilegeShop: () => this.actions?.openFeature("privilege-shop"),
                    openWorldBoss: () => this.actions?.openFeature("act_clan_boss"),
                    openGuildWar: () => this.actions?.openFeature("act_clan_gvg"),
                    openVideo: () => this.actions?.openFeature("video-hall"),
                    openMore: () => this.actions?.openFeature("more"),
                    openMail: () => this.actions?.openFeature("mail"),
                    openFriend: () => this.actions?.openFeature("main_friend"),
                    openQuest: () => this.actions?.openFeature("quest"),
                    openRanking: () => this.actions?.openFeature("main_rank"),
                    openChat: () => this.actions?.openFeature("chat"),
                },
            });
            this.refreshFirstRechargeShortcut();
            this.refreshDailyPurchaseShortcut();
            this.refreshCityVisibility();
            const avatar = this.chrome.avatar;
            if (!avatar) throw new Error("顶栏头像入口未绑定");
            const openProfile = () => { if (this.role) this.actions?.openFeature("role-profile"); };
            this.onClick(avatar, openProfile);
            const shell = chromeNode.getComponent(CityChromeShell);
            if (shell?.monthCard) shell.monthCard.active = false;
            if (shell?.btnAddGold) {
                this.onClick(shell.btnAddGold, () => this.actions?.openFeature("currency"));
            }
            if (shell?.btnAddGem) {
                this.onClick(shell.btnAddGem, () => {
                    this.actions?.openFeature(this.showHeroExperience ? "currency" : "recharge-shop");
                });
            }
            this.paintRole();
            await this.chrome.whenReady();
            if (this.closed || !this.node?.isValid) {
                return;
            }
            this.finishOpen();
            void this.loadMusic();
        } catch (error) {
            if (!this.closed) {
                GlobalLog.shared.classified("MODULE", "error", "HomeView", "主城初始化失败：" + String(error));
                this.disposeChrome();
                // 不能把失败报告为就绪，否则第二段进度会显示成功并撤去加载层。
                this.failOpen(error instanceof Error ? error : new Error(String(error)));
            }
        }
    }

    /** 首充入口读取当前角色状态，跨页返回仍沿用已完成的显隐结果。 */
    private refreshFirstRechargeShortcut(): void {
        this.chrome?.setFirstRechargeVisible(FirstRechargeModel.instance.entryVisible);
    }

    private refreshDailyPurchaseShortcut(): void {
        this.chrome?.setDailyPurchaseVisible(CommercePacksModel.instance.entryVisible);
    }

    /** 切换场景内容或收到战令状态时，只投影当前角色的准入。 */
    private refreshHeroPassShortcut(): void {
        const pass = HeroPassController.instance;
        this.chrome?.setHeroPassVisible(this.cityVisible && !!pass.model.availableAt(pass.nowMs));
    }

    /** 只显示服务端已开启且当前角色可进入的日记。 */
    private refreshAdventureDiaryShortcut(): void {
        const diary = AdventureDiaryController.instance;
        this.chrome?.setAdventureDiaryVisible(this.cityVisible && !!diary.model.availableAt(diary.nowMs));
    }

    private refreshSevenDayTargetShortcut(): void {
        const target = SevenDayTargetController.instance;
        this.chrome?.setSevenDayTargetVisible(this.cityVisible && !!target.model.availableAt(target.nowSeconds));
    }

    private refreshLoginShortcut(): void {
        this.chrome?.setSevenDayLoginVisible(this.cityVisible && !!RetentionModel.instance.state?.sevenDayLogin.visible);
    }

    /** 按当前有效礼包的最近截止时间更新右侧活动入口。 */
    private refreshTriggerGiftShortcut(): void {
        const gift = TriggerGiftController.instance;
        this.chrome?.setTriggerGiftDeadline(this.cityVisible ? gift.model.nextExpiry(gift.nowMs) : undefined);
    }

    /** 读取旧版主城原曲，异步返回时仅给仍打开且存活的页面创建音源。 */
    private async loadMusic(): Promise<void> {
        try {
            const clip = await ResourceAssetsUtils.forNode(this.node).loadPath("audio/bgm-main-city", "AudioClip");
            if (this.closed || !this.node?.isValid) {
                return;
            }
            const source = this.node.addComponent(AudioSource);
            source.clip = clip;
            source.loop = true;
            this.musicSource = source;
            this.syncMusic();
        } catch (error) {
            if (!this.closed) {
                GlobalLog.shared.warnOnce("MODULE", "HomeView", "CITY_MUSIC", String(error));
            }
        }
    }

    /** 进入各自持有音源的功能区域后暂停主城配乐。 */
    private syncMusic(): void {
        const source = this.musicSource;
        if (!source) {
            return;
        }
        if (this.currentFeature === "battle" || this.currentFeature === "dungeon" || this.currentFeature === "clan"
            || this.currentFeature === "arena" || this.currentFeature === "tower") {
            AudioPreferences.stopMusic(source);
        } else {
            AudioPreferences.playMusic(source);
        }
    }

    /** 页面绑定提供已开放的功能入口；头像及详情按钮由所属实例统一清理。 */
    bind(actions: IHomeActions): () => void {
        this.actions = actions;
        this.paintRole();
        return () => { if (this.actions === actions) this.actions = null; };
    }
    /** 订阅唯一角色状态，刷新顶栏，资料弹窗独立订阅同一状态，不追加角色查询。 */
    render(state: AccountState): void {
        this.role = state.role;
        this.directory?.refresh();
        if (!state.role) GlobalUI.instance.closeById("role-profile");
        this.syncGuildWarShortcut();
        this.paintRole();
    }

    /** 转交当前页面的操作反馈；空串与已关闭页面不改变其他页面的全局提示队列。 */
    showNotice(text: string): void {
        if (!this.closed && text.trim()) {
            GlobalUI.instance.toast(text);
        }
    }

    /** 从统一快照刷新角色资料和战力，并按等级更新世界首领入口及底栏开放状态。 */
    private paintRole(): void {
        const role = this.role;
        if (!role || !this.chrome) return;
        this.chrome.setIdentity(role.nickname, "");
        this.chrome.setLevelBadge(String(role.level));
        this.chrome.setExperience(role.basics?.experience, role.basics?.experienceToNextLevel);
        this.paintCurrencies();
        this.chrome.setPower(role.power === undefined ? "" : String(role.power));
        RolePortraitUtils.paint(this.chrome.avatarFace, this.chrome.avatarBorder, role.basics?.headId, role.basics?.borderId);
        this.refreshWorldBossShortcut();
        const selectedTab = ["summon", "market", "arena", "tower", "blessing"].includes(this.currentFeature) ? "city" : this.currentFeature;
        this.chrome.setTabs(["city", "hero", "bag", "battle", "dungeon", "clan", "fetter"].map(id => {
            const gated = id === "dungeon" || id === "clan";
            const gate = gated ? CityNavigationUtils.bottomGate(id) : undefined;
            const gateOpen = !gated || !!gate && EntryGateUtils.isEntryOpen(gate, role.level, 0);
            const available = id === "city" || (this.actions?.availableFeatures?.includes(id) && gateOpen);
            return {
                id,
                text: "",
                state: id === selectedTab ? "selected" : available ? "open" : "locked",
                lockLevel: gate?.level,
            };
        }));
    }

    /** 只在可见主城为达级角色读取赛程，倒计时以校准后的服务器时间为准。 */
    private refreshWorldBossShortcut(): void {
        const role = this.role;
        const chrome = this.chrome;
        if (!chrome || !this.cityVisible) {
            return;
        }
        const gate = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, "act_clan_boss");
        if (!role || !gate || !EntryGateUtils.isEntryOpen(gate, role.level, 0)) {
            chrome.setWorldBossShortcut(false, "");
            return;
        }
        GuildWorldBossController.instance.refreshCitySchedule();
        const schedule = GuildWorldBossModel.instance.schedule;
        const now = GlobalClock.instance.nowSeconds();
        if (!schedule?.eligible || now === null || now >= schedule.nextStageTime) {
            chrome.setWorldBossShortcut(schedule?.eligible === true, "");
            return;
        }
        if (schedule.stage === "IDLE") {
            chrome.setWorldBossShortcut(true, GlobalI18n.instance.t("city.ends"));
            return;
        }
        const formatKey = schedule.stage === "FORECAST" ? "city.startIn"
            : schedule.stage === "CHALLENGE" ? "city.fightEnds" : "city.raidEnds";
        chrome.setWorldBossShortcut(true, formatKey, schedule.nextStageTime);
    }

    /** 主城没有遮挡且会籍有效时订阅公会战赛程，其他时候由玩法窗口自行读取。 */
    private syncGuildWarShortcut(): void {
        const guild = GuildModel.instance.snapshot?.guild;
        const gate = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, "act_clan_gvg");
        const guildId = this.cityVisible && this.role && guild && guild.name === this.role.guildName
            && gate && EntryGateUtils.isEntryOpen(gate, this.role.level, 0) ? guild.id : null;
        GuildWarController.instance.setShortcutGuild(guildId);
        this.refreshGuildWarShortcut();
    }

    /** 仅当权威回包处于本轮活动日时显示主城公会战入口。 */
    private refreshGuildWarShortcut(): void {
        if (!this.chrome || !this.cityVisible) {
            return;
        }
        const state = GuildWarModel.instance.snapshot;
        const now = GlobalClock.instance.nowSeconds();
        if (!state || state.guildId !== GuildModel.instance.snapshot?.guild?.id || state.roundStartSeconds === 0
            || now === null || now >= state.nextStageTime || state.stage === "REST" || state.stage === "LOCKED") {
            this.chrome.setGuildWarShortcut(false, "");
            return;
        }
        if (state.matchStatus === "MATCHING") {
            this.chrome.setGuildWarShortcut(true, GlobalI18n.instance.t("city.matching"));
        } else if (state.stage === "FIGHTING") {
            this.chrome.setGuildWarShortcut(true, GlobalI18n.instance.t("42040"));
        } else {
            const key = state.stage === "PREPARE" ? "city.formationTime" : "city.adjustTime";
            this.chrome.setGuildWarShortcut(true, key, state.nextStageTime);
        }
    }

    /** 顶栏按旧界面缩写大额资源；不影响账号／背包中的原始余额。 */
    private paintCurrencies(): void {
        if (this.role && this.chrome) {
            const secondary = this.showHeroExperience ? BagModel.instance.quantity(900101) : this.role.diamonds;
            this.chrome.setCurrencies(LocalizedNumberUtils.formatCompact(this.role.gold), LocalizedNumberUtils.formatCompact(secondary), this.showHeroExperience);
        }
    }

    /** 退出主城时归还公会战订阅，结束倒计时、音乐和导航按钮监听。 */
    onClose(): void {
        if (this.closed) return;
        this.closed = true;
        this.guildActivities.clear();
        this.promotionVisible = false;
        GuildWarController.instance.setShortcutGuild(null);
        if (this.musicSource) {
            AudioPreferences.stopMusic(this.musicSource);
            this.musicSource = null;
        }
        this.failOpen(new Error("页面已关"));
        GlobalUI.instance.closeById("role-profile");
        this.disposeChrome();
    }

    /** 顶底栏不在主城子树中，主动释放本会话实例，避免迟到关闭波及新会话。 */
    private disposeChrome(): void {
        const chrome = this.chrome;
        this.chrome = null;
        if (!chrome) {
            return;
        }
        const root = chrome.node;
        try {
            chrome.runDispose();
        } finally {
            if (root?.isValid) {
                root.active = false;
                root.destroy();
            }
        }
    }

    /** 直接销毁主城节点时，先释放公共栏，再交给基类清理目标监听和页面适配器。 */
    onDestroy(): void {
        try { this.onClose(); }
        finally { super.onDestroy(); }
    }
}
