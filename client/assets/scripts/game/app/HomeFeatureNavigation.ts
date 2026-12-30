/**
 * 主城功能入口协调：把底栏意图交给GlobalUI，处理真实慢开提示、加载取消、重试和返回主城。
 * 由当前场景的 ApplicationPages 持有，复用账号准入和页面宿主，不复制玩家数据。
 */
import { GlobalEvent } from "../../kernel/framework/GlobalEvent";
import { HeroFashionEvent } from "../../features/fashion/utils/HeroFashionEvent";
import { HeroAstrolabeEvent } from "../../features/astrolabe/utils/HeroAstrolabeEvent";
import { HeroTalentEvent } from "../../features/hero/utils/HeroTalentEvent";
import { BagEvent } from "../../features/bag/utils/BagEvent";
import { DragonEvent } from "../../features/dragon/utils/DragonEvent";
import { MagicCubeEvent } from "../../features/magiccube/utils/MagicCubeEvent";
import { TimeTempleEvent } from "../../features/timetemple/utils/TimeTempleEvent";
import type { DragonArgs } from "../../features/dragon/data/DragonData";
import type { TimeTempleArgs } from "../../features/timetemple/data/TimeTempleData";
import { HadesController } from "../../features/hades/HadesController";
import { FloatingIslandsController } from "../../features/floating/FloatingIslandsController";
import { TimeTowerController } from "../../features/timetower/TimeTowerController";
import { FLOATING_ISLANDS_RULES } from "../config/FloatingIslandsRules.generated";
import { TIME_TOWER_RULES } from "../config/TimeTowerRules.generated";
import { BlackMarketController } from "../../features/blackmarket/BlackMarketController";
import { BLACK_MARKET_FLOATING, BLACK_MARKET_TIME_TOWER } from "../../features/blackmarket/data/BlackMarketData";
import { RuinsEvent } from "../../features/ruins/utils/RuinsEvent";
import { HeroGodEquipmentController } from "../../features/hero/HeroGodEquipmentController";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { ChatShareUtils } from "../../features/chat/utils/ChatShareUtils";
import type { ChatWorldViewArgs } from "../../features/chat/data/ChatViewData";
import "../../features/hero/ui/HeroCreationView";
import type { BaseView } from "../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { CityNavigationUtils } from "../config/CityNavigationUtils";
import { SmithJewelUtils } from "../../features/smith/utils/SmithJewelUtils";
import { CityDirectoryUtils } from "../../features/home/utils/CityDirectoryUtils";
import { EntryGateUtils } from "../config/EntryGateUtils";
import { ProjectConfigStore } from "../config/ProjectConfigStore";
import { GlobalConfig } from "../config/GlobalConfig";
import type { AccountModel } from "../../features/account/AccountModel";
import type { ChatNoticeDestination } from "../../features/chat/data/ChatData";
import type { FriendEntry } from "../../features/friend/data/FriendData";
import { GuildModel } from "../../features/guild/GuildModel";
import type { QuestTab } from "../../features/quest/data/QuestState";
import type { DailyDungeonKind } from "../protocol/Protocol";
import { DAILY_DUNGEON_ENTRIES } from "../../features/dungeon/data/DailyDungeonData";
import { VipModel } from "../../features/vip/VipModel";

/** 导航需要的页面操作；不包含资源获取或业务协议。 */
interface FeatureUi {
    /** 保留最新打开意图，取消被新意图替代的在途页面。 */
    keepOnly(id: string): void;

    /** 等待页面完成自身准备；失败和取消保持Promise拒绝。 */
    openById(id: string, args?: unknown): Promise<unknown>;

    /** 将当前功能页交还主城，返回是否处理成功。 */
    back(): boolean;
}

/** 应用提供的当前页面、准入和提示入口，不向导航暴露账号凭证。 */
interface FeatureHost {
    /** 提供副本大厅需要的实时角色等级，独立导航测试可以省略。 */
    readonly account?: AccountModel;
    /** 当前已显示页面；尚未显示时返回null。 */
    current(): string | null;

    /** 应用仍存活、身份已就绪且玩家已确认进入时返回true。 */
    authorized(): boolean;

    /** 将加载与失败提示交给现有主城显示。 */
    notice(text: string): void;
    /** 竞技场关闭时恢复原内容页持有的音乐。 */
    resumeMusic?(): void;
    /** 从召唤页直达推荐窗口的布阵页签。 */
    openLineups?(owner: BaseView): void;
    openDragon?(args: DragonArgs): void;
    openMagicCube?(): void;
    openTimeTemple?(args: TimeTempleArgs): void;
    openAstrolabe?(owner: BaseView): void;
    openPrayer(owner: BaseView): void;
    openOnlineReward?(owner: BaseView): void;
}

/** 功能页占用主城的内容区域；地图进入的玩法仍点亮主城导航。 */
type FeatureTab = "hero" | "bag" | "battle" | "summon" | "market" | "dungeon" | "clan" | "fetter" | "arena" | "tower" | "blessing";

interface FeatureDestinationArgs {
    readonly shopType?: number;
    readonly productId?: number;
    readonly fromAncient?: boolean;
    readonly initialDungeon?: DailyDungeonKind;
    readonly smithTab?: "spirit" | "god" | "jewel";
    readonly opened?: (view: unknown) => void;
}

/** 主城点击目标、页面和内容区域对应关系。 */
const routes: Readonly<Record<string, { page: string; titleKey: string; tab: FeatureTab }>> = {
    "hero-info": {page: "hero-info", titleKey: "city.heroInfo", tab: "hero"},
    hero: {page: "hero", titleKey: "city.hero", tab: "hero"},
    bag: {page: "bag", titleKey: "city.bag", tab: "bag"},
    battle: {page: "remake-campaign", titleKey: "city.battle", tab: "battle"},
    main_summon: {page: "first-summon", titleKey: "2807", tab: "summon"},
    main_hero_make: {page: "hero-creation", titleKey: "4304", tab: "summon"},
    main_shop: {page: "market", titleKey: "city.market", tab: "market"},
    main_black_market: {page: "black-market", titleKey: "4322", tab: "market"},
    main_altar: {page: "altar", titleKey: "4310", tab: "hero"},
    main_hero_palace: {page: "hero-palace", titleKey: "4327", tab: "summon"},
    main_prophet_tree: {page: "prophet-tree", titleKey: "4311", tab: "summon"},
    main_blessingpool: {page: "blessing-pool", titleKey: "city.blessing", tab: "blessing"},
    smith: {page: "smith", titleKey: "4308", tab: "market"},
    dungeon: {page: "dungeon-hall", titleKey: "city.hall", tab: "dungeon"},
    "gold-dungeon": {page: "gold-dungeon", titleKey: "city.daily", tab: "dungeon"},
    dreamland: {page: "dreamland", titleKey: "city.dream", tab: "dungeon"},
    trial: {page: "trial", titleKey: "city.trial", tab: "dungeon"},
    rainbow: {page: "rainbow", titleKey: "city.rainbow", tab: "dungeon"},
    shelter: {page: "shelter", titleKey: "shelter.title", tab: "dungeon"},
    "ancient-battlefield": {page: "ancient-battlefield", titleKey: "ruins.ancient", tab: "dungeon"},
    ruins: {page: "ruins", titleKey: "ruins.title", tab: "dungeon"},
    hades: {page: "hades", titleKey: "hades.title", tab: "dungeon"},
    floating: {page: "floating", titleKey: "floating.title", tab: "dungeon"},
    timetower: {page: "timetower", titleKey: "timetower.title", tab: "dungeon"},
    arena: {page: "arena", titleKey: "4313", tab: "arena"},
    tower: {page: "tower", titleKey: "4316", tab: "tower"},
    clan: {page: "guild", titleKey: "city.clan", tab: "clan"},
    fetter: {page: "vip", titleKey: "city.fetter", tab: "fetter"},
};

/** 旧策划任务的跳转目标与现已开放的页面入口。 */
const questDestinations: Readonly<Record<string, string | undefined>> = {
    main_battle: "battle",
    main_chapter: "battle",
    main_hero: "hero",
    main_summon: "main_summon",
    main_pvp: "arena",
    main_fantasy_tower: "tower",
    main_clan: "clan",
    main_shop: "main_shop",
    main_black_market: "main_black_market",
    main_talent_shop: "main_talent_shop",
    main_altar: "main_altar",
    main_prophet_tree: "main_prophet_tree",
    main_blessingpool: "main_blessingpool",
    main_pub_task: "main_pub_task",
    main_smith_shop: "smith",
    main_smith_shop_gem: "main_smith_shop_gem",
    main_mission: "gold-dungeon",
    main_infinite: "dreamland",
    main_proving_lang: "trial",
    main_chsd: "rainbow",
    main_dungeon: "shelter",
    main_friend: "main_friend",
};

/** 管理最新功能打开意图，加载失败时保留已显示的主城或功能页。 */
export class HomeFeatureNavigation {
    /** 从已登记的页面导出底栏开放状态；英雄详情与英雄列表只点亮同一个页签。 */
    public static readonly tabs = Object.freeze(
        Array.from(new Set(Object.values(routes).map(route => route.tab)))
            .filter(tab => tab !== "summon" && tab !== "market" && tab !== "arena" && tab !== "tower" && tab !== "blessing"),
    );

    /** 同次打开仍在等待350毫秒后才提示；缓存瞬开不把资源复用误报成重新准备。 */
    private static readonly loadingNoticeDelayMs = 350;
    /** 功能打开意图代次；新点击、身份重置和销毁时递增，拒绝旧提示与重开。 */
    private epoch = 0;
    /** true表示所属应用已退出，不再处理页面打开或迟到结果。 */
    private disposed = false;
    /** 当前开页意图的慢开计时器；完成、失败、替换、返回、身份重置或销毁时撤销，触发后清空。 */
    private loadingNoticeTimer: ReturnType<typeof setTimeout> | null = null;

    private readonly stopAstrolabe: () => void;
    private readonly stopTalentShop: () => void;
    private readonly stopItemStall: () => void;
    private readonly stopDragon: () => void;
    private readonly stopFashion: () => void;
    private readonly stopWatch: () => void;
    private readonly stopCubeStall: () => void;
    private readonly stopTimeTemple: () => void;
    private readonly stopRuins: () => void;

    /**
     * 保存应用注入的页面操作与状态读取口，不订阅账号或自行加载资源。
     * @param ui 当前应用使用的统一页面管理器。
     * @param host 应用提供的准入、当前页面和主城提示。
     */
    constructor(private readonly ui: FeatureUi, private readonly host: FeatureHost) {
        // 英雄详情返回时会无参重建名册，入口按应用生命周期统一接收。
        this.stopAstrolabe = GlobalEvent.instance.on(HeroAstrolabeEvent.OpenRequested, this, owner => {
            if (this.host.current() === "hero" && this.host.authorized()) {
                this.host.openAstrolabe?.(owner);
            }
        });
        this.stopTalentShop = GlobalEvent.instance.on(HeroTalentEvent.ShopRequested, this, () => this.open("main_talent_shop"));
        this.stopItemStall = GlobalEvent.instance.on(BagEvent.OpenItemStall, this, () => this.open("main_black_market"));
        this.stopFashion = GlobalEvent.instance.on(HeroFashionEvent.STALL, this,
            shopType => this.open("main_black_market", { shopType }));
        this.stopWatch = GlobalEvent.instance.on(TimeTempleEvent.WATCH, this, () => this.open("main_black_market"));
        this.stopCubeStall = GlobalEvent.instance.on(MagicCubeEvent.STALL, this,
            () => this.open("main_black_market", { shopType: 100800 }));
        this.stopTimeTemple = GlobalEvent.instance.on(TimeTempleEvent.OPEN, this, args => {
            if (this.host.authorized()) {
                this.host.openTimeTemple?.(args);
            }
        });
        this.stopDragon = GlobalEvent.instance.on(DragonEvent.OPEN, this, args => {
            if (this.host.authorized()) {
                this.host.openDragon?.(args);
            }
        });
        this.stopRuins = GlobalEvent.instance.on(RuinsEvent.Navigate, this, id => {
            if (id === "ancient-shelter") {
                this.open("shelter", { fromAncient: true });
            } else {
                this.open(id);
            }
        });
    }

    /** 返回功能页占用的主城内容区域，登录和主城地图返回 null。 */
    public static tabForPage(page: string | null): FeatureTab | null {
        return Object.values(routes).find(route => route.page === page)?.tab ?? null;
    }

    /** 英雄推荐与七日目标沿用任务跳转及主城准入，精灵合成直接定位铁匠铺分签。 */
    public openConfiguredDestination(arg: string): boolean {
        const route = arg === "main_hero_make" || arg === "main_fetter" ? arg : questDestinations[arg];
        if (!route) {
            this.host.notice(GlobalI18n.instance.t("city.unavailable"));
            return false;
        }
        return this.open(route, route === "smith" ? { smithTab: "spirit" } : {});
    }

    /** 转交主城入口与任务跳转；满女神 VIP 后底栏进入培养，保留原返回路径。 */
    open(id: string, destination?: FeatureDestinationArgs): boolean {
        if (id === "main_hero_pernute" || id === "main_magic_cube") {
            if (this.disposed || !this.host.authorized()) {
                return false;
            }
            if (id === "main_magic_cube") {
                this.host.openMagicCube?.();
            } else {
                this.host.openTimeTemple?.({ tab: "switch" });
            }
            return true;
        }
        if (id === "main_talent_shop" || id === "video-hall") {
            if (this.disposed || !this.host.authorized()) {
                return false;
            }
            const video = id === "video-hall";
            if (video && !this.canOpenVideo()) {
                // 主城点击已反馈等级条件，不能再由首页兜底显示暂停提示。
                return !destination;
            }
            void this.ui.openById(video ? "video-hall" : "talent-shop").catch(error => {
                if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                    this.host.notice(GlobalI18n.instance.t("city.retry", GlobalI18n.instance.t(video ? "video.title" : "talentShop.title")));
                }
            });
            return true;
        }
        if (id === "quest") {
            return this.openQuest("daily");
        }
        if (id === "main_rank") {
            return this.openRanking();
        }
        if (id === "act_clan_boss" || id === "act_clan_gvg") {
            return this.openGuildActivity(id);
        }
        if (id === "chat") {
            return this.openChat();
        }
        if (id === "cafe" || id === "main_cafe" || id === "main_pub_task") {
            return this.openTavernDispatch();
        }
        if (id === "main_friend" || id === "mail" || id === "main_mail") {
            return this.openSocial(id === "main_friend" ? "friend" : "mail");
        }
        if (id === "mainline") {
            id = "battle";
        }
        if (id === "main_fetter" || (id === "fetter" && (VipModel.instance.state?.level ?? 0) >= 13)) {
            return this.openGoddess();
        }
        if (id === "main_pvp") {
            id = "arena";
        }
        if (id === "main_fantasy_tower") {
            id = "tower";
        }
        if (id === "main_smith_shop_gem") {
            return this.open("smith", { smithTab: "jewel" });
        }
        if (id === "main_smith_shop") {
            id = "smith";
        }
        if (id === "main_chsd") {
            id = "rainbow";
        }
        if (id === "main_dungeon") {
            id = "shelter";
        }
        const route = Object.prototype.hasOwnProperty.call(routes, id) ? routes[id] : undefined;
        if (id !== "city" && !route) {
            return false;
        }
        if (this.disposed || !this.host.authorized()) {
            return !destination;
        }
        const shopLevel = destination?.shopType === BLACK_MARKET_FLOATING ? FLOATING_ISLANDS_RULES.shopLevel
            : destination?.shopType === BLACK_MARKET_TIME_TOWER ? TIME_TOWER_RULES.shopLevel : 0;
        if (id === "main_black_market" && (this.host.account?.snapshot.role?.level ?? 0) < shopLevel) {
            this.host.notice(GlobalI18n.instance.t("city.levelGate", shopLevel));
            return false;
        }
        if (id === "floating" && FloatingIslandsController.instance.gateCode) {
            this.host.notice(GlobalI18n.instance.t("floating.failure." + FloatingIslandsController.instance.gateCode));
            return !destination;
        }
        if (id === "timetower" && TimeTowerController.instance.gateCode) {
            this.host.notice(GlobalI18n.instance.t("timetower.failure." + TimeTowerController.instance.gateCode));
            return !destination;
        }
        if (id === "hades" && HadesController.instance.gateCode) {
            this.host.notice(GlobalI18n.instance.t("hades.failure." + HadesController.instance.gateCode));
            return !destination;
        }
        if (id === "ruins") {
            const gate = HeroGodEquipmentController.instance.gate();
            if (gate) {
                this.host.notice(gate);
                return !destination;
            }
        }
        if ((id === "dungeon" || id === "clan") && !this.canOpenGatedTab(id)) {
            return !destination;
        }
        if ((id === "gold-dungeon" || id === "dreamland" || id === "trial" || id === "rainbow" || id === "shelter" || id === "ancient-battlefield"
            || id === "arena" || id === "tower"
            || id === "main_black_market" || id === "main_altar" || id === "main_hero_palace" || id === "main_prophet_tree" || id === "main_blessingpool" || id === "smith")
            && !this.canOpenPlay(id)) {
            return !destination;
        }
        if (id === "smith" && destination?.smithTab === "jewel") {
            const gate = SmithJewelUtils.combineGate(this.host.account?.snapshot.role?.level ?? 0);
            if (gate) {
                this.host.notice(gate);
                return false;
            }
        }
        if (id === "gold-dungeon" && destination?.initialDungeon && !this.canOpenDailyKind(destination.initialDungeon)) {
            return false;
        }
        if (id === "arena") {
            return this.openArena();
        }
        if (!route) {
            this.reset();
            this.ui.keepOnly("remake-home");
            this.ui.back();
            this.host.notice("");
            return true;
        }
        const {page, titleKey} = route;
        const title = GlobalI18n.instance.t(titleKey);
        if (this.host.current() === page && !(id === "smith" && destination?.smithTab)) {
            this.reset();
            this.ui.keepOnly(page);
            // 从其它货架的物品说明返回同一黑市页面时，不会再走页面 onOpen。
            if (id === "main_black_market" && shopLevel) {
                BlackMarketController.instance.selectShop(destination.shopType);
            }
            this.host.notice("");
            return true;
        }
        this.clearLoadingNotice();
        const epoch = ++this.epoch;
        this.loadingNoticeTimer = setTimeout(() => {
            this.loadingNoticeTimer = null;
            if (this.accepts(epoch) && this.host.current() !== page) {
                this.host.notice(GlobalI18n.instance.t("city.preparePage", title));
            }
        }, HomeFeatureNavigation.loadingNoticeDelayMs);
        this.ui.keepOnly(page);
        let args: unknown;
        if (id === "dungeon") {
            args = { account: this.host.account, openDailyDungeon: () => this.open("gold-dungeon"),
                openDreamland: () => this.open("dreamland"), openTrial: () => this.open("trial"),
                openRainbow: () => this.open("rainbow"), openShelter: () => this.open("shelter") };
        } else if (id === "gold-dungeon") {
            args = { account: this.host.account, backToHall: () => this.open("dungeon"), initialKind: destination?.initialDungeon };
        } else if (id === "dreamland") {
            args = { backToHall: () => this.open("dungeon") };
        } else if (id === "trial") {
            args = { backToHall: () => this.open("dungeon"), openShop: () => this.openTrialShop() };
        } else if (id === "ancient-battlefield") {
            args = {
                backToHome: () => this.open("city"),
                openHades: () => this.open("hades"),
                hadesGate: () => HadesController.instance.gateCode,
                openFloating: () => this.open("floating"),
                floatingGate: () => FloatingIslandsController.instance.gateCode,
                openTimeTower: () => this.open("timetower"),
                timeTowerGate: () => TimeTowerController.instance.gateCode,
            };
        } else if (id === "hades" || id === "floating" || id === "timetower") {
            args = { backToHome: () => this.open("ancient-battlefield") };
        } else if (id === "shelter") {
            args = { account: this.host.account, backToHall: () => this.open(destination?.fromAncient ? "ancient-battlefield" : "dungeon") };
        } else if (id === "rainbow") {
            args = { account: this.host.account, backToHall: () => this.open("dungeon"),
                openArena: () => this.open("arena") };
        } else if (id === "main_summon") {
            args = { openAdvice: this.host.openLineups, openPrayer: this.host.openPrayer };
        } else if (id === "main_shop") {
            args = this.host.account;
        } else if (id === "main_black_market") {
            args = { shopType: destination?.shopType, productId: destination?.productId,
                account: this.host.account, backToCity: () => this.open("city") };
        } else if (id === "smith") {
            args = { account: this.host.account, backToCity: () => this.open("city"),
                openFeature: (featureId: string) => this.open(featureId), tab: destination?.smithTab };
        } else if (id === "bag") {
            args = { openSmith: (tab: "spirit" | "god") => this.open("smith", { smithTab: tab }),
                openHero: () => this.open("hero"), openTalentShop: () => this.open("main_talent_shop") };
        } else if (id === "clan") {
            args = { account: this.host.account };
        } else if (id === "fetter") {
            args = { openFeature: (featureId: string) => this.open(featureId) };
        } else if (id === "battle") {
            args = { openQuest: () => this.openQuest("daily"), openOnlineReward: this.host.openOnlineReward };
        }
        void this.ui.openById(page, args).then(view => {
            this.clearLoadingNotice(epoch);
            if (this.accepts(epoch)) {
                this.host.notice("");
                destination?.opened?.(view);
            }
        }).catch(error => {
            this.clearLoadingNotice(epoch);
            if (!this.accepts(epoch)) {
                return;
            }
            if (GlobalUI.isOpenCancelled(error)) {
                // 快速切回同一功能可能仍共享上一份已取消任务，只为最新有效意图重试。
                this.open(id, destination);
                return;
            }
            const reason = error instanceof Error ? error.stack || error.message : String(error);
            GlobalLog.shared.classified("APP", "warn", "HomeFeatureNavigation", page + "打开失败：" + reason);
            if (!GlobalUI.isFailureReported(error)) {
                this.host.notice(GlobalI18n.instance.t("city.retryPage", title));
            }
        });
        return true;
    }

    /** 竞技场覆盖主城和其他任务来源，关闭后恢复原内容页音乐。 */
    private openArena(): boolean {
        void this.ui.openById("arena", {
            account: this.host.account,
            resumeHomeMusic: () => this.host.resumeMusic?.(),
        }).catch(error => {
            if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                this.host.notice(GlobalI18n.instance.t("city.retryTap", GlobalI18n.instance.t("4313")));
            }
        });
        return true;
    }

    /** 用账号开放条件和已同步的会籍打开公会活动，从公会战返回时进入公会大厅。 */
    private openGuildActivity(id: "act_clan_boss" | "act_clan_gvg"): boolean {
        const role = this.host.account?.snapshot.role;
        if (this.disposed || !this.host.authorized() || !role) {
            return true;
        }
        const gate = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, id);
        if (!gate || !EntryGateUtils.isEntryOpen(gate, role.level, 0)) {
            return true;
        }
        const isWar = id === "act_clan_gvg";
        const title = GlobalI18n.instance.t(isWar ? "42040" : "city.worldBoss");
        if (!role.guildName) {
            this.host.notice(GlobalI18n.instance.t("city.joinGuild", title));
            return true;
        }
        const guild = GuildModel.instance.snapshot?.guild;
        if (guild?.name !== role.guildName) {
            this.host.notice(GlobalI18n.instance.t("city.guildSync"));
            return true;
        }
        const args = isWar ? { guildId: guild.id, backToGuild: () => this.open("clan") } : { guildId: guild.id };
        void this.ui.openById(isWar ? "guild-war" : "guild-world-boss", args).catch(error => {
            if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                this.host.notice(GlobalI18n.instance.t("city.retryTap", title));
            }
        });
        return true;
    }

    /** 打开聊天弹窗；好友入口可以预选会话，未入会入口沿用主城导航。 */
    private openChat(peer?: FriendEntry): boolean {
        const account = this.host.account;
        if (!this.disposed && this.host.authorized() && account?.snapshot.role) {
            const args: ChatWorldViewArgs = {
                account,
                onJoinGuild: () => this.open("clan"),
                onDestination: (destination: ChatNoticeDestination) => this.open(destination),
                ...(peer ? { initialScope: { channel: "private", peerRoleId: peer.roleId }, initialPeer: peer } : {}),
            };
            void this.ui.openById("chat-world", args).catch(error => {
                if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                    this.host.notice(GlobalI18n.instance.t("city.retry", GlobalI18n.instance.t("city.chat")));
                }
            });
        }
        return true;
    }

    /** 打开好友或邮件窗口；好友行可沿同一导航进入对应私聊。 */
    private openSocial(page: "friend" | "mail"): boolean {
        if (!this.disposed && this.host.authorized()) {
            const args = page === "friend" ? { onOpenChat: (peer: FriendEntry) => this.openChat(peer) } : undefined;
            void this.ui.openById(page, args).catch(error => {
                if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                    this.host.notice(page === "mail" ? GlobalI18n.instance.t("city.retry", GlobalI18n.instance.t("city.mail")) : GlobalI18n.instance.t("city.retry", GlobalI18n.instance.t("city.friend")));
                }
            });
        }
        return true;
    }

    /** 女神档案从当前主城打开，关闭后保留同一个账号和地图。 */
    private openGoddess(): boolean {
        const account = this.host.account;
        if (!this.disposed && this.host.authorized() && account?.snapshot.role) {
            void this.ui.openById("goddess", { account }).catch(error => {
                if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                    this.host.notice(GlobalI18n.instance.t("city.retry", GlobalI18n.instance.t("city.goddess")));
                }
            });
        }
        return true;
    }

    /** 按原入口门槛从主城打开排行榜，弹窗独立于底栏页面堆栈。 */
    private openRanking(): boolean {
        const role = this.host.account?.snapshot.role;
        if (this.disposed || !this.host.authorized() || !role) {
            return true;
        }
        const gate = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, "main_rank");
        if (!gate) {
            this.host.notice(GlobalI18n.instance.t("city.pending", GlobalI18n.instance.t("city.ranking")));
        } else if (!EntryGateUtils.isEntryOpen(gate, role.level, 0)) {
            this.host.notice(GlobalI18n.instance.t("city.levelGate", gate.level, GlobalI18n.instance.t("city.ranking")));
        } else {
            void this.ui.openById("ranking").catch(error => {
                if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                    this.host.notice(GlobalI18n.instance.t("city.retryTap", GlobalI18n.instance.t("city.ranking")));
                }
            });
        }
        return true;
    }

    /** 主城、战斗入口和顶部提示统一打开任务窗，并可指定页签。 */
    public openQuest(tab: QuestTab): boolean {
        const role = this.host.account?.snapshot.role;
        if (this.disposed || !this.host.authorized() || !role) {
            return false;
        }
        const gate = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, "act_achievement");
        if (gate && !EntryGateUtils.isEntryOpen(gate, role.level, 0)) {
            this.host.notice(GlobalI18n.instance.t("city.levelGate", gate.level, GlobalI18n.instance.t("city.dailyTask")));
            return true;
        }
        void this.ui.openById("quest", {
            tab,
            canNavigate: (destination: string) => !!questDestinations[destination]
                && (destination !== "main_pub_task" || this.tavernGateOpen(this.host.account?.snapshot.role?.level ?? 0)),
            navigate: (destination: string) => {
                const route = questDestinations[destination];
                return route ? this.open(route) : false;
            },
        }).catch(error => {
            if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                this.host.notice(GlobalI18n.instance.t("city.retryPage", GlobalI18n.instance.t("city.task")));
            }
        });
        return true;
    }

    /** 从主城、每日或契约打开酒馆弹窗，保留打开前的地图或面板。 */
    private openTavernDispatch(): boolean {
        const role = this.host.account?.snapshot.role;
        if (this.disposed || !this.host.authorized() || !role) {
            return false;
        }
        if (!this.tavernGateOpen(role.level)) {
            const gate = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, "main_pub_task");
            this.host.notice(gate ? GlobalI18n.instance.t("city.levelGate", gate.level, GlobalI18n.instance.t("city.tavern")) : GlobalI18n.instance.t("city.pending", GlobalI18n.instance.t("city.tavern")));
            return true;
        }
        void this.ui.openById("tavern-dispatch").catch(error => {
            if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                this.host.notice(GlobalI18n.instance.t("city.retry", GlobalI18n.instance.t("city.tavern")));
            }
        });
        return true;
    }

    /** 主城和任务入口以同一个酒馆功能门槛判断是否可进入。 */
    private tavernGateOpen(roleLevel: number): boolean {
        const gate = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, "main_pub_task");
        return !!gate && EntryGateUtils.isEntryOpen(gate, roleLevel, 0);
    }

    /** 玩法与任务入口共用等级读取，梦境和试炼按副本策划的功能编号准入。 */
    private canOpenPlay(id: "gold-dungeon" | "dreamland" | "trial" | "rainbow" | "shelter" | "ancient-battlefield" | "arena" | "tower"
        | "main_black_market" | "main_altar" | "main_hero_palace" | "main_prophet_tree" | "main_blessingpool" | "smith"): boolean {
        const entry = CityNavigationUtils.findNavEntry(id === "gold-dungeon" ? "daily" : id);
        const role = this.host.account?.snapshot.role;
        const dungeonGates: Readonly<Record<string, string | undefined>> = {
            dreamland: "main_infinite", trial: "main_proving_lang", rainbow: "main_chsd", shelter: "main_dungeon", "ancient-battlefield": "main_ancient",
        };
        const gateId = dungeonGates[id] ?? entry?.gateId;
        const gate = gateId && ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, gateId);
        if (!role || !gate) {
            this.host.notice(GlobalI18n.instance.t("city.pending", GlobalI18n.instance.t(routes[id].titleKey)));
            return false;
        }
        if (id === "ancient-battlefield" && CityDirectoryUtils.worldLevel() < (gate.world_level ?? 0)) {
            this.host.notice(GlobalI18n.instance.t("heroGrowth.god.worldGate", gate.world_level));
            return false;
        }
        if (!EntryGateUtils.isEntryOpen(gate, role.level, 0)) {
            this.host.notice(GlobalI18n.instance.t("city.levelGate", gate.level, GlobalI18n.instance.t(routes[id].titleKey)));
            return false;
        }
        return true;
    }

    /** 设置入口取当前有资格选择的频道，聊天卡片按原频道复核，不能改走另一频道。 */
    public canShareHero(channel?: 2 | 3): boolean {
        const role = this.host.account?.snapshot.role;
        const i18n = GlobalI18n.instance;
        if (channel === 3 && !role?.guildName) {
            this.host.notice(i18n.t("video.requireGuild"));
            return false;
        }
        const channels: (2 | 3)[] = channel ? [channel] : role?.guildName ? [2, 3] : [2];
        const world = ChatShareUtils.worldLevel;
        if (channels.some(id => ChatShareUtils.heroOpen(id, role?.level ?? 0, world))) {
            return true;
        }
        const gates = channels.map(id => ChatShareUtils.heroGate(id));
        const available = gates.filter(gate => world >= (gate.world_level ?? 0));
        this.host.notice(available.length
            ? i18n.t("city.levelGate", Math.min(...available.map(gate => gate.level)), i18n.t("video.share"))
            : i18n.t("heroGrowth.god.worldGate", Math.min(...gates.map(gate => gate.world_level ?? 0))));
        return false;
    }

    /** 录像馆入口和战报分享只读录像馆的开放条件。 */
    public canOpenVideo(): boolean {
        const gate = ProjectConfigStore.instance.requireConfig(GlobalConfig.OpenCondition, "main_video_studio");
        if (!EntryGateUtils.isEntryOpen(gate, this.host.account?.snapshot.role?.level ?? 0, 0)) {
            this.host.notice(GlobalI18n.instance.t("city.levelGate", gate.level, GlobalI18n.instance.t("video.title")));
            return false;
        }
        return true;
    }

    /** 战令直达某种副本时沿用该页签自己的等级准入。 */
    private canOpenDailyKind(kind: DailyDungeonKind): boolean {
        const gate = ProjectConfigStore.instance.requireConfig(GlobalConfig.OpenCondition, DAILY_DUNGEON_ENTRIES[kind].gate);
        if (!EntryGateUtils.isEntryOpen(gate, this.host.account?.snapshot.role?.level ?? 0, 0)) {
            const i18n = GlobalI18n.instance;
            GlobalUI.instance.toast(i18n.t("dungeon.levelGate", gate.level, i18n.t("dungeon." + kind)));
            return false;
        }
        return true;
    }

    /** 在试炼地图上打开周货架，保留地图的进度和当前展示。 */
    private openTrialShop(): void {
        void this.ui.openById("trial-shop").catch(error => {
            if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("city.retry", GlobalI18n.instance.t("city.trialShop")));
            }
        });
    }

    /** 副本和公会共用底栏的实际等级门槛。 */
    private canOpenGatedTab(tab: "dungeon" | "clan"): boolean {
        const gate = CityNavigationUtils.bottomGate(tab);
        const role = this.host.account?.snapshot.role;
        const title = GlobalI18n.instance.t(routes[tab].titleKey);
        if (!gate || !role) {
            this.host.notice(GlobalI18n.instance.t("city.pending", title));
            return false;
        }
        if (!EntryGateUtils.isEntryOpen(gate, role.level, 0)) {
            this.host.notice(GlobalI18n.instance.t("city.levelGate", gate.level, title));
            return false;
        }
        return true;
    }

    /** 身份变化或返回时撤销等待提示并使旧意图失效，不清除业务Model或直接销毁页面。 */
    reset(): void {
        this.epoch++;
        this.clearLoadingNotice();
    }

    /** 应用销毁后拒绝后续点击和迟到失败，页面释放仍由统一导航负责。 */
    dispose(): void {
        this.disposed = true;
        this.stopAstrolabe();
        this.stopTalentShop();
        this.stopItemStall();
        this.stopDragon();
        this.stopWatch();
        this.stopFashion();
        this.stopTimeTemple();
        this.stopCubeStall();
        this.stopRuins();
        this.reset();
    }

    /** 判断某次打开结果是否仍属于当前有效意图。 */
    private accepts(epoch: number): boolean {
        return !this.disposed && epoch === this.epoch && this.host.authorized();
    }

    /** 撤销未触发的等待提示；旧异步完成只清理自己的意图，不能撤掉后来页面的计时器。 */
    private clearLoadingNotice(expectedEpoch?: number): void {
        if (expectedEpoch !== undefined && expectedEpoch !== this.epoch) {
            return;
        }
        if (this.loadingNoticeTimer !== null) {
            clearTimeout(this.loadingNoticeTimer);
            this.loadingNoticeTimer = null;
        }
    }
}
