/**
 * 为登录和主城绑定交互、场景宿主和功能导航。根页切换时复用主城顶底栏，
 * 各页面决定自己的打开参数，场景启动组件只选择登录页或主城。
 * 各View的@UIRegistry.view负责静态登记；普通页面导入只让装饰器执行，不下载资源、不属于LoadingPlan。
 * 当前应用撤销时解除自己的依赖绑定，恢复View自身定义，不持有第二份业务状态。
 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import type { PageLayers } from "./PageLayers";
import "../../features/battle/ui/MainChapterBattleView";
import { MainChapterView } from "../../features/battle/ui/MainChapterView";
import "../../features/battle/ui/BattleDetailLayer";
import "../../features/battle/ui/ChapterRewardInfoView";
import "../../features/account/ui/RoleProfileView";
import { RoleNameView } from "../../features/account/ui/RoleNameView";
import { WelcomeGiftView } from "../../features/account/ui/WelcomeGiftView";
import type { RoleController } from "../../features/account/RoleController";
import "../../features/bag/ui/BagView";
import { BagInfoView } from "../../features/bag/ui/BagInfoView";
import { BagItemCatalog } from "../../features/bag/utils/BagItemCatalog";
import type { HeroAdviceViewArgs } from "../../features/advice/data/HeroAdviceData";
import { HeroPrayerView } from "../../features/hero/ui/HeroPrayerView";
import { CommerceController } from "../../features/commerce/CommerceController";
import { CommerceSandboxView } from "../../features/commerce/ui/CommerceSandboxView";
import { OnlineRewardView } from "../../features/onlinereward/ui/OnlineRewardView";
import { HeroAdviceView } from "../../features/advice/ui/HeroAdviceView";
import { HeroRosterModel } from "../../features/hero/HeroRosterModel";
import { FormationView } from "../../features/hero/ui/FormationView";
import { HeroIllustrationView } from "../../features/hero/ui/HeroIllustrationView";
import { HeroIllustrationUtils } from "../../features/hero/utils/HeroIllustrationUtils";
import "../../features/hero/ui/FirstSummonView";
import "../../features/hero/ui/HeroInfoView";
import "../../features/hero/ui/HeroListView";
import { HeroAstrolabeModel } from "../../features/astrolabe/HeroAstrolabeModel";
import { HeroAstrolabeView } from "../../features/astrolabe/ui/HeroAstrolabeView";
import { HeroAstrolabeUnlockView } from "../../features/astrolabe/ui/HeroAstrolabeUnlockView";
import "../../features/hero/ui/HeroSkillView";
import "../../features/market/ui/MarketView";
import "../../features/blackmarket/ui/BlackMarketView";
import "../../features/talentshop/ui/TalentShopView";
import type { PromotionGroup } from "../../features/commerce/data/PromotionData";
import { PromotionShell } from "../../features/commerce/ui/PromotionShell";
import { HeroPassController } from "../../features/commerce/HeroPassController";
import { HeroPassView } from "../../features/commerce/ui/HeroPassView";
import type { HeroPassTaskKind } from "../../features/commerce/data/HeroPassData";
import type { AdventureDiaryTaskKind } from "../../features/commerce/data/AdventureDiaryData";
import { AdventureDiaryController } from "../../features/commerce/AdventureDiaryController";
import { SevenDayTargetController } from "../../features/commerce/SevenDayTargetController";
import type { SevenDayTargetTaskData } from "../../features/commerce/data/SevenDayTargetData";
import { SevenDayTargetView } from "../../features/commerce/ui/SevenDayTargetView";
import { AdventureDiaryView } from "../../features/commerce/ui/AdventureDiaryView";
import { GuildView } from "../../features/guild/ui/GuildView";
import { TriggerGiftController } from "../../features/commerce/TriggerGiftController";
import { ConfirmView } from "../../features/common/ui/ConfirmView";
import { HeroEvent } from "../../features/hero/utils/HeroEvent";
import { RewardEvent } from "../../features/reward/utils/RewardEvent";
import { GlobalEvent } from "../../kernel/framework/GlobalEvent";
import { FirstRechargeModel } from "../../features/commerce/FirstRechargeModel";
import { RetentionModel } from "../../features/commerce/RetentionModel";
import { SevenDayLoginView } from "../../features/commerce/ui/SevenDayLoginView";
import { CommercePacksModel } from "../../features/commerce/CommercePacksModel";
import { DailyPurchaseView } from "../../features/commerce/ui/DailyPurchaseView";
import { FirstRechargeView } from "../../features/commerce/ui/FirstRechargeView";
import "../../features/altar/ui/AltarView";
import "../../features/heropalace/ui/HeroPalaceView";
import "../../features/prophet/ui/ProphetTreeView";
import "../../features/blessingpool/ui/BlessingPoolView";
import "../../features/tavern/ui/TavernDispatchView";
import "../../features/smith/ui/SmithView";
import "../../features/dungeon/ui/DungeonHallView";
import "../../features/dreamland/ui/DreamlandView";
import "../../features/trial/ui/TrialView";
import "../../features/trial/ui/TrialShopView";
import "../../features/rainbow/ui/RainbowView";
import { VideoController } from "../../features/video/VideoController";
import { VideoEvent } from "../../features/video/utils/VideoEvent";
import { ChatEvent } from "../../features/chat/utils/ChatEvent";
import { ChatController } from "../../features/chat/ChatController";
import { VideoBattleStage } from "../../features/video/ui/VideoBattleStage";
import { HeroShareDetailView } from "../../features/video/ui/HeroShareDetailView";
import "../../features/video/ui/VideoHallView";
import "../../features/video/ui/VideoPersonalView";
import "../../features/video/ui/VideoShareChannelView";
import "../../features/hero/ui/HeroSettingsDialog";
import { HeroCommentView } from "../../features/hero/ui/HeroCommentView";
import { DragonController } from "../../features/dragon/DragonController";
import { MagicCubeController } from "../../features/magiccube/MagicCubeController";
import { TimeTempleController } from "../../features/timetemple/TimeTempleController";
import { DragonEvent } from "../../features/dragon/utils/DragonEvent";
import { DragonView } from "../../features/dragon/ui/DragonView";
import { MagicCubeView } from "../../features/magiccube/ui/MagicCubeView";
import { TimeTempleView } from "../../features/timetemple/ui/TimeTempleView";
import { DragonRelicDetailView } from "../../features/dragon/ui/DragonRelicDetailView";
import { PrivilegeShopEvent } from "../../features/commerce/utils/PrivilegeShopEvent";
import { HeroCommentEvent } from "../../features/hero/utils/HeroCommentEvent";
import "../../features/shelter/ui/ShelterView";
import "../../features/ruins/ui/AncientBattlefieldView";
import "../../features/ruins/ui/RuinsView";
import "../../features/hades/ui/HadesView";
import "../../features/floating/ui/FloatingIslandsView";
import "../../features/timetower/ui/TimeTowerView";
import { BLACK_MARKET_FLOATING, BLACK_MARKET_TIME_TOWER } from "../../features/blackmarket/data/BlackMarketData";
import { HadesEvent } from "../../features/hades/utils/HadesEvent";
import { FloatingIslandsEvent } from "../../features/floating/utils/FloatingIslandsEvent";
import { TimeTowerEvent } from "../../features/timetower/utils/TimeTowerEvent";
import { HadesController } from "../../features/hades/HadesController";
import "../../features/dungeon/ui/GoldDungeonView";
import "../../features/arena/ui/ArenaView";
import "../../features/tower/ui/TowerView";
import "../../features/guild/ui/GuildView";
import { GuildWorldBossView } from "../../features/guild/ui/GuildWorldBossView";
import { GuildWarView } from "../../features/guild/ui/GuildWarView";
import "../../features/vip/ui/VipView";
import "../../features/goddess/ui/GoddessView";
import { RulesView } from "../../features/common/ui/RulesView";
import { GoddessFashionController } from "../../features/goddess/GoddessFashionController";
import { GoddessFashionEvent } from "../../features/goddess/utils/GoddessFashionEvent";
import { GoddessFashionView } from "../../features/goddess/ui/GoddessFashionView";
import { GoddessFashionSmeltView } from "../../features/goddess/ui/GoddessFashionSmeltView";
import "../../features/quest/ui/QuestView";
import "../../features/ranking/ui/RankingView";
import "../../features/friend/ui/FriendView";
import "../../features/chat/ui/ChatWorldView";
import "../../features/mail/ui/MailView";
import {AccountLoginBinding} from "../../features/account/ui/AccountLoginBinding";
import {AccountLoginView} from "../../features/account/ui/AccountLoginView";
import { LanguagePickerView } from "../../features/account/ui/LanguagePickerView";
import {HomePageBinding} from "../../features/home/ui/HomePageBinding";
import {HomeView} from "../../features/home/ui/HomeView";
import type { BaseView } from "../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../kernel/framework/ui/UIRegistry";
import { CITY_BAR } from "../config/CityNavigationUtils";
import {HomeFeatureNavigation} from "./HomeFeatureNavigation";
import type { ApplicationAccount } from "./AccountComposition";
import { MainNavigation } from "./MainNavigation";
import {LoginEntry} from "./LoginEntry";

/** 应用拥有的依赖和动作；View参数不保存账号凭证或复制模块状态。 */
interface ApplicationPageContext {
    /** 正式导航与独立开发预览共用的场景层。 */
    layers: PageLayers;

    /** 装配登录、主城和全屏公会活动的宿主与页面生命周期。 */
    account: ApplicationAccount;
    /** 主城命名窗口使用的角色协议入口。 */
    role: RoleController;
    /** 登录成功后显式进入游戏的路由状态。 */
    entry: LoginEntry;
    /** 启动完成且玩家已确认进入主城时允许点击功能入口。 */
    inHome(): boolean;
    /** 资料页标题达到手势门槛后，在该页名下打开当前角色的开发 GM 窗口。 */
    openGmFromProfile(owner: BaseView<unknown>): void;

    /** 账号动作结束后由应用重新核对当前路由。 */
    syncRoute(): void;
    changeLanguage?(locale: string): void;

    /** 当前场景持有的提示宿主，在无单独提示绑定时显示飘字。 */
    showToast(text: string, durationMs?: number): void;
}

/** 本场景的页面和导航，拥有主城挂点、当前导航意图及其清理句柄。 */
const activityTaskRoutes: Readonly<Record<Exclude<HeroPassTaskKind | AdventureDiaryTaskKind,
    "GEM_GAIN" | "QUICK_BATTLE" | "DUNGEON_CHALLENGE" | "CLAN_DONATE" | "CHALLENGE_CLAN_DUNGEON">, string>> = {
    ACCEPT_TAVERN_TASK: "main_pub_task",
    ACCEPT_TAVERN_TASK_STAR_HIGH: "main_pub_task",
    ADVEN_GEM_BOX: "trial",
    ADVEN_LEVEL: "trial",
    ARENA_CHALLENGE_WIN: "arena",
    ARENA_CHALLENGE: "arena",
    COMBINE_EQUIP: "smith",
    COMBINE_HERO: "main_hero_make",
    COMPLETE_TAVERN_TASK: "main_pub_task",
    DAILY_DUNGEON_CHALLENGE: "gold-dungeon",
    DAY_ACTIVE: "quest",
    FRIEND_GIFT: "main_friend",
    GEM_CONSUME: "main_summon",
    GET_HERO: "main_summon",
    GODDESS_LEVEL_UP: "main_fetter",
    GOLD_CONSUME: "smith",
    HERO_EXP_CONSUME: "hero",
    LOGIN: "city",
    PASS_ADVEN: "trial",
    PROPHECY: "main_prophet_tree",
    SUMMON: "main_summon",
    TOWER_CHALLENGE: "tower",
    WISH: "main_blessingpool",
};

export class ApplicationPages {
    /** 当前会话的主城，负责同步角色、快捷入口和顶底栏。 */
    private home: HomeView | null = null;
    /** 登录页/主城互替、功能页挂接和返回共用一份导航历史。 */
    private readonly navigation: MainNavigation;
    /** 当前主城功能的打开意图和等待提示，切换角色时重置。 */
    private readonly features: HomeFeatureNavigation;
    /** 本场景运行时对宿主和页面交互的绑定，销毁时一次撤销。 */
    private readonly unregister: Array<() => void>;

    /** 装配平级导航与弹窗宿主；全屏活动保留公共底栏。 */
    public constructor(context: ApplicationPageContext) {
        const {model, controller, servers} = context.account;
        const {entry, layers} = context;
        const ui = GlobalUI.instance;
        const authorized = () => context.inHome() && !model.snapshot.busy && !!model.snapshot.role;
        const commerceOpen = () => authorized() && (model.snapshot.role?.level ?? 0) >= 1;
        const openItemInfo = (owner: BaseView, itemId: number, quantity: number) => {
            void ui.openChild(owner, BagInfoView, {
                source: "description",
                face: {
                    ...BagItemCatalog.face(itemId, quantity),
                    typeLine: GlobalI18n.instance.t("reward.quantity", quantity),
                },
            }).catch(() => {});
        };
        const openAdvice = (owner: BaseView, tab: 0 | 3) => {
            if (!authorized()) {
                return;
            }
            const args: HeroAdviceViewArgs = {
                tab,
                owns: id => HeroRosterModel.instance.snapshot.heroes.some(hero => hero.templateId === id),
                preview: (view, id) => {
                    void ui.openChild(view, HeroIllustrationView, {
                        entries: [HeroIllustrationUtils.recommended(id)], index: 0,
                    }).catch(() => {});
                },
                navigate: target => {
                    if (target === "formation") {
                        void ui.openChild(owner, FormationView, { complete: () => {} }).catch(() => {});
                    } else {
                        this.features.openConfiguredDestination(target);
                    }
                },
            };
            void ui.openChild(owner, HeroAdviceView, args).catch(() => {});
        };
        const openPromotionShell = (group: PromotionGroup, tabId?: string, privilegeGiftId?: number) => {
            const home = this.home;
            if (home && commerceOpen()) {
                // 两张独立整页共用主城宿主，切换时也撤销对方在途的资源加载。
                ui.closeById("sevenDayTarget");
                this.features.reset();
                ui.invalidatePending();
                void ui.openChild(home, PromotionShell, {
                    group, tabId, privilegeGiftId, account: model, openItemInfo,
                    bottomNavigationHeight: () => home.bottomNavigationHeight,
                }).catch(() => {});
            }
        };
        const target = SevenDayTargetController.instance;
        const openSevenDayTarget = (home: HomeView) => {
            if (!authorized() || !target.model.availableAt(target.nowSeconds)) {
                return;
            }
            ui.closeById("promotion-shell");
            this.features.reset();
            ui.invalidatePending();
            void ui.openChild(home, SevenDayTargetView, {
                account: model, openItemInfo,
                bottomNavigationHeight: () => home.bottomNavigationHeight,
                openRecharge: openRechargeShop,
                openTask: task => {
                    if (task.jumpType === 1 && task.jumpArg === "act_recharge") {
                        openRechargeShop();
                        return true;
                    }
                    const opened = this.openSevenDayTask(task, openRechargeShop);
                    if (opened) {
                        ui.closeById("sevenDayTarget");
                    }
                    return opened;
                },
            }).catch(() => {});
        };
        const heroPass = HeroPassController.instance;
        const openHeroPass = (home: HomeView) => {
            if (authorized() && heroPass.model.availableAt(heroPass.nowMs)) {
                void ui.openChild(home, HeroPassView, {
                    account: model, openItemInfo,
                    openTask: task => this.openActivityTask(task.kind, task.target, openRechargeShop),
                }).catch(() => {});
            }
        };
        const diary = AdventureDiaryController.instance;
        const openAdventureDiary = (home: HomeView) => {
            if (authorized() && diary.model.availableAt(diary.nowMs)) {
                void ui.openChild(home, AdventureDiaryView, {
                    openItemInfo, openRecharge: openRechargeShop,
                    openTask: task => this.openActivityTask(task.kind, task.target, openRechargeShop),
                }).catch(() => {});
            }
        };
        const gifts = TriggerGiftController.instance;
        const openTriggerGift = (offerId?: string) => {
            const offers = gifts.model.offersAt(gifts.nowMs);
            if (offers.length) {
                openPromotionShell("trigger-gift", offerId);
            }
        };
        const promptTriggerGift = () => {
            if (!authorized() || ui.isOpen(ConfirmView)) {
                return;
            }
            const offer = gifts.model.takePrompt(gifts.nowMs);
            if (!offer) {
                return;
            }
            const roleId = model.snapshot.role!.id;
            const i18n = GlobalI18n.instance;
            void ui.open(ConfirmView, {
                title: i18n.t("commerce.triggerGift.promptTitle"),
                message: i18n.t("commerce.triggerGift.promptMessage"),
                confirmText: i18n.t("commerce.triggerGift.go"),
                onConfirm: () => {
                    if (model.snapshot.role?.id === roleId) {
                        ui.closeById("hero-creation");
                        openTriggerGift(offer.offerId);
                    }
                },
            }).catch(() => {});
        };
        let starResult: { roleId: string; receiptId?: string; resultOpen: boolean } | undefined;
        const finishStar = () => {
            if (starResult && !starResult.receiptId && !starResult.resultOpen) {
                const completed = starResult;
                starResult = undefined;
                if (completed.roleId === model.snapshot.role?.id) {
                    promptTriggerGift();
                }
            }
        };
        const openRechargeShop = () => openPromotionShell("recharge", "recharge-shop");
        const commerceArgs = { openRechargeShop, openItemInfo };
        const dailyPurchaseArgs = { openItemInfo, openPacks: () => {
            const daily = CommercePacksModel.instance.period("DAILY");
            if (daily && !daily.offers.some(offer => offer.unlocked && offer.remaining > 0)) {
                openPromotionShell("welfare", "packs-weekly");
            } else {
                openPromotionShell("recharge", "packs-daily");
            }
        } };
        this.navigation = new MainNavigation(ui, layers.page, {
            isFeature: id => HomeFeatureNavigation.tabForPage(id) !== null,
            changed: id => {
                const home = this.home;
                layers.chrome.active = !!home && ui.isOpen(home);
                if (layers.chrome.active) {
                    home?.showFeature(HomeFeatureNavigation.tabForPage(id) ?? "city", id === "hero-info");
                }
            },
        });
        this.features = new HomeFeatureNavigation(ui, {
            account: model,
            current: () => this.navigation.current,
            authorized,
            notice: text => this.showNotice(text),
            resumeMusic: () => this.home?.resumeVisibleMusic(),
            openLineups: owner => openAdvice(owner, 3),
            openMagicCube: () => {
                if (!MagicCubeController.instance.open) {
                    ui.toast(GlobalI18n.instance.t("socket.failure.MAGIC_CUBE_LOCKED"));
                    return;
                }
                void ui.open(MagicCubeView).catch(() => {});
            },
            openTimeTemple: args => {
                if (!TimeTempleController.instance.open) {
                    ui.toast(GlobalI18n.instance.t("timeTemple.locked"));
                    return;
                }
                void ui.open(TimeTempleView, args).catch(() => {});
            },
            openDragon: args => {
                if (!DragonController.instance.open) {
                    ui.toast(GlobalI18n.instance.t("dragon.gate"));
                    return;
                }
                void ui.open(DragonView, args).catch(() => {});
            },
            openAstrolabe: owner => {
                if (ui.isOpen(HeroAstrolabeView) || ui.isOpen(HeroAstrolabeUnlockView)) {
                    return;
                }
                const openBoard = () => {
                    if (authorized() && this.navigation.current === "hero" && ui.isOpen(owner) && !ui.isOpen(HeroAstrolabeView)) {
                        void ui.openChild(owner, HeroAstrolabeView, {}).catch(() => {});
                    }
                };
                if (HeroAstrolabeModel.instance.state?.active) {
                    openBoard();
                } else {
                    void ui.openChild(owner, HeroAstrolabeUnlockView, { onActivated: openBoard }).catch(() => {});
                }
            },
            openPrayer: owner => {
                const commerce = CommerceController.instance;
                void ui.openChild(owner, HeroPrayerView, {
                    ensureQuote: () => commerce.ensureQuote(),
                    canBuy: () => commerce.canUseQuote,
                    buy: pending => commerce.buyHeroPrayer(pending),
                    openSandbox: CommerceSandboxView.openHeroPrayer,
                }).then(view => view.onViewClose(() => commerce.dismissHeroPrayer())).catch(() => {});
            },
            openOnlineReward: owner => {
                void ui.openChild(owner, OnlineRewardView, {
                    openMonthCard: () => openPromotionShell("welfare", "month-card-honor"),
                }).catch(() => {});
            },
        });
        const createFullPageBinding = () => {
            const home = this.home;
            return {
                show: () => home?.showPromotion(true),
                close: () => home?.showPromotion(false),
            };
        };
        // 女神殿堂与背包灵力来源共用门槛，未开放时不初始化窗口和协议。
        const openGoddessFashion = (smelt: boolean) => {
            if (!authorized()) {
                return;
            }
            if (!GoddessFashionController.instance.open) {
                // 中央浮层正好覆盖培养数值，锁定时用规则窗完整展示门槛和解锁收益。
                const i18n = GlobalI18n.instance;
                const message = [
                    i18n.t("socket.failure.GODDESS_FASHION_LOCKED"),
                    i18n.t("socket.failure.GODDESS_FASHION_NOT_READY"),
                    i18n.t("goddess.fashion.guide"),
                ].join("\n\n");
                void ui.open(RulesView, { title: i18n.t("goddess.fashion.title"), message }).catch(() => {});
                return;
            }
            const opening = smelt ? ui.open(GoddessFashionSmeltView) : ui.open(GoddessFashionView);
            void opening.catch(() => { /* GlobalUI 统一反馈开窗失败。 */ });
        };
        const confirmFormation = ({ owner, complete }: { owner: BaseView; complete: (saved: boolean) => void }) => {
            if (authorized() && ui.isOpen(owner)) {
                void ui.openChild(owner, FormationView, {
                    closeAfterSave: true,
                    complete: saved => complete(saved && authorized() && ui.isOpen(owner)),
                }).catch(() => { /* 统一提示开窗失败。 */ });
            }
        };
        ui.install(this.navigation, {showToast: context.showToast});
        this.unregister = [
            GlobalEvent.instance.on(HadesEvent.STALL, this, productId => {
                if (authorized()) {
                    if (HadesController.instance.gateCode === "HADES_ROLE_LEVEL") {
                        ui.toast(GlobalI18n.instance.t("hades.failure.HADES_ROLE_LEVEL"));
                    } else {
                        this.features.open("main_black_market", { shopType: 100800, productId });
                    }
                }
            }),
            GlobalEvent.instance.on(HadesEvent.Formation, this, confirmFormation),
            GlobalEvent.instance.on(FloatingIslandsEvent.Formation, this, confirmFormation),
            GlobalEvent.instance.on(FloatingIslandsEvent.Open, this, () => this.features.open("floating")),
            GlobalEvent.instance.on(FloatingIslandsEvent.Shop, this,
                () => this.features.open("main_black_market", { shopType: BLACK_MARKET_FLOATING })),
            GlobalEvent.instance.on(TimeTowerEvent.Formation, this, confirmFormation),
            GlobalEvent.instance.on(TimeTowerEvent.Open, this, () => this.features.open("timetower")),
            GlobalEvent.instance.on(TimeTowerEvent.Shop, this,
                () => this.features.open("main_black_market", { shopType: BLACK_MARKET_TIME_TOWER })),
            GlobalEvent.instance.on(HadesEvent.Guide, this, target => {
                // 请求期间玩家可能已切去其他页，失败引导不抢回焦点。
                if (!authorized() || this.navigation.current !== "hades") {
                    return;
                }
                if (target === "ancient") {
                    this.features.open("ancient-battlefield");
                } else if (target === "formation") {
                    void ui.open(FormationView, { complete: () => {} }).catch(() => {});
                } else if (target === "diamonds") {
                    openRechargeShop();
                } else {
                    this.features.open("main_black_market", { shopType: 100800, productId: target });
                }
            }),
            GlobalEvent.instance.on(GoddessFashionEvent.OPEN, this, () => openGoddessFashion(false)),
            GlobalEvent.instance.on(GoddessFashionEvent.SMELT, this, () => openGoddessFashion(true)),
            GlobalEvent.instance.on(GoddessFashionEvent.STALL, this,
                () => this.features.open("main_black_market", { shopType: 100800, productId: 21 })),
            GlobalEvent.instance.on(DragonEvent.DETAIL, this, args => {
                if (authorized()) {
                    void ui.open(DragonRelicDetailView, args).catch(() => {});
                }
            }),
            GlobalEvent.instance.on(DragonEvent.PRIVILEGE, this, () => {
                if (authorized()) {
                    openPromotionShell("recharge", "privilege-shop", 100900);
                }
            }),
            GlobalEvent.instance.on(PrivilegeShopEvent.CashChanged, this, () => {
                void DragonController.instance.refresh();
            }),
            GlobalEvent.instance.on(HeroCommentEvent.Open, this, args => {
                if (authorized()) {
                    void ui.open(HeroCommentView, args).catch(() => { /* GlobalUI 统一处理开窗失败。 */ });
                }
            }),
            GlobalEvent.instance.on(HeroEvent.ShareRequested, this, ({ heroId, accepted }) => {
                if (authorized() && this.features.canShareHero()) {
                    accepted();
                    void ui.openById("video-share-channel", { heroId }).catch(() => {});
                }
            }),
            GlobalEvent.instance.on(ChatEvent.ShareVerdict, this, ({ shareId, show, active }) => {
                VideoController.instance.verdict(shareId, show, active);
            }),
            GlobalEvent.instance.on(ChatEvent.ShareRequested, this, ({ shareId, shareType, senderName, owner, channel }) => {
                if (!authorized()) {
                    return;
                }
                if (shareType === "VIDEO") {
                    if (this.features.canOpenVideo()) {
                        VideoController.instance.playShared(shareId, owner);
                    }
                } else if (this.features.canShareHero(channel)) {
                    VideoController.instance.heroDetail(shareId, senderName, owner);
                }
            }),
            GlobalEvent.instance.on(VideoEvent.SHARED, this, () => ChatController.instance.refresh()),
            GlobalEvent.instance.on(VideoEvent.DETAIL, this, owner => {
                const video = VideoController.instance;
                const snapshot = video.model.detail;
                void ui.openChild(owner, HeroShareDetailView).catch(() => {
                    if (snapshot === video.model.detail) {
                        video.clearDetail();
                    }
                });
            }),
            GlobalEvent.instance.on(VideoEvent.REPLAY, this, ({ owner, bytes, videoType }) => {
                void VideoBattleStage.play(owner, bytes, videoType);
            }),
            GlobalEvent.instance.on(HeroEvent.StarUpdated, this, receipt => {
                const roleId = model.snapshot.role?.id;
                if (receipt && roleId && receipt.toStar >= 6) {
                    starResult = {
                        roleId, resultOpen: ui.isOpen("hero-creation"),
                        receiptId: receipt.refunded.some(row => row.quantity > 0) ? receipt.requestId : undefined,
                    };
                    finishStar();
                }
            }),
            GlobalEvent.instance.on(HeroEvent.StarResultClosed, this, () => {
                if (starResult) {
                    starResult.resultOpen = false;
                    finishStar();
                }
            }),
            GlobalEvent.instance.on(RewardEvent.DisplayClosed, this, notice => {
                if (starResult && notice.roleId === starResult.roleId && notice.receiptId === starResult.receiptId) {
                    starResult.receiptId = undefined;
                    finishStar();
                } else if (notice.roleId === model.snapshot.role?.id && notice.heroes?.some(hero => hero.star >= 5)) {
                    promptTriggerGift();
                }
            }),
            ui.setResidentHost("remake-modal", () => layers.window),
            ui.setResidentHost("remake-feature", () => this.home && ui.isOpen(this.home) ? layers.page : null),
            UIRegistry.bindViewRuntime(PromotionShell, { createBinding: createFullPageBinding }),
            UIRegistry.bindViewRuntime(SevenDayTargetView, { createBinding: createFullPageBinding }),
            UIRegistry.bindViewRuntime(GuildWorldBossView, {
                createBinding: () => {
                    const home = this.home;
                    return {
                        show: () => home?.showGuildActivity("world-boss", true),
                        close: () => home?.showGuildActivity("world-boss", false),
                    };
                },
            }),
            UIRegistry.bindViewRuntime(GuildWarView, {
                createBinding: () => {
                    const home = this.home;
                    return {
                        show: () => home?.showGuildActivity("guild-war", true),
                        close: () => home?.showGuildActivity("guild-war", false),
                    };
                },
            }),
            UIRegistry.bindViewRuntime(AccountLoginView, {
                createBinding: view => new AccountLoginBinding(model, controller, view as AccountLoginView, () => {
                    ui.closeById("server-picker");
                    entry.confirm();
                    context.syncRoute();
                }, servers, () => {
                    if (context.changeLanguage) {
                        LanguagePickerView.openFor(view, context.changeLanguage);
                    }
                }),
            }),
            UIRegistry.bindViewRuntime(HomeView, {
                createBinding: view => {
                    const home = view as HomeView;
                    home.chromeHost = layers.chrome;
                    const binding = new HomePageBinding(model, home, {
                        tabs: HomeFeatureNavigation.tabs,
                        open: id => {
                            if (CITY_BAR.some(tab => tab.id === id)) {
                                ui.closeById("promotion-shell");
                                ui.closeById("hero-pass");
                                ui.closeById("adventure-diary");
                                ui.closeById("sevenDayTarget");
                                // 公会快捷页不进导航栈，切签时同步撤销显示中及加载中的活动。
                                ui.closeById("guild-world-boss");
                                ui.closeById("guild-war");
                            }
                            if (id === "recharge-shop") {
                                openRechargeShop();
                                return true;
                            }
                            if (id === "daily-purchase") {
                                if (authorized() && CommercePacksModel.instance.entryVisible) {
                                    void ui.open(DailyPurchaseView, dailyPurchaseArgs).catch(() => {});
                                }
                                return true;
                            }
                            if (id === "hero-advice") {
                                openAdvice(home, 0);
                                return true;
                            }
                            if (id === "hero-pass") {
                                openHeroPass(home);
                                return true;
                            }
                            if (id === "adventure-diary") {
                                openAdventureDiary(home);
                                return true;
                            }
                            if (id === "trigger-gift") {
                                openTriggerGift();
                                return true;
                            }
                            if (id === "goal7") {
                                openSevenDayTarget(home);
                                return true;
                            }
                            if (id === "seven-day-login") {
                                if (authorized() && RetentionModel.instance.state?.sevenDayLogin.visible) {
                                    void ui.openChild(home, SevenDayLoginView, { openItemInfo }).catch(() => {});
                                }
                                return true;
                            }
                            if (id === "first-recharge") {
                                if (authorized() && FirstRechargeModel.instance.entryVisible) {
                                    void ui.open(FirstRechargeView, commerceArgs).catch(() => {});
                                }
                                return true;
                            }
                            if (id === "month-card") {
                                openPromotionShell("welfare");
                                return true;
                            }
                            if (id === "month-fund") {
                                if (authorized()) {
                                    if (model.snapshot.role!.level >= 10) {
                                        openPromotionShell("month-fund");
                                    } else {
                                        this.showNotice(GlobalI18n.instance.t("commerce.fund.month.locked"));
                                    }
                                }
                                return true;
                            }
                            if (id === "privilege-shop" || id === "act_privilege") {
                                openPromotionShell("recharge", "privilege-shop");
                                return true;
                            }
                            if (id !== "role-profile") {
                                return this.features.open(id);
                            }
                            if (!model.snapshot.role || model.snapshot.busy) {
                                return false;
                            }
                            void ui.openById("role-profile", {
                                model,
                                controller: context.role,
                                serverName: servers.servers.find(row => row.id === model.snapshot.role?.serverId)?.name
                                    ?? model.snapshot.role.serverId ?? GlobalI18n.instance.t("account.serverUnsynced"),
                                logout: () => controller.logout(),
                                changeLanguage: context.changeLanguage,
                                openRechargeShop,
                                onOpenGm: (owner: BaseView<unknown>) => context.openGmFromProfile(owner),
                            }).catch(error => {
                                if (!GlobalUI.isOpenCancelled(error)) {
                                    this.showNotice(GlobalI18n.instance.t("account.profileOpenFailed"));
                                }
                            });
                            return true;
                        },
                    }, step => {
                        if (step === "name") {
                            RoleNameView.openFor(home, model, context.role);
                        } else {
                            WelcomeGiftView.openFor(home, model, context.role);
                        }
                    });
                    return {
                        show: () => {
                            this.home = home;
                            binding.show();
                        },
                        close: () => {
                            if (this.home === home) {
                                this.home = null;
                                layers.chrome.active = false;
                            }
                            binding.close();
                        },
                    };
                },
            }),
        ];
    }

    /** 未配置跳转的任务可能含占位 jumpArg，不直接执行。 */
    private openSevenDayTask(task: SevenDayTargetTaskData, recharge: () => void): boolean {
        if (task.jumpType !== 1) {
            this.showNotice(GlobalI18n.instance.t("city.unavailable"));
            return false;
        }
        const kind = task.metric;
        if (kind === "QUICK_BATTLE" || kind === "CLAN_DONATE" || kind === "CHALLENGE_CLAN_DUNGEON") {
            return this.openActivityTask(kind, task.target, recharge);
        }
        return this.features.openConfiguredDestination(task.jumpArg);
    }

    /** 战令与日记均走原玩法准入，允许携带目标子页。 */
    private openActivityTask(kind: HeroPassTaskKind | AdventureDiaryTaskKind, target: number, recharge: () => void): boolean {
        switch (kind) {
            case "GEM_GAIN":
                recharge();
                return true;
            case "QUICK_BATTLE":
                return this.features.open("battle", { opened: view => {
                    if (view instanceof MainChapterView) {
                        view.openQuickBattle();
                    }
                } });
            case "DUNGEON_CHALLENGE":
                return this.features.open("gold-dungeon", {
                    initialDungeon: target === 2 ? "experience" : target === 3 ? "hero" : "gold",
                });
            case "CLAN_DONATE":
            case "CHALLENGE_CLAN_DUNGEON":
                return this.features.open("clan", { opened: view => {
                    if (view instanceof GuildView) {
                        if (kind === "CLAN_DONATE") {
                            view.openDonation();
                        } else {
                            view.openDungeon();
                        }
                    }
                } });
            default:
                return this.features.open(activityTaskRoutes[kind], {});
        }
    }

    /** 把连接和页面提示交给当前主城；根页尚未挂载时没有提示栏。 */
    public showNotice(message: string): void {
        this.home?.showNotice(message);
    }

    /** 由顶部成就提示跳到当前角色的成就页。 */
    public showAchievements(): boolean {
        return this.features.openQuest("achievement");
    }

    /** 同步结束旧角色的开页意图并关闭功能页、常驻窗和闲置界面。 */
    public clearRolePages(): void {
        const ui = GlobalUI.instance;
        this.features.reset();
        ui.invalidatePending();
        this.navigation.back();
        ui.closeAllResidents();
        ui.clearCached();
    }

    /** 场景退出，先关闭活动页，再释放页面绑定。 */
    public dispose(): void {
        this.features.dispose();
        GlobalUI.instance.closeAllResidents();
        this.navigation.dispose();
        for (const unregister of this.unregister) {
            unregister();
        }
        this.home = null;
    }
}
