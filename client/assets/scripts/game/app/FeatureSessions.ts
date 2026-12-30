/**
 * 为当前场景装配需要随角色切换清理的玩法操作，每个控制器在启动时登记一次。
 * ApplicationModules 将本对象交给资产绑定重置，并在退出场景时释放。快照交付与页面恢复由应用协调。
 */
import { BattleSessionManager } from "../../features/battle/BattleSessionManager";
import type { AccountController } from "../../features/account/AccountController";
import type { AccountModel } from "../../features/account/AccountModel";
import type { AccountOperations } from "../../features/account/AccountOperations";
import { ProphetController } from "../../features/prophet/ProphetController";
import { AltarController } from "../../features/altar/AltarController";
import { BlessingPoolController } from "../../features/blessingpool/BlessingPoolController";
import { HeroAdviceController } from "../../features/advice/HeroAdviceController";
import { ArenaController } from "../../features/arena/ArenaController";
import { MainChapterSession } from "../../features/battle/MainChapterSession";
import { BlackMarketController } from "../../features/blackmarket/BlackMarketController";
import { TalentShopController } from "../../features/talentshop/TalentShopController";
import { HeroCommentController } from "../../features/hero/HeroCommentController";
import { HeroTalentController } from "../../features/hero/HeroTalentController";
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
import { FundController } from "../../features/commerce/FundController";
import { PrivilegeShopController } from "../../features/commerce/PrivilegeShopController";
import { SecretShopController } from "../../features/commerce/SecretShopController";
import { GrowthGiftController } from "../../features/commerce/GrowthGiftController";
import { DreamlandController } from "../../features/dreamland/DreamlandController";
import { DailyDungeonController } from "../../features/dungeon/DailyDungeonController";
import { FriendController } from "../../features/friend/FriendController";
import { GoddessFashionController } from "../../features/goddess/GoddessFashionController";
import { GoddessController } from "../../features/goddess/GoddessController";
import { GuildController } from "../../features/guild/GuildController";
import { GuildDungeonController } from "../../features/guild/GuildDungeonController";
import { GuildTechnologyController } from "../../features/guild/GuildTechnologyController";
import { GuildWarController } from "../../features/guild/GuildWarController";
import { GuildWorldBossController } from "../../features/guild/GuildWorldBossController";
import { HeroArtifactController } from "../../features/hero/HeroArtifactController";
import { HeroEquipmentController } from "../../features/hero/HeroEquipmentController";
import { HeroGodEquipmentController } from "../../features/hero/HeroGodEquipmentController";
import { HeroJewelController } from "../../features/hero/HeroJewelController";
import { HeroLevelController } from "../../features/hero/HeroLevelController";
import { HeroRosterModel } from "../../features/hero/HeroRosterModel";
import { HeroStarController } from "../../features/hero/HeroStarController";
import { MailController } from "../../features/mail/MailController";
import { MarketController } from "../../features/market/MarketController";
import { HeroPrayerController } from "../../features/hero/HeroPrayerController";
import { OnlineRewardController } from "../../features/onlinereward/OnlineRewardController";
import { QuestController } from "../../features/quest/QuestController";
import { RainbowController } from "../../features/rainbow/RainbowController";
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
import { HeroPalaceController } from "../../features/heropalace/HeroPalaceController";
import { RankingController } from "../../features/ranking/RankingController";
import type { RewardNotice } from "../../features/reward/data/RewardNoticeData";
import type { RewardBinding } from "../../features/reward/RewardBinding";
import { SmithController } from "../../features/smith/SmithController";
import { TowerController } from "../../features/tower/TowerController";
import { TrialController } from "../../features/trial/TrialController";
import { TrialShopController } from "../../features/trial/TrialShopController";
import { TavernDispatchController } from "../../features/tavern/TavernDispatchController";
import { VipController } from "../../features/vip/VipController";
import type { BaseController } from "../../kernel/framework/BaseController";

export class FeatureSessions {
    /** 负责主线宝箱和结算展示，主线控制器另外接收统一资产快照。 */
    public readonly chapter: MainChapterSession;
    /** 按换号和退出时的先后次序保存已初始化的玩法，角色清理后仍可服务下一会话。 */
    private readonly controllers: readonly BaseController[];

    /**
     * 在账号开始恢复前注入当前连接和奖励展示能力，再逐个登记协议与监听。
     * 铁匠铺在操作时通过 readRevision 读取已提交版本，主线在其余玩法就绪后接管宝箱。
     */
    public constructor(
        account: AccountController,
        model: AccountModel,
        operations: AccountOperations,
        rewards: RewardBinding,
        readRevision: () => number,
    ) {
        const start = FeatureSessions.start;
        const restore = (notice: RewardNotice) => rewards.restore(notice);
        this.controllers = [
            start(HeroAdviceController.instance, operations),
            start(HeroLevelController.instance, operations, model),
            start(HeroEquipmentController.instance, operations),
            start(HeroStarController.instance, operations, model, rewards, readRevision),
            start(HeroAstrolabeController.instance, operations, model),
            start(HeroJewelController.instance, operations),
            start(HeroCommentController.instance, operations, model),
            start(HeroGodEquipmentController.instance, operations, HeroRosterModel.instance, model, readRevision, restore),
            start(HeroArtifactController.instance, operations, model),
            start(MarketController.instance, operations, model),
            start(BlackMarketController.instance, operations, model),
            start(TalentShopController.instance, operations, model),
            start(HeroTalentController.instance, operations, readRevision),
            start(CommerceController.instance, operations, rewards, model),
            start(HeroPrayerController.instance, operations),
            start(CommercePacksController.instance, operations, rewards),
            start(TriggerGiftController.instance, operations),
            start(HeroPassController.instance, operations, rewards),
            start(AdventureDiaryController.instance, operations, rewards),
            start(RetentionController.instance, operations, rewards),
            start(SevenDayTargetController.instance, operations, rewards),
            start(FirstRechargeController.instance, operations),
            start(MonthCardController.instance, operations, rewards),
            start(OnlineRewardController.instance, operations),
            start(FundController.instance, operations, rewards),
            start(PrivilegeShopController.instance, operations, rewards),
            start(SecretShopController.instance, operations),
            start(GrowthGiftController.instance, operations),
            start(AltarController.instance, operations, model, restore, readRevision),
            start(ProphetController.instance, operations, model, rewards, readRevision),
            start(BlessingPoolController.instance, operations, model, restore, readRevision),
            start(SmithController.instance, operations, readRevision),
            start(TavernDispatchController.instance, operations, rewards, model, readRevision),
            start(DailyDungeonController.instance, operations, rewards),
            start(DreamlandController.instance, operations, rewards),
            start(TrialController.instance, operations, rewards),
            start(TrialShopController.instance, operations, rewards),
            start(RainbowController.instance, operations),
            start(ShelterController.instance, operations, model, restore),
            start(RuinsController.instance, operations, model),
            start(HadesController.instance, operations, model, rewards),
            start(FloatingIslandsController.instance, operations, model),
            start(TimeTowerController.instance, operations, model),
            start(DragonController.instance, operations, model),
            start(TimeTempleController.instance, operations, model),
            start(MagicCubeController.instance, operations, model),
            start(HeroFashionController.instance, operations, model),
            start(VideoController.instance, operations, model),
            start(TowerController.instance, operations, rewards),
            start(ArenaController.instance, operations, rewards),
            start(GuildController.instance, operations, model),
            ...FeatureSessions.startGuildActivities(operations, model, restore),
            start(VipController.instance, operations, rewards),
            start(GoddessController.instance, operations),
            start(GoddessFashionController.instance, operations, model),
            start(QuestController.instance, operations, restore),
            start(HeroPalaceController.instance, operations, model),
            start(RankingController.instance, operations, restore),
            start(FriendController.instance, operations, restore),
            ...FeatureSessions.startChatAndMail(operations, restore),
        ];
        this.chapter = new MainChapterSession(account, operations, rewards);
    }

    /** 使用各控制器声明的参数注入依赖并初始化，返回同一实例用于后续重置和释放。 */
    private static start<Dependencies extends unknown[]>(
        controller: BaseController & { configure(...dependencies: Dependencies): void },
        ...dependencies: Dependencies
    ): BaseController {
        controller.configure(...dependencies);
        controller.initialize();
        return controller;
    }

    /** 公会科技在副本、世界首领和公会战之后初始化，沿用原角色清理顺序，优先撤销科技操作。 */
    private static startGuildActivities(
        operations: AccountOperations,
        model: AccountModel,
        restore: (notice: RewardNotice) => void,
    ): BaseController[] {
        const dungeon = FeatureSessions.start(GuildDungeonController.instance, operations);
        const worldBoss = FeatureSessions.start(GuildWorldBossController.instance, operations);
        const war = FeatureSessions.start(GuildWarController.instance, operations, model, restore);
        const technology = FeatureSessions.start(GuildTechnologyController.instance, operations);
        return [technology, dungeon, worldBoss, war];
    }

    /** 按原顺序先启动聊天，再启动邮件；旧角色退出时先结束邮件，后解除聊天会话。 */
    private static startChatAndMail(
        operations: AccountOperations,
        restore: (notice: RewardNotice) => void,
    ): BaseController[] {
        const chat = FeatureSessions.start(ChatController.instance, operations);
        const mail = FeatureSessions.start(MailController.instance, operations, restore);
        return [mail, chat];
    }

    /** 换号时先取消主线宝箱确认，然后清空各玩法的在途操作与角色状态。 */
    public resetSession(): void {
        BattleSessionManager.instance.resetSession();
        this.chapter.resetSession();
        for (const controller of this.controllers) {
            controller.resetSession();
        }
    }

    /** 场景结束时按换号次序释放玩法监听，主线控制器的协议绑定另由资产绑定释放。 */
    public dispose(): void {
        BattleSessionManager.instance.resetSession();
        this.chapter.dispose();
        for (const controller of this.controllers) {
            controller.dispose();
        }
    }
}
