/**
 * 用当前角色已提交的数据驱动游戏红点。启动装配负责订阅和清理，
 * 红点树只保存显隐，模块 Model 仍是玩法数据的唯一来源。
 */
import { DAILY_DUNGEON_ENTRIES, DAILY_DUNGEON_KINDS, type DailyDungeonKind } from "../../features/dungeon/data/DailyDungeonData";
import { CityNavigationUtils } from "../config/CityNavigationUtils";
import { EntryGateUtils } from "../config/EntryGateUtils";
import { ProjectConfigStore } from "../config/ProjectConfigStore";
import { GlobalConfig } from "../config/GlobalConfig";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { GlobalEvent } from "../../kernel/framework/GlobalEvent";
import { GlobalRedDot } from "../../kernel/framework/ui/GlobalRedDot";
import type { AccountModel } from "../../features/account/AccountModel";
import { BagModel } from "../../features/bag/BagModel";
import { BlessingPoolModel } from "../../features/blessingpool/BlessingPoolModel";
import { BlessingPoolEvent } from "../../features/blessingpool/utils/BlessingPoolEvent";
import { HeroPieceComposeUtils } from "../../features/bag/utils/HeroPieceComposeUtils";
import { MainChapterModel } from "../../features/battle/MainChapterModel";
import { MainChapterRedDotUtils } from "../../features/battle/utils/MainChapterRedDotUtils";
import { GameRedDotKey } from "../../features/common/utils/GameRedDotKey";
import { FirstRechargeModel } from "../../features/commerce/FirstRechargeModel";
import { CommercePacksModel } from "../../features/commerce/CommercePacksModel";
import { CommercePacksEvent } from "../../features/commerce/utils/CommercePacksEvent";
import { MonthCardModel } from "../../features/commerce/MonthCardModel";
import { FundModel } from "../../features/commerce/FundModel";
import { FundEvent } from "../../features/commerce/utils/FundEvent";
import { PrivilegeShopModel } from "../../features/commerce/PrivilegeShopModel";
import { PrivilegeShopEvent } from "../../features/commerce/utils/PrivilegeShopEvent";
import { GrowthGiftModel } from "../../features/commerce/GrowthGiftModel";
import { GrowthGiftEvent } from "../../features/commerce/utils/GrowthGiftEvent";
import { CommerceEvent } from "../../features/commerce/utils/CommerceEvent";
import { DailyDungeonController } from "../../features/dungeon/DailyDungeonController";
import { DailyDungeonModel } from "../../features/dungeon/DailyDungeonModel";
import { FirstSummonUtils } from "../../features/hero/utils/FirstSummonUtils";
import { HeroRosterModel } from "../../features/hero/HeroRosterModel";
import { HeroCreationUtils } from "../../features/hero/utils/HeroCreationUtils";
import { HeroRedDotUtils } from "../../features/hero/utils/HeroRedDotUtils";
import { QuestModel } from "../../features/quest/QuestModel";
import { GoddessFashionController } from "../../features/goddess/GoddessFashionController";
import { GoddessFashionEvent } from "../../features/goddess/utils/GoddessFashionEvent";
import { HeroAstrolabeController } from "../../features/astrolabe/HeroAstrolabeController";
import { ShelterController } from "../../features/shelter/ShelterController";
import { RuinsController } from "../../features/ruins/RuinsController";
import { HadesController } from "../../features/hades/HadesController";
import { FloatingIslandsController } from "../../features/floating/FloatingIslandsController";
import { TimeTowerController } from "../../features/timetower/TimeTowerController";
import { HadesEvent } from "../../features/hades/utils/HadesEvent";
import { FloatingIslandsEvent } from "../../features/floating/utils/FloatingIslandsEvent";
import { TimeTowerEvent } from "../../features/timetower/utils/TimeTowerEvent";
import { DragonController } from "../../features/dragon/DragonController";
import { HeroAstrolabeEvent } from "../../features/astrolabe/utils/HeroAstrolabeEvent";
import { HeroPalaceController } from "../../features/heropalace/HeroPalaceController";
import { HeroPalaceEvent } from "../../features/heropalace/utils/HeroPalaceEvent";
import { RankingModel } from "../../features/ranking/RankingModel";
import { FriendModel } from "../../features/friend/FriendModel";
import { ChatModel } from "../../features/chat/ChatModel";
import { MailModel } from "../../features/mail/MailModel";
import { VipModel } from "../../features/vip/VipModel";
import { MainChapterEvent } from "../../features/battle/utils/MainChapterEvent";
import { ChatEvent } from "../../features/chat/utils/ChatEvent";
import { FriendEvent } from "../../features/friend/utils/FriendEvent";
import { MailEvent } from "../../features/mail/utils/MailEvent";
import { QuestEvent } from "../../features/quest/utils/QuestEvent";
import { RankingEvent } from "../../features/ranking/utils/RankingEvent";

import { HeroPassController } from "../../features/commerce/HeroPassController";
import { HeroPassEvent } from "../../features/commerce/utils/HeroPassEvent";
import { AdventureDiaryController } from "../../features/commerce/AdventureDiaryController";
import { SevenDayTargetController } from "../../features/commerce/SevenDayTargetController";
import { SevenDayTargetEvent } from "../../features/commerce/utils/SevenDayTargetEvent";
import { AdventureDiaryEvent } from "../../features/commerce/utils/AdventureDiaryEvent";
import { RetentionModel } from "../../features/commerce/RetentionModel";
import { RetentionEvent } from "../../features/commerce/utils/RetentionEvent";

export class ApplicationRedDots {
    /** 主城就绪且配置可读取时才投影业务状态。 */
    private ready = false;
    /** 当前角色唯一的时间刷新任务，离开游戏根页时清理。 */
    private clockTask: ReturnType<typeof setInterval> | null = null;
    /** 副本列表影响资格的等级、阵容版本及上阵战力，供合并同一状态的后台查询。 */
    private dungeonInputs = "";
    /** 各副本下一次允许补读的服务器 Unix 秒，读取到有效状态后移除对应限制。 */
    private readonly nextDungeonRefresh = new Map<DailyDungeonKind, number>();
    /** 主线进度监听在应用退出时解除。 */
    private readonly unbindChapter: () => void;
    /** 任务快照变化后重算共用入口红点，随应用解除。 */
    private readonly unbindQuest: () => void;
    /** 排行总览变化后重算主城入口的点赞红点。 */
    private readonly unbindRanking: () => void;
    /** 殿堂名次与膜拜状态由独立快照更新。 */
    private readonly unbindHeroPalace: () => void;
    private readonly unbindAstrolabe: () => void;
    private readonly unbindGoddessFashion: () => void;
    private readonly unbindHades: () => void;
    private readonly unbindFloatingIslands: () => void;
    private readonly unbindTimeTower: () => void;
    /** 祈福状态变化后重算许愿所建筑提示。 */
    private readonly unbindBlessing: () => void;
    /** 首充和月卡状态独立于资产整包，应用退出时解除订阅。 */
    private readonly unbindCommerce: readonly (() => void)[];
    /** 好友通知和收件箱通知各有独立的解绑。 */
    private readonly unbindSocial: readonly (() => void)[];

    /**
     * 监听玩法及社交快照，等待场景装配完成后再读配置。
     * @param account 当前应用的角色快照，用于入口等级和升级金币。
     */
    public constructor(private readonly account: AccountModel, private readonly resumeReads?: () => void) {
        this.unbindChapter = GlobalEvent.instance.on(MainChapterEvent.Updated, this, this.refreshChapter);
        this.unbindQuest = GlobalEvent.instance.on(QuestEvent.Updated, this, this.refreshQuest);
        this.unbindRanking = GlobalEvent.instance.on(RankingEvent.Updated, this, this.refreshRanking);
        this.unbindHeroPalace = GlobalEvent.instance.on(HeroPalaceEvent.Updated, this, this.refreshHeroPalace);
        this.unbindHades = GlobalEvent.instance.on(HadesEvent.Updated, this, this.refreshHades);
        this.unbindFloatingIslands = GlobalEvent.instance.on(FloatingIslandsEvent.Updated, this, this.refreshFloatingIslands);
        this.unbindTimeTower = GlobalEvent.instance.on(TimeTowerEvent.Updated, this, this.refreshTimeTower);
        this.unbindGoddessFashion = GlobalEvent.instance.on(GoddessFashionEvent.UPDATED, this, this.refreshGoddessFashion);
        this.unbindAstrolabe = GlobalEvent.instance.on(HeroAstrolabeEvent.Updated, this, this.refreshAstrolabe);
        this.unbindBlessing = GlobalEvent.instance.on(BlessingPoolEvent.Updated, this, this.refreshBlessing);
        this.unbindCommerce = [
            GlobalEvent.instance.on(CommerceEvent.FirstRechargeUpdated, this, this.refreshFirstRecharge),
            GlobalEvent.instance.on(CommercePacksEvent.Changed, this, this.refreshPacks),
            GlobalEvent.instance.on(CommerceEvent.MonthCardUpdated, this, this.refreshMonthCard),
            GlobalEvent.instance.on(FundEvent.Changed, this, this.refreshFund),
            GlobalEvent.instance.on(HeroPassEvent.Changed, this, this.refreshHeroPass),
            GlobalEvent.instance.on(AdventureDiaryEvent.Changed, this, this.refreshAdventureDiary),
            GlobalEvent.instance.on(RetentionEvent.Changed, this, this.refreshRetention),
            GlobalEvent.instance.on(SevenDayTargetEvent.Changed, this, this.refreshSevenDayTarget),
            GlobalEvent.instance.on(PrivilegeShopEvent.Updated, this, this.refreshPrivilegeShop),
            GlobalEvent.instance.on(GrowthGiftEvent.Updated, this, this.refreshGrowthGift),
        ];
        this.unbindSocial = [
            GlobalEvent.instance.on(FriendEvent.Updated, this, this.refreshSocial),
            GlobalEvent.instance.on(MailEvent.Updated, this, this.refreshSocial),
            GlobalEvent.instance.on(ChatEvent.Updated, this, this.refreshSocial),
        ];
    }

    /** 配置包和主城均可用后读取当前快照，启动召唤计时和副本资格补查。 */
    public setReady(ready: boolean): void {
        if (ready === this.ready) {
            return;
        }
        this.ready = ready;
        this.refreshHades();
        this.refreshFloatingIslands();
        this.refreshTimeTower();
        this.refreshGoddessFashion();
        this.refreshAstrolabe();
        this.refreshHeroPalace();
        this.refreshFirstRecharge();
        this.refreshPacks();
        this.refreshMonthCard();
        this.refreshFund();
        this.refreshHeroPass();
        this.refreshAdventureDiary();
        this.refreshRetention();
        this.refreshSevenDayTarget();
        this.refreshPrivilegeShop();
        this.refreshGrowthGift();
        if (ready) {
            this.refreshSnapshot();
            this.refreshChapter();
            this.refreshQuest();
            this.refreshRanking();
            this.refreshSocial();
            this.clockTask = setInterval(() => {
                this.refreshSummon();
                this.refreshBlessing();
                this.refreshDungeonIfNeeded();
                HeroPalaceController.instance.tick();
                ShelterController.instance.tick();
                RuinsController.instance.tick();
                HadesController.instance.tick();
                FloatingIslandsController.instance.tick();
                TimeTowerController.instance.tick();
                // 查询仍在途或正等待重试时，到点也须立即撤下入口提醒。
                this.refreshFloatingIslands();
                this.refreshTimeTower();
                DragonController.instance.tick();
                this.resumeReads?.();
            }, 1_000);
        } else if (this.clockTask !== null) {
            clearInterval(this.clockTask);
            this.clockTask = null;
        }
    }

    /**
     * 角色、库存、名册和契约任务提交后重算各功能和培养页签，首次等待配置包和主城就绪。
     * @param forceDungeon 同角色鉴权恢复后重新确认独立副本资格。
     */
    public refreshSnapshot(forceDungeon = false): void {
        const role = this.account.snapshot.role;
        if (!this.ready || !role || !ProjectConfigStore.instance.getPackageVersion()) {
            return;
        }
        const manager = GlobalRedDot.instance;
        const roster = HeroRosterModel.instance.snapshot;
        const bag = BagModel.instance;
        const hero = HeroRedDotUtils.project(roster, bag, role);
        const creationGate = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, "main_hero_make");
        const creationReady = !!creationGate && EntryGateUtils.isEntryOpen(creationGate, role.level, 0)
            && bag.snapshot.synced && HeroCreationUtils.options(roster.heroes, id => bag.quantity(id)).some(option => option.ready);
        const pieces: Record<string, boolean> = {};
        if (bag.snapshot.synced) {
            for (const item of bag.items) {
                const definition = HeroPieceComposeUtils.definition(item.itemId);
                if (definition && item.quantity >= definition.required) {
                    pieces[GameRedDotKey.bagPiece(item.itemId)] = true;
                }
            }
        }
        GlobalEvent.batchNotifications(() => {
            manager.replaceBranch(GameRedDotKey.HERO_DETAIL, hero.details);
            manager.replaceBranch(GameRedDotKey.HERO_GROWTH, hero.growth);
            manager.set(GameRedDotKey.HERO, hero.lineupReady);
            manager.set(GameRedDotKey.HERO_CREATION, creationReady);
            manager.replaceBranch(GameRedDotKey.BAG_PIECES, pieces);
            manager.set(GameRedDotKey.VIP_TASKS, VipModel.instance.state?.tasks.some(task =>
                !task.claimed && task.progress !== undefined && task.progress >= task.target) ?? false);
            this.refreshSummon();
            this.refreshBlessing();
            this.refreshHeroPalace();
        });
        const gate = CityNavigationUtils.bottomGate("dungeon");
        const dailyGate = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, "main_mission");
        if (!gate || !dailyGate || !EntryGateUtils.isEntryOpen(gate, role.level, 0)
            || !EntryGateUtils.isEntryOpen(dailyGate, role.level, 0)) {
            this.dungeonInputs = "";
            for (const kind of DAILY_DUNGEON_KINDS) {
                manager.set(DAILY_DUNGEON_ENTRIES[kind].reminder, false);
            }
            return;
        }
        const deployed = new Set(roster.mainFormation?.slots.map(slot => slot.heroId));
        const power = roster.heroes.filter(hero => deployed.has(hero.id)).map(hero => hero.panelStats?.power);
        const inputs = JSON.stringify([role.level, roster.mainFormation?.version, power]);
        if (forceDungeon || this.dungeonInputs !== inputs) {
            this.dungeonInputs = inputs;
            for (const kind of DAILY_DUNGEON_KINDS) {
                if (this.dungeonAvailable(kind, role.level)) {
                    DailyDungeonController.instance.refreshReminder(kind);
                } else {
                    manager.set(DAILY_DUNGEON_ENTRIES[kind].reminder, false);
                }
            }
        }
    }

    /** 先熄灭上一角色的所有分支，再等待新角色快照和页面就绪。 */
    public resetSession(): void {
        this.setReady(false);
        this.dungeonInputs = "";
        this.nextDungeonRefresh.clear();
        GlobalRedDot.instance.reset();
    }

    /** 释放应用的计时和主线通知，清空该应用显示状态。 */
    public dispose(): void {
        this.unbindChapter();
        this.unbindQuest();
        this.unbindRanking();
        this.unbindHeroPalace();
        this.unbindAstrolabe();
        this.unbindHades();
        this.unbindFloatingIslands();
        this.unbindTimeTower();
        this.unbindGoddessFashion();
        this.unbindBlessing();
        this.unbindCommerce.forEach(stop => stop());
        this.unbindSocial.forEach(stop => stop());
        this.resetSession();
    }

    /** 仅当前角色入口可见且至少一档有奖励可领时点亮首充红点。 */
    private refreshFirstRecharge(): void {
        const model = FirstRechargeModel.instance;
        GlobalRedDot.instance.set(GameRedDotKey.FIRST_RECHARGE,
            this.ready && model.entryVisible && model.snapshot?.tiers.some(tier => tier.hasClaimable) === true);
    }

    /** 七登单独提示，签到和两档积天由福利入口统一汇总。 */
    private refreshRetention(): void {
        const state = this.ready ? RetentionModel.instance.state : undefined;
        GlobalRedDot.instance.setMany({
            [GameRedDotKey.SEVEN_DAY_LOGIN]: !!state?.sevenDayLogin.redDot,
            [GameRedDotKey.RETENTION_SIGN_IN]: !!state?.monthlySignIn.redDot,
            [GameRedDotKey.RECHARGE_DAYS_LOW]: !!state?.rechargeDaysLow.redDot,
            [GameRedDotKey.RECHARGE_DAYS_HIGH]: !!state?.rechargeDaysHigh.redDot,
        });
    }

    /** 当前角色至少有一张月卡可领时点亮福利红点。 */
    private refreshMonthCard(): void {
        const cards = this.ready ? MonthCardModel.instance.snapshot?.cards ?? [] : [];
        GlobalRedDot.instance.setMany({
            [GameRedDotKey.MONTH_CARD_HONOR]: cards.some(card => card.cardType === 1 && card.active && card.claimableDays > 0),
            [GameRedDotKey.MONTH_CARD_SUPREME]: cards.some(card => card.cardType === 2 && card.active && card.claimableDays > 0),
        });
    }

    /** 福利汇总成长基金，月度基金两档独立汇总到左轨入口。 */
    private refreshFund(): void {
        const fund = FundModel.instance;
        GlobalRedDot.instance.setMany({
            [GameRedDotKey.GROWTH_FUND]: this.ready && !!fund.state?.growth.redDot,
            [GameRedDotKey.MONTH_FUND_STANDARD]: this.ready && !!fund.monthProduct("month_fund_21")?.redDot,
            [GameRedDotKey.MONTH_FUND_PREMIUM]: this.ready && !!fund.monthProduct("month_fund_22")?.redDot,
        });
    }

    /** 战令奖励和可领任务汇总为独立左轨红点。 */
    private refreshHeroPass(): void {
        const pass = HeroPassController.instance;
        const state = this.ready ? pass.model.availableAt(pass.nowMs) : undefined;
        GlobalRedDot.instance.set(GameRedDotKey.HERO_PASS,
            !!state && (state.hasClaimableReward || pass.model.hasClaimableTaskAt(pass.nowMs)));
    }

    /** 日记三条领取轨共用独立左轨红点，换日时立即移除旧任务提醒。 */
    private refreshAdventureDiary(): void {
        const diary = AdventureDiaryController.instance;
        GlobalRedDot.instance.set(GameRedDotKey.ADVENTURE_DIARY, this.ready && diary.model.hasClaimableAt(diary.nowMs));
    }

    /** 入口直接取七日目标总红点，正钻巨惠不由客户端另行推算。 */
    private refreshSevenDayTarget(): void {
        const target = SevenDayTargetController.instance;
        GlobalRedDot.instance.set(GameRedDotKey.SEVEN_DAY_TARGET, this.ready && target.model.hasClaimableAt(target.nowSeconds));
    }

    /** 日首充独立显示，免费礼包与特权页签共同汇总到充值入口。 */
    private refreshPacks(): void {
        const model = CommercePacksModel.instance;
        GlobalRedDot.instance.set(GameRedDotKey.DAILY_PURCHASE,
            this.ready && model.entryVisible && model.daily?.hasClaimable === true);
        GlobalRedDot.instance.set(GameRedDotKey.DAILY_PACK,
            this.ready && model.period("DAILY")?.freeGift?.available === true);
    }

    /** 特权页签由自己的服务端状态驱动。 */
    private refreshPrivilegeShop(): void {
        GlobalRedDot.instance.set(GameRedDotKey.PRIVILEGE_SHOP, this.ready && PrivilegeShopModel.instance.hasClaimableReward);
    }

    /** 成长礼包只提示可领的至尊月卡日奖。 */
    private refreshGrowthGift(): void {
        GlobalRedDot.instance.set(GameRedDotKey.GROWTH_GIFT, this.ready && GrowthGiftModel.instance.canClaimDaily);
    }

    /** 主线独立回包更新奖励红点，也支持登录快照的同批通知。 */
    private refreshChapter(): void {
        if (this.ready && ProjectConfigStore.instance.getPackageVersion()) {
            GlobalRedDot.instance.setMany(MainChapterRedDotUtils.project(MainChapterModel.instance.state));
        }
    }

    /** 任一任务或活跃档位可领时，点亮主城及战斗页上的任务入口。 */
    private refreshQuest(): void {
        if (!this.ready) {
            return;
        }
        const snapshot = QuestModel.instance.snapshot;
        const claimable = snapshot && (snapshot.daily.some(row => !row.claimed && row.current >= row.target)
            || snapshot.achievements.some(row => !row.claimed && row.current >= row.target)
            || snapshot.milestones.some(row => !row.claimed && snapshot.activityPoints >= row.points));
        GlobalRedDot.instance.set(GameRedDotKey.QUEST, !!claimable);
    }

    /** 冥域提示归入远古战场，角色未入城时不挂红点。 */
    private refreshHades(): void {
        GlobalRedDot.instance.set(GameRedDotKey.HADES, this.ready && HadesController.instance.reminder);
    }

    /** 1017500 仅在已解锁且有本场可挑战次数时汇入远古战场。 */
    private refreshFloatingIslands(): void {
        GlobalRedDot.instance.set(GameRedDotKey.FLOATING, this.ready && FloatingIslandsController.instance.reminder);
    }

    /** 第五卡和塔内挑战共用资格判断，父入口自动汇总子路径。 */
    private refreshTimeTower(): void {
        GlobalRedDot.instance.set(GameRedDotKey.TIME_TOWER, this.ready && TimeTowerController.instance.reminder);
    }

    /** 契约底栏由 VIP 任务与幻化的实际待办共同驱动。 */
    private refreshGoddessFashion(): void {
        GlobalRedDot.instance.set(GameRedDotKey.GODDESS_FASHION, this.ready && GoddessFashionController.instance.reminder);
    }

    /** 入口与底栏共用一条子路径，不把已激活元素或可重置当作待办。 */
    private refreshAstrolabe(): void {
        const controller = HeroAstrolabeController.instance;
        const state = controller.model.state;
        GlobalRedDot.instance.set(GameRedDotKey.HERO_ASTROLABE, this.ready && controller.enabled
            && !!state && (state.canDrawElement || state.canActivate || state.canLight));
    }

    /** 殿堂入口按服务器汇总提示，失去准入或离开主城立即熄灭。 */
    private refreshHeroPalace(): void {
        const state = HeroPalaceController.instance.model.state;
        const level = this.account.snapshot.role?.level ?? 0;
        GlobalRedDot.instance.set(GameRedDotKey.HERO_PALACE,
            this.ready && !!state && level >= state.requiredLevel && (state.canClaim || state.canWorship));
    }

    /** 本服或已开放的跨服榜有可点赞榜首时点亮主城按钮。 */
    private refreshRanking(): void {
        if (this.ready) {
            GlobalRedDot.instance.set(GameRedDotKey.RANKING, RankingModel.instance.hasPendingLike);
        }
    }

    /** 将服务端收件箱、好友状态及所有可访问频道的未读投影为红点。 */
    private refreshSocial(): void {
        if (!this.ready) {
            return;
        }
        const friends = FriendModel.instance.state;
        GlobalRedDot.instance.setMany({
            [GameRedDotKey.MAIL]: MailModel.instance.state?.entries.some(entry => !entry.read) ?? false,
            [GameRedDotKey.CHAT]: ChatModel.instance.unread() > 0,
            [GameRedDotKey.FRIEND]: !!friends && (friends.applications.length > 0
                || friends.gifts.some(gift => gift.giftState === 1)),
        });
    }

    /** 仅汇总已开放祈福池，冷却到点后无需再次进页面便点亮建筑提示。 */
    private refreshBlessing(): void {
        const role = this.account.snapshot.role;
        if (!this.ready || !role || !ProjectConfigStore.instance.getPackageVersion()) {
            return;
        }
        const gate = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, "main_blessingpool");
        const ready = !!gate && EntryGateUtils.isEntryOpen(gate, role.level, 0)
            && BlessingPoolModel.instance.hasAttention(GlobalClock.instance.nowSeconds());
        GlobalRedDot.instance.set(GameRedDotKey.BLESSING_POOL, ready);
    }

    /** 免费召唤冷却读取公共服务器时钟，积分提醒读取已同步库存。 */
    private refreshSummon(): void {
        const role = this.account.snapshot.role;
        if (!this.ready || !role || !ProjectConfigStore.instance.getPackageVersion()) {
            return;
        }
        const roster = HeroRosterModel.instance;
        const bag = BagModel.instance;
        const details = roster.snapshot.summonDetails;
        const summonGate = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, "main_summon");
        const summonOpen = !!summonGate && EntryGateUtils.isEntryOpen(summonGate, role.level, 0);
        const manager = GlobalRedDot.instance;
        manager.setMany({
            [GameRedDotKey.SUMMON_NORMAL]: summonOpen && roster.summonCooldown("NORMAL") === 0,
            [GameRedDotKey.SUMMON_ADVANCED]: summonOpen && roster.summonCooldown("ADVANCED") === 0,
            [GameRedDotKey.SUMMON_POINTS]: summonOpen && bag.snapshot.synced && !!details?.pointsExchangeAvailable
                && bag.quantity(FirstSummonUtils.POINT_ITEM_ID) >= (details.pointsCost ?? FirstSummonUtils.cost("POINTS", 1).item_num),
        });
    }

    /** 仅对已开放类型补读缺失或已跨日的资格，独立限频且不抢占在途读取。 */
    private refreshDungeonIfNeeded(): void {
        const now = GlobalClock.instance.nowSeconds();
        const role = this.account.snapshot.role;
        if (!this.dungeonInputs || now === null || !role) {
            return;
        }
        for (const kind of DAILY_DUNGEON_KINDS) {
            if (!this.dungeonAvailable(kind, role.level)) {
                continue;
            }
            const dungeon = DailyDungeonModel.instance.stateFor(kind);
            if (dungeon && now <= dungeon.resetAtSeconds) {
                this.nextDungeonRefresh.delete(kind);
                continue;
            }
            GlobalRedDot.instance.set(DAILY_DUNGEON_ENTRIES[kind].reminder, false);
            if (now >= (this.nextDungeonRefresh.get(kind) ?? 0) && DailyDungeonController.instance.refreshReminder(kind, false)) {
                this.nextDungeonRefresh.set(kind, now + 60);
            }
        }
    }

    /** 只查询当前角色已满足原等级门槛的副本类型。 */
    private dungeonAvailable(kind: DailyDungeonKind, level: number): boolean {
        const gate = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, DAILY_DUNGEON_ENTRIES[kind].gate);
        return !!gate && EntryGateUtils.isEntryOpen(gate, level, 0);
    }
}
