/**
 * 为一场游戏连接账号、资产快照、玩法会话和奖励展示。各玩法的启动清单归 FeatureSessions。
 * 场景向这里交付主城就绪状态。业务请求、恢复规则及页面交互由各模块实现。
 */
import { AccountOperations } from "../../features/account/AccountOperations";
import { EntryGateUtils } from "../config/EntryGateUtils";
import { ProjectConfigStore } from "../config/ProjectConfigStore";
import { GlobalConfig } from "../config/GlobalConfig";
import type { AccountModel } from "../../features/account/AccountModel";
import { RoleController } from "../../features/account/RoleController";
import { HeroAdviceController } from "../../features/advice/HeroAdviceController";
import { ArenaController } from "../../features/arena/ArenaController";
import { DreamlandController } from "../../features/dreamland/DreamlandController";
import { TrialController } from "../../features/trial/TrialController";
import { RainbowController } from "../../features/rainbow/RainbowController";
import { GuildTechnologyController } from "../../features/guild/GuildTechnologyController";
import { TrialShopController } from "../../features/trial/TrialShopController";
import { TavernDispatchController } from "../../features/tavern/TavernDispatchController";
import { BagController } from "../../features/bag/BagController";
import { ProphetController } from "../../features/prophet/ProphetController";
import { AltarController } from "../../features/altar/AltarController";
import { BlessingPoolController } from "../../features/blessingpool/BlessingPoolController";
import type { RewardNotice } from "../../features/reward/data/RewardNoticeData";
import { BlackMarketController } from "../../features/blackmarket/BlackMarketController";
import { TalentShopController } from "../../features/talentshop/TalentShopController";
import { HeroCommentController } from "../../features/hero/HeroCommentController";
import { HeroStarController } from "../../features/hero/HeroStarController";
import { HeroTalentController } from "../../features/hero/HeroTalentController";
import { HeroGodEquipmentController } from "../../features/hero/HeroGodEquipmentController";
import { DailyDungeonController } from "../../features/dungeon/DailyDungeonController";
import { GuildController } from "../../features/guild/GuildController";
import { GuildDungeonController } from "../../features/guild/GuildDungeonController";
import { GuildWorldBossController } from "../../features/guild/GuildWorldBossController";
import { GuildWarController } from "../../features/guild/GuildWarController";
import { FriendController } from "../../features/friend/FriendController";
import { ChatShareUtils } from "../../features/chat/utils/ChatShareUtils";
import { ChatController } from "../../features/chat/ChatController";
import { CommerceController } from "../../features/commerce/CommerceController";
import { CommercePacksController } from "../../features/commerce/CommercePacksController";
import { HeroPassController } from "../../features/commerce/HeroPassController";
import { AdventureDiaryController } from "../../features/commerce/AdventureDiaryController";
import { RetentionController } from "../../features/commerce/RetentionController";
import { SevenDayTargetController } from "../../features/commerce/SevenDayTargetController";
import { TriggerGiftController } from "../../features/commerce/TriggerGiftController";
import { FirstRechargeController } from "../../features/commerce/FirstRechargeController";
import { MonthCardController } from "../../features/commerce/MonthCardController";
import { MonthCardModel } from "../../features/commerce/MonthCardModel";
import { CommerceEvent } from "../../features/commerce/utils/CommerceEvent";
import { HeroPrayerController } from "../../features/hero/HeroPrayerController";
import { OnlineRewardController } from "../../features/onlinereward/OnlineRewardController";
import { FundController } from "../../features/commerce/FundController";
import { PrivilegeShopController } from "../../features/commerce/PrivilegeShopController";
import { SecretShopController } from "../../features/commerce/SecretShopController";
import { GrowthGiftController } from "../../features/commerce/GrowthGiftController";
import { MailController } from "../../features/mail/MailController";
import { FormationController } from "../../features/hero/FormationController";
import { HeroRosterController } from "../../features/hero/HeroRosterController";
import { MarketController } from "../../features/market/MarketController";
import { QuestController } from "../../features/quest/QuestController";
import { ChatEvent } from "../../features/chat/utils/ChatEvent";
import { HeroEvent } from "../../features/hero/utils/HeroEvent";
import { HeroAstrolabeController } from "../../features/astrolabe/HeroAstrolabeController";
import { VideoController } from "../../features/video/VideoController";
import { ShelterController } from "../../features/shelter/ShelterController";
import { RuinsController } from "../../features/ruins/RuinsController";
import { HadesController } from "../../features/hades/HadesController";
import { FloatingIslandsController } from "../../features/floating/FloatingIslandsController";
import { TimeTowerController } from "../../features/timetower/TimeTowerController";
import { DragonController } from "../../features/dragon/DragonController";
import { MagicCubeController } from "../../features/magiccube/MagicCubeController";
import { TimeTempleController } from "../../features/timetemple/TimeTempleController";
import { HeroFashionController } from "../../features/fashion/HeroFashionController";
import { BagEvent } from "../../features/bag/utils/BagEvent";
import { FormationSaveModel } from "../../features/hero/FormationSaveModel";
import { FormationEvent } from "../../features/hero/utils/FormationEvent";
import { HeroPalaceController } from "../../features/heropalace/HeroPalaceController";
import { RankingController } from "../../features/ranking/RankingController";
import { RewardBinding } from "../../features/reward/RewardBinding";
import { SmithController } from "../../features/smith/SmithController";
import { TowerController } from "../../features/tower/TowerController";
import { VipController } from "../../features/vip/VipController";
import { GoddessFashionController } from "../../features/goddess/GoddessFashionController";
import { TowerEvent } from "../../features/tower/utils/TowerEvent";
import { TowerModel } from "../../features/tower/TowerModel";
import { ProphetEvent } from "../../features/prophet/utils/ProphetEvent";
import { ProphetModel } from "../../features/prophet/ProphetModel";
import { GoddessController } from "../../features/goddess/GoddessController";
import { GlobalEvent } from "../../kernel/framework/GlobalEvent";
import type { GameFrame } from "../protocol/GameProtocolCodecUtils";
import { Protocol } from "../protocol/Protocol";
import { ProtocolRouter } from "../protocol/ProtocolRouter";
import { AccountComposition, type ApplicationAccount } from "./AccountComposition";
import { AssetStateBinding } from "./AssetStateBinding";
import { ApplicationRedDots } from "./ApplicationRedDots";
import { QuestCompletionBinding } from "./QuestCompletionBinding";
import { FeatureSessions } from "./FeatureSessions";
import type { DevelopmentPreview } from "./DevelopmentPreview";

export class ApplicationModules {
    /** 当前应用的角色协议入口，主城首次命名窗口共用。 */
    public readonly role: RoleController;
    /** 主城入口和页面共享当前场景已初始化的英雄殿堂。 */
    public readonly heroPalace = HeroPalaceController.instance;
    /** 统一角色快照，用于识别已提交的公会身份变化。 */
    private readonly accountModel: AccountModel;
    /** 负责整包校验、原子提交及角色变更时的模块清理。 */
    private readonly assets: AssetStateBinding;
    /** 本次应用唯一反馈队列，主城就绪后可以展示积压的通知。 */
    private readonly rewards: RewardBinding;
    /** 角色状态到红点树的订阅，随会话重置、随应用回收。 */
    private readonly redDots: ApplicationRedDots;
    /** 待显示的成就通知只属于当前场景和角色。 */
    private readonly questCompletion: QuestCompletionBinding;
    /** 需要随账号重置和应用释放的操作模块。 */
    private readonly sessions: FeatureSessions;
    /** 模块卸载时先结束连接回调，再释放状态订阅。 */
    private readonly unbind: () => void;
    private homeReady = false;
    private readonly socket: ApplicationAccount["socket"];
    private resumePending = false;
    private commerceSyncPending = false;

    /**
     * 建立模块依赖，在账号恢复前绑定统一状态和通知。账号变化先关闭原角色页面，
     * 然后由各模块清空本轮状态，再提交新角色的完整数据。
     */
    public constructor(
        account: ApplicationAccount,
        preview: DevelopmentPreview,
        inHome: () => boolean,
        clearRolePages: () => void,
        showConnectionNotice: (message: string) => void,
        openAchievements: () => boolean,
    ) {
        const {model, controller, socket} = account;
        this.accountModel = model;
        const operations = new AccountOperations(controller, socket);
        this.rewards = new RewardBinding(controller);
        this.socket = socket;
        this.redDots = new ApplicationRedDots(model, () => this.resumeHomeReads());
        this.questCompletion = new QuestCompletionBinding(openAchievements);
        this.role = new RoleController(model, operations, this.rewards);
        preview.configureRewards(notice => this.rewards.restore(notice));
        preview.configureGm(controller, operations, inHome, model);

        const bag = BagController.instance;
        const heroes = HeroRosterController.instance;
        const formation = FormationController.instance;
        bag.configure(operations, this.rewards);
        bag.initialize();
        heroes.configure(operations, this.rewards, model);
        heroes.initialize();
        formation.configure(operations);
        formation.initialize();
        this.sessions = new FeatureSessions(
            controller, model, operations, this.rewards, () => this.assets.acceptedRevision,
        );
        this.assets = new AssetStateBinding(
            model, bag, this.role, heroes, formation,
            () => {
                this.resumePending = false;
                clearRolePages();
                this.rewards.resetSession();
                this.redDots.resetSession();
                this.questCompletion.resetSession();
                this.commerceSyncPending = false;
            },
            this.sessions.chapter.controller, [this.sessions], [VipController.instance, GoddessController.instance],
        );
        this.unbind = AccountComposition.bind(
            account,
            frame => this.acceptState(frame),
            frame => this.acceptReward(frame),
            showConnectionNotice,
            frame => this.acceptGuildUpdate(frame),
            frame => ProtocolRouter.instance.dispatch(QuestController.instance, frame),
            frame => this.acceptSocialChange(frame),
            frame => this.acceptCommerceChange(frame),
            () => {
                this.resumePending = false;
                OnlineRewardController.instance.pause();
                HeroPrayerController.instance.pause();
                this.heroPalace.pause();
                HeroAstrolabeController.instance.pause();
                ShelterController.instance.pause();
                RuinsController.instance.pause();
                HadesController.instance.pause();
                FloatingIslandsController.instance.pause();
                TimeTowerController.instance.pause();
                DragonController.instance.pause();
                TimeTempleController.instance.pause();
                MagicCubeController.instance.pause();
                HeroFashionController.instance.pause();
                GoddessFashionController.instance.pause();
                VideoController.instance.pause();
                HeroCommentController.instance.pause();
                SecretShopController.instance.pause();
                GrowthGiftController.instance.pause();
            },
            frame => ProtocolRouter.instance.dispatch(ShelterController.instance, frame),
        );
        GlobalEvent.instance.on(CommerceEvent.HeroPrayerChanged, this, () => HeroPrayerController.instance.status());
        this.watchMonthCardExpiry();
        this.watchHeroPalace();
        this.watchAstrolabe();
        this.watchGoddessFashion();
    }

    /** 任务进度由服务器累计，塔、先知与升星只提供相关事实变化的提示。 */
    private watchGoddessFashion(): void {
        const controller = GoddessFashionController.instance;
        GlobalEvent.instance.on(TowerEvent.Updated, this, () =>
            controller.observeTask(100200, TowerModel.instance.state?.highestCleared));
        GlobalEvent.instance.on(ProphetEvent.Updated, this, () =>
            controller.observeTask(100400, ProphetModel.instance.snapshot?.totalDraws));
        GlobalEvent.instance.on(HeroEvent.StarUpdated, this, receipt => {
            if (receipt?.toStar === 10) {
                controller.invalidate();
            }
        });
    }

    /** 只在主阵保存成功、升星成功或星盘材料变化后合并补读。 */
    private watchAstrolabe(): void {
        const controller = HeroAstrolabeController.instance;
        const changesStone = (item: { itemId: number }) => item.itemId >= 908001 && item.itemId <= 908004;
        GlobalEvent.instance.on(BagEvent.BagUpdate, this, ({ added, removed, quantityChanged }) => {
            if (added.some(changesStone) || removed.some(changesStone) || quantityChanged.some(changesStone)) {
                controller.refresh();
            }
        });
        GlobalEvent.instance.on(FormationEvent.SaveChanged, this, () => {
            const { busy, savedVersion } = FormationSaveModel.instance.snapshot;
            if (!busy && savedVersion !== null) {
                controller.refresh();
            }
        });
        GlobalEvent.instance.on(HeroEvent.StarUpdated, this, receipt => {
            if (receipt) {
                controller.refresh();
            }
        });
    }

    /** 升星回执和本服系统公告都可能改变榜单，由殿堂控制器合并短时间内的重复通知。 */
    private watchHeroPalace(): void {
        GlobalEvent.instance.on(HeroEvent.StarUpdated, this, receipt => {
            if (receipt?.toStar === 10) {
                this.heroPalace.invalidate();
            }
        });
        GlobalEvent.instance.on(ChatEvent.SystemMessages, this, messages => {
            const serverId = this.accountModel.snapshot.role?.serverId;
            if (serverId && messages.some(row => row.serverId === serverId
                && row.noticeId && row.noticeId >= 181 && row.noticeId <= 186)) {
                this.heroPalace.invalidate();
            }
        });
    }

    /** 月卡控制器已按区服日界校时。最后一张卡到期时，让在线奖励重新确认二领资格。 */
    private watchMonthCardExpiry(): void {
        let wasActive = false;
        GlobalEvent.instance.on(CommerceEvent.MonthCardUpdated, this, () => {
            const snapshot = MonthCardModel.instance.snapshot;
            const active = !!snapshot?.cards.some(card => card.active);
            if (wasActive && snapshot && !active) {
                OnlineRewardController.instance.status();
            }
            wasActive = active;
        });
    }

    /** 本机转盘抽奖先播放停轮，其他奖励保持通用队列的展示时机。 */
    private acceptReward(frame: GameFrame): void {
        if (!BlessingPoolController.instance.interceptDrawReward(frame.body as RewardNotice)) {
            this.rewards.controller.receive(frame);
        }
    }

    /** 公会更新先交给公会模块，随后让已打开的团体玩法重新读取对应状态。 */
    private acceptGuildUpdate(frame: GameFrame): void {
        ProtocolRouter.instance.dispatch(GuildController.instance, frame);
        this.refreshGuildActivities();
    }

    /** 公会变动或恢复鉴权后，请求刷新当前可见的副本、世界首领和公会战。 */
    private refreshGuildActivities(): void {
        GuildDungeonController.instance.refreshVisible();
        GuildWorldBossController.instance.refreshVisible();
        GuildWarController.instance.refreshVisible();
    }

    /** 社交通知只交给所属模块，好友变化还需让聊天窗口更新可见会话。 */
    private acceptSocialChange(frame: GameFrame): void {
        switch (frame.name) {
            case Protocol.MAIL_CHANGED:
                ProtocolRouter.instance.dispatch(MailController.instance, frame);
                break;
            case Protocol.FRIEND_CHANGED:
                ProtocolRouter.instance.dispatch(FriendController.instance, frame);
                ChatController.instance.refreshVisibility();
                break;
            case Protocol.CHAT_CHANGED:
                ProtocolRouter.instance.dispatch(ChatController.instance, frame);
                break;
        }
    }

    /** 将商业进度变化分发给各自的控制器。 */
    private acceptCommerceChange(frame: GameFrame): void {
        switch (frame.name) {
            case Protocol.COMMERCE_ORDER_FULFILLED:
                ProtocolRouter.instance.dispatch(CommerceController.instance, frame);
                RetentionController.instance.refresh();
                SevenDayTargetController.instance.refresh();
                break;
            case Protocol.COMMERCE_FIRST_RECHARGE_CHANGED:
                ProtocolRouter.instance.dispatch(FirstRechargeController.instance, frame);
                break;
            case Protocol.COMMERCE_MONTH_CARD_CHANGED:
                ProtocolRouter.instance.dispatch(MonthCardController.instance, frame);
                FundController.instance.refresh();
                break;
            case Protocol.ONLINE_REWARD_CHANGED:
                ProtocolRouter.instance.dispatch(OnlineRewardController.instance, frame);
                break;
            case Protocol.COMMERCE_PRIVILEGE_CHANGED:
                ProtocolRouter.instance.dispatch(PrivilegeShopController.instance, frame);
                break;
            case Protocol.COMMERCE_FUND_CHANGED:
                ProtocolRouter.instance.dispatch(FundController.instance, frame);
                break;
            case Protocol.COMMERCE_DAILY_PURCHASE_CHANGED:
            case Protocol.COMMERCE_PACKS_CHANGED:
                ProtocolRouter.instance.dispatch(CommercePacksController.instance, frame);
                break;
            case Protocol.COMMERCE_HERO_PASS_CHANGED:
                ProtocolRouter.instance.dispatch(HeroPassController.instance, frame);
                break;
            case Protocol.SEVEN_DAY_TARGET_CHANGED:
                ProtocolRouter.instance.dispatch(SevenDayTargetController.instance, frame);
                break;
            case Protocol.RETENTION_CHANGED:
                ProtocolRouter.instance.dispatch(RetentionController.instance, frame);
                break;
            case Protocol.COMMERCE_ADVENTURE_DIARY_CHANGED:
                ProtocolRouter.instance.dispatch(AdventureDiaryController.instance, frame);
                break;
            case Protocol.COMMERCE_TRIGGER_GIFT_CHANGED:
                ProtocolRouter.instance.dispatch(TriggerGiftController.instance, frame);
                break;
        }
    }

    /** 提交资产整包后更新红点与副本结果，恢复鉴权时重读可见玩法、公会赛程及聊天频道。 */
    private acceptState(frame: GameFrame): void {
        const authenticated = frame.name === Protocol.SESSION_AUTHENTICATE;
        const previousGuild = this.accountModel.snapshot.role?.guildName;
        const previousLevel = this.accountModel.snapshot.role?.level;
        const previousWorld = ChatShareUtils.worldLevel;
        const accepted = GlobalEvent.batchNotifications(() => {
            if (!this.assets.apply(frame)) {
                return false;
            }
            if (authenticated) {
                DailyDungeonController.instance.refreshVisible();
                DreamlandController.instance.refreshVisible();
                TrialController.instance.refreshVisible();
                TrialShopController.instance.refreshVisible();
                TavernDispatchController.instance.refreshVisible();
                RainbowController.instance.refreshVisible();
                HeroAdviceController.instance.refreshVisible();
                TowerController.instance.refreshVisible();
                ArenaController.instance.refreshVisible();
            }
            this.redDots.refreshSnapshot(authenticated);
            return true;
        });
        if (!accepted) {
            return;
        }
        if (authenticated || frame.name === Protocol.SESSION_LOGIN) {
            FirstRechargeController.instance.sync();
            CommercePacksController.instance.sync();
            TriggerGiftController.instance.sync();
            HeroPassController.instance.sync();
            AdventureDiaryController.instance.sync();
            RetentionController.instance.sync();
            SevenDayTargetController.instance.sync();
            MonthCardController.instance.sync();
            OnlineRewardController.instance.sync();
            HeroPrayerController.instance.sync();
            SecretShopController.instance.sync();
            GrowthGiftController.instance.sync();
            FundController.instance.sync();
            PrivilegeShopController.instance.sync();
            this.commerceSyncPending = true;
            this.syncCommerce();
        }
        this.rewards.controller.observeRevision(this.assets.acceptedRevision);
        HadesController.instance.sync(this.homeReady, authenticated);
        FloatingIslandsController.instance.sync(this.homeReady, authenticated, this.assets.acceptedRevision);
        TimeTowerController.instance.sync(this.homeReady, authenticated, this.assets.acceptedRevision);
        DragonController.instance.observeAssets();
        TimeTempleController.instance.observeAssets(this.assets.acceptedRevision);
        MagicCubeController.instance.observeAssets(this.assets.acceptedRevision);
        HeroFashionController.instance.observeAssets(this.assets.acceptedRevision);
        GoddessFashionController.instance.observeAssets(this.assets.acceptedRevision);
        AltarController.instance.observeAssets(this.assets.acceptedRevision);
        ProphetController.instance.observeAssets(this.assets.acceptedRevision);
        HeroStarController.instance.observeAssets(this.assets.acceptedRevision);
        HeroTalentController.instance.observeAssets(this.assets.acceptedRevision);
        HeroGodEquipmentController.instance.observeAssets(this.assets.acceptedRevision);
        BlessingPoolController.instance.observeAssets(this.assets.acceptedRevision);
        GuildTechnologyController.instance.observeAssets(this.assets.acceptedRevision);
        GuildDungeonController.instance.observeAssets(this.assets.acceptedRevision);
        const guildChanged = previousGuild !== this.accountModel.snapshot.role?.guildName;
        if (authenticated) {
            GuildWorldBossController.instance.resetCitySchedule();
            VideoController.instance.resume();
            HeroCommentController.instance.resume();
        }
        GuildController.instance.refreshRoleState(authenticated, guildChanged);
        if (authenticated || guildChanged) {
            GuildTechnologyController.instance.refreshVisible();
            this.refreshGuildActivities();
        }
        this.refreshRankingAccess();
        if (authenticated || previousLevel !== this.accountModel.snapshot.role?.level) {
            this.heroPalace.sync(this.homeReady, authenticated);
            HeroAstrolabeController.instance.sync(this.homeReady, authenticated);
            ShelterController.instance.sync(this.homeReady, authenticated);
            RuinsController.instance.sync(this.homeReady, authenticated);
            DragonController.instance.sync(this.homeReady, authenticated);
            TimeTempleController.instance.sync(this.homeReady, authenticated);
            MagicCubeController.instance.sync(this.homeReady, authenticated);
            HeroFashionController.instance.sync(this.homeReady, authenticated);
            GoddessFashionController.instance.sync(this.homeReady, authenticated);
        }
        // 跨过分享门槛必须补读原有文本历史，仅增量读取会漏掉旧卡片。
        const level = this.accountModel.snapshot.role?.level;
        const store = ProjectConfigStore.instance;
        const world = ChatShareUtils.worldLevel;
        const accessChanged = previousLevel !== undefined && (previousLevel !== level || previousWorld !== world)
            && store.getPackageVersion() && ChatShareUtils.accessChanged(previousLevel, previousWorld, level ?? 0, world);
        if (guildChanged || accessChanged) {
            VideoController.instance.accessChanged();
        }
        if (accessChanged) {
            ChatController.instance.refreshVisibility();
        } else if (guildChanged) {
            ChatController.instance.refreshGuildVisibility();
        } else if (authenticated || previousLevel !== level) {
            ChatController.instance.refresh();
        }
        if (authenticated || guildChanged) {
            GlobalEvent.instance.emit(ChatEvent.SharesRefresh, undefined);
        }
        if (authenticated) {
            MarketController.instance.reloadVisible();
            BlackMarketController.instance.reloadVisible();
            TalentShopController.instance.reloadVisible();
            HeroStarController.instance.resume();
            HeroTalentController.instance.resume();
            HeroGodEquipmentController.instance.resume();
            AltarController.instance.reloadVisible();
            ProphetController.instance.reloadVisible();
            BlessingPoolController.instance.resume();
            SmithController.instance.resume();
            this.resumePending = this.homeReady;
            this.resumeHomeReads();
        } else if (previousLevel !== this.accountModel.snapshot.role?.level) {
            BlessingPoolController.instance.refreshAccess(previousLevel ?? 0);
            PrivilegeShopController.instance.refresh();
            FundController.instance.refresh();
            CommercePacksController.instance.refresh();
            TriggerGiftController.instance.refresh();
            HeroPassController.instance.refresh();
            AdventureDiaryController.instance.refresh();
            RetentionController.instance.refresh();
            if (frame.name !== Protocol.SESSION_LOGIN) {
                SevenDayTargetController.instance.refresh();
            }
        }
    }

    /** 重连首批请求可能已满。四项预读加可见的排行详情、好友搜索共需六席，余量不足留到主城下一拍。 */
    private resumeHomeReads(): void {
        if (!this.resumePending || this.socket.availableRequestSlots < 6) {
            return;
        }
        this.resumePending = false;
        QuestController.instance.refresh();
        RankingController.instance.refreshVisible();
        FriendController.instance.refreshVisible();
        MailController.instance.refreshVisible();
    }

    /** 主城根页准备完成后，先按已提交的角色快照投影首屏提醒。 */
    public prepareHomeRedDots(): void {
        this.redDots.setReady(true);
    }

    /** 主城及游戏配置就绪后开放反馈、红点和聊天预读。 */
    public setHomeReady(ready: boolean): void {
        // 同路由资产推送也会触发主城就绪通知。四项预读只在进入时启动，退出仍逐次清理。
        const notifyEntry = !ready || !this.homeReady;
        this.homeReady = ready;
        if (!ready) {
            this.resumePending = false;
        }
        this.syncCommerce();
        this.rewards.setReady(ready);
        this.redDots.setReady(ready);
        BlessingPoolController.instance.setHomeReady(ready);
        GuildController.instance.setHomeReady(ready);
        this.refreshRankingAccess();
        if (notifyEntry) {
            QuestController.instance.setHomeReady(ready);
            RankingController.instance.setHomeReady(ready);
        }
        this.heroPalace.sync(ready);
        HeroAstrolabeController.instance.sync(ready);
        ShelterController.instance.sync(ready);
        RuinsController.instance.sync(ready);
        HadesController.instance.sync(ready);
        FloatingIslandsController.instance.sync(ready);
        TimeTowerController.instance.sync(ready);
        DragonController.instance.sync(ready);
        TimeTempleController.instance.sync(ready);
        MagicCubeController.instance.sync(ready);
        HeroFashionController.instance.sync(ready);
        GoddessFashionController.instance.sync(ready);
        if (notifyEntry) {
            FriendController.instance.setHomeReady(ready);
            MailController.instance.setHomeReady(ready);
        }
        ChatController.instance.setHomeReady(ready);
        this.questCompletion.setReady(ready);
    }

    /** 首次补单等完整语种与主城提示就绪，重连在提交鉴权快照后补单。 */
    private syncCommerce(): void {
        if (this.homeReady && this.commerceSyncPending) {
            this.commerceSyncPending = false;
            CommerceController.instance.sync(this.assets.acceptedRevision);
        }
    }

    /** 使用当前配置和真实角色等级决定是否预读排行榜红点。 */
    private refreshRankingAccess(): void {
        const role = this.accountModel.snapshot.role;
        const config = ProjectConfigStore.instance;
        const gate = config.getPackageVersion() ? config.getConfig(GlobalConfig.OpenCondition, "main_rank") : undefined;
        RankingController.instance.setUnlocked(!!role && !!gate && EntryGateUtils.isEntryOpen(gate, role.level, 0));
    }

    /** 撤销回调、停止操作，释放模块及其对协议和界面的订阅。 */
    public dispose(): void {
        this.unbind();
        GlobalEvent.instance.offTarget(this);
        this.assets.dispose();
        this.redDots.dispose();
        this.questCompletion.dispose();
        this.sessions.dispose();
        this.rewards.dispose();
        BagController.instance.dispose();
    }
}
