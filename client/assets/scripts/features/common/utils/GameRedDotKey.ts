/** 当前已接入的游戏红点路径。父级由通用管理器按点分路径汇总。 */
export class GameRedDotKey {
    /** 主城底栏入口。 */
    public static readonly CITY = "city";
    /** 英雄殿堂有可领名次奖励或今日可膜拜的榜。 */
    public static readonly HERO_PALACE = "city.heroPalace";
    /** 英雄底栏入口，汇总主线阵容与星盘。 */
    public static readonly HERO = "hero";
    /** 已开放且可抽取、开盘或点亮。 */
    public static readonly HERO_DRAGON = "hero.dragon";
    public static readonly HERO_ASTROLABE = "hero.astrolabe";
    /** 英雄详情分支，按英雄实例和槽位显示。 */
    public static readonly HERO_DETAIL = "heroDetail";
    /** 宝石和神装仅汇总到各自详情页签，独立于名册提示。 */
    public static readonly HERO_GROWTH = "heroGrowth";
    /** 背包底栏入口。 */
    public static readonly BAG = "bag";
    /** 碎片分类及其可合成格子。 */
    public static readonly BAG_PIECES = "bag.pieces";
    /** 战斗入口及可领取奖励。 */
    public static readonly BATTLE = "battle";
    /** 通关奖励按钮。 */
    public static readonly CHAPTER_CLEAR = "battle.clearReward";
    /** 里程碑领奖按钮。 */
    public static readonly CHAPTER_MILESTONE = "battle.milestone";
    /** 两处任务入口汇总可领取的每日、活跃或成就奖励。 */
    public static readonly QUEST = "quest";
    /** 主城快捷入口至少有一个仍可点赞的榜首。 */
    public static readonly RANKING = "ranking";
    /** 超值首充入口至少有一组已解锁奖励可领。 */
    public static readonly FIRST_RECHARGE = "firstRecharge";
    /** 主城福利入口汇总月卡、基金、签到和积天奖励。 */
    public static readonly MONTH_CARD = "monthCard";
    public static readonly RETENTION_SIGN_IN = "monthCard.signIn";
    public static readonly RECHARGE_DAYS_LOW = "monthCard.rechargeDaysLow";
    public static readonly RECHARGE_DAYS_HIGH = "monthCard.rechargeDaysHigh";
    public static readonly SEVEN_DAY_LOGIN = "sevenDayLogin";
    public static readonly SEVEN_DAY_TARGET = "sevenDayTarget";
    public static readonly MONTH_CARD_HONOR = "monthCard.honor";
    public static readonly MONTH_CARD_SUPREME = "monthCard.supreme";
    public static readonly GROWTH_FUND = "monthCard.growthFund";
    public static readonly MONTH_FUND = "monthFund";
    public static readonly HERO_PASS = "heroPass";
    public static readonly ADVENTURE_DIARY = "adventureDiary";
    public static readonly MONTH_FUND_STANDARD = "monthFund.standard";
    public static readonly MONTH_FUND_PREMIUM = "monthFund.premium";
    /** 充值入口汇总特权、成长礼包日奖与每日礼包。 */
    public static readonly RECHARGE = "recharge";
    public static readonly PRIVILEGE_SHOP = "recharge.privilege";
    public static readonly GROWTH_GIFT = "recharge.growthGift";
    public static readonly DAILY_PACK = "recharge.dailyPack";
    public static readonly DAILY_PURCHASE = "dailyPurchase";
    /** 收到未读邮件或尚未领取的附件。 */
    public static readonly MAIL = "mail";
    /** 收到好友申请或可领取的友情礼物。 */
    public static readonly FRIEND = "friend";
    /** 世界频道有尚未阅读的可见消息时点亮。 */
    public static readonly CHAT = "chat.world";
    /** 召唤法阵入口。 */
    public static readonly SUMMON = "city.summon";
    /** 任一已开放的祈福池可免费刷新或领取幸运档。 */
    public static readonly BLESSING_POOL = "city.blessingPool";
    /** 创造法阵至少有一项配方的本体、素材和费用准备齐全。 */
    public static readonly HERO_CREATION = "city.heroCreation";
    /** 普通单抽免费。 */
    public static readonly SUMMON_NORMAL = "city.summon.normal";
    /** 高级单抽免费。 */
    public static readonly SUMMON_ADVANCED = "city.summon.advanced";
    /** 召唤积分可以兑换。 */
    public static readonly SUMMON_POINTS = "city.summon.points";
    /** 日常副本底栏入口。 */
    public static readonly DUNGEON = "dungeon";
    public static readonly SHELTER = "dungeon.shelter";
    public static readonly RUINS = "ancient.ruins";
    /** 1024200 一并汇总到远古战场。 */
    public static readonly HADES = "ancient.hades";
    public static readonly FLOATING = "ancient.floating";
    public static readonly TIME_TOWER = "ancient.timetower";
    public static readonly ANCIENT = "ancient";
    /** 日常副本大厅汇总所有已接通的副本类型。 */
    public static readonly DAILY_DUNGEON = "dungeon.daily";
    /** 金币副本仍有可用的免费挑战或扫荡。 */
    public static readonly GOLD_DUNGEON = "dungeon.daily.gold";
    /** 经验副本仍有可用的免费挑战或扫荡。 */
    public static readonly EXPERIENCE_DUNGEON = "dungeon.daily.experience";
    /** 英雄副本仍有可用的免费挑战或扫荡。 */
    public static readonly HERO_DUNGEON = "dungeon.daily.hero";
    /** 羁绊副本仍有可用的免费挑战或扫荡。 */
    public static readonly FETTER_DUNGEON = "dungeon.daily.fetter";
    /** 精灵副本仍有可用的免费挑战或扫荡。 */
    public static readonly SPIRIT_DUNGEON = "dungeon.daily.spirit";
    /** 公会底栏入口，汇总当前角色可处理的公会提醒。 */
    public static readonly GUILD = "guild";
    /** 会长有尚未处理的入会申请。 */
    public static readonly GUILD_APPLICATIONS = "guild.applications";
    /** 今日尚可捐献或全会贡献已解锁本人可领宝箱。 */
    public static readonly GUILD_DONATION = "guild.donation";
    /** VIP 底栏入口，汇总本档任务提醒。 */
    public static readonly VIP = "vip";
    /** 当前档位至少一项任务已达且未领。 */
    public static readonly VIP_TASKS = "vip.tasks";
    /** 女神殿堂的可领奖任务与可激活幻化汇总到底栏契约入口。 */
    public static readonly GODDESS_FASHION = "vip.goddessFashion";

    /** 键表通过静态字段读取。 */
    private constructor() {}

    /** 返回指定英雄实例的升级和强化进阶共用红点。 */
    public static heroUpgrade(heroId: string): string {
        return `${GameRedDotKey.heroDetail(heroId)}.upgrade`;
    }

    /** 返回升星页签、名册格和底栏共用的升星红点来源。 */
    public static heroStar(heroId: string): string {
        return `${GameRedDotKey.heroDetail(heroId)}.star`;
    }

    /** 返回指定英雄装备分支，或 1 至 4 号普通槽位的红点。 */
    public static heroEquipment(heroId: string, slot?: number): string {
        const parent = `${GameRedDotKey.heroDetail(heroId)}.equipment`;
        return slot === undefined ? parent : `${parent}.${slot}`;
    }

    /** 返回宝石页签或指定宝石槽位的红点路径。 */
    public static heroJewel(heroId: string, slot?: number): string {
        const parent = `${GameRedDotKey.HERO_GROWTH}.${GameRedDotKey.heroKey(heroId)}.jewel`;
        return slot === undefined ? parent : `${parent}.${slot}`;
    }

    /** 返回神装页签或指定神装槽位的红点路径。 */
    public static heroGodEquipment(heroId: string, slot?: number): string {
        const parent = `${GameRedDotKey.HERO_GROWTH}.${GameRedDotKey.heroKey(heroId)}.godEquipment`;
        return slot === undefined ? parent : `${parent}.${slot}`;
    }

    /** 天赋提醒独立于主阵培养和装备。 */
    public static heroTalent(heroId: string, slot?: number): string {
        const parent = `${GameRedDotKey.HERO_GROWTH}.${GameRedDotKey.heroKey(heroId)}.talent`;
        return slot === undefined ? parent : `${parent}.${slot}`;
    }

    /** 返回可合成碎片配置的红点路径。 */
    public static bagPiece(itemId: number): string {
        return `${GameRedDotKey.BAG_PIECES}.${itemId}`;
    }

    /** 返回当前英雄的详情汇总路径，转义实例 ID 中的字面点。 */
    public static heroDetail(heroId: string): string {
        return `${GameRedDotKey.HERO_DETAIL}.${GameRedDotKey.heroKey(heroId)}`;
    }

    /** 实例 ID 中的字面点不参与红点路径分层。 */
    private static heroKey(heroId: string): string {
        return encodeURIComponent(heroId).replace(/\./g, "%2E");
    }
}
