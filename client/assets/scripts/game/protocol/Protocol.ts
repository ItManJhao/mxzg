/**
 * 客户端统一协议目录：集中管理现有消息标识、模块归属和读写含义，供发送、路由和日志共同使用。
 * 当前线上使用 Frame.name 字符串作协议标识；不是另造一套数字号，不复制游爱 Sproto 协议。
 */
import { SessionProtocol } from "../../kernel/network/SessionProtocol";

export class Protocol {
    /** 协议目录只提供常量和查询，不创建实例。 */
    private constructor() { }

    /** 查询已实现协议；未知名称返回undefined，由调用边界决定拒绝或记录。 */
    public static findProtocol(name: string): ProtocolDefinition | undefined {
        return ProtocolDefinitions.find(value => value.name === name);
    }

    /** 定位已登记的日常副本协议，用于将同一载荷绑定到正确的副本类型。 */
    public static dailyDungeonRoute(name: string): { kind: DailyDungeonKind; operation: "list" | "challenge" } | undefined {
        for (const [kind, route] of Object.entries(DAILY_DUNGEON_PROTOCOLS)) {
            if (route.list === name) {
                return { kind: kind as DailyDungeonKind, operation: "list" };
            }
            if (route.challenge === name) {
                return { kind: kind as DailyDungeonKind, operation: "challenge" };
            }
        }
        return undefined;
    }

    /** 当前角色主线挑战，使用持久幂等键。 */
    public static readonly CHAPTER_CHALLENGE = "chapter.challenge";
    /** 领取指定战报奖励，重复领取返回历史回执。 */
    public static readonly CHAPTER_CLAIM = "chapter.claim";
    /** 旧3006挂机普攻演出，不结算资产。 */
    public static readonly CHAPTER_IDLE_ENCOUNTER = "chapter.idle.encounter";
    /** 挂机消费事务；默认只读，原业务请求键用于持久幂等恢复。 */
    public static readonly CHAPTER_IDLE_CLAIM = "chapter.idle.claim";
    /** 只查询指定挂机请求的已提交回执，不查询库存或重算奖励。 */
    public static readonly CHAPTER_IDLE_CLAIM_STATUS = "chapter.idle.claim.status";
    /** 读取快速战斗当天的使用次数、钻石价格和冒险点提示。 */
    public static readonly CHAPTER_QUICK_BATTLE_INFO = "chapter.quick-battle.info";
    /** 按服务端报价结算一次快速战斗；相同请求编号恢复原回执。 */
    public static readonly CHAPTER_QUICK_BATTLE_CLAIM = "chapter.quick-battle.claim";
    /** 恢复当前角色的持久战报，不重新计算。 */
    public static readonly CHAPTER_REPLAY = "chapter.replay";
    /** 原配置ID是每角色稳定业务键，重复领取读取冻结回执。 */
    public static readonly CHAPTER_MILESTONE_CLAIM = "chapter.milestone.claim";
    /** 只查指定里程碑成功回执，不重新发放或查询库存。 */
    public static readonly CHAPTER_MILESTONE_STATUS = "chapter.milestone.claim.status";
    /** 领取绝对关卡号对应的独立通关奖励。 */
    public static readonly CHAPTER_FIRST_REWARD_CLAIM = "chapter.firstreward.claim";
    /** 根据绝对关卡号恢复同一笔独立通关奖励。 */
    public static readonly CHAPTER_FIRST_REWARD_STATUS = "chapter.firstreward.claim.status";
    /** 按持久请求键消耗精英碎片并生成英雄。 */
    public static readonly HERO_FRAGMENT_COMBINE = "bag.fragment.combine";
    /** 查询同一精英碎片合成请求的原结果。 */
    public static readonly HERO_FRAGMENT_COMBINE_STATUS = "bag.fragment.combine.status";
    /** 当前已保存阵容的开发只读试战，不发奖、不记录通关。 */
    public static readonly BATTLE_PREVIEW = "battle.preview";
    /** 主线阵型和站位保存；资产仍从统一状态同步。 */
    public static readonly FORMATION_SAVE = "formation.save";
    /** 只读预览当前草稿队员战力，不写阵容或资产。 */
    public static readonly FORMATION_POWER = "formation.power";
    /** 基础、友情、高级和积分召唤，回包提供真实获得的英雄实例。 */
    public static readonly HERO_SUMMON = "hero.summon";
    /** 查询祈愿有效期、积点和商品信息。 */
    public static readonly HERO_PRAYER_STATUS = "hero.prayer.status";
    /** 消耗高级召唤积点，从指定属性池抽取碎片。 */
    public static readonly HERO_PRAYER_DRAW = "hero.prayer.draw";
    /** 普通单抽由服务端优先使用免费次数，其余消耗一张普通召唤券。 */
    public static readonly HERO_NORMAL_SUMMON = "hero.summon.normal";
    /** 历史免费首抽请求，按原操作编号返回该次结果。 */
    public static readonly HERO_FIRST_SUMMON = "hero.summon.first";
    /** 查询指定普通首抽请求的原成功回执。 */
    public static readonly HERO_FIRST_SUMMON_STATUS = "hero.summon.first.status";
    /** 查询当前主阵英雄七项评分及本服同模板历史峰值。 */
    public static readonly HERO_ADVICE_STATUS = "heroAdvice.status";
    /** 查询原服殿堂榜、领奖和当日膜拜状态。 */
    public static readonly HERO_PALACE_STATUS = "heroPalace.status";
    /** 膜拜指定原服的非空榜，同一榜每日跨区共享一次。 */
    public static readonly HERO_PALACE_WORSHIP = "heroPalace.worship";
    /** 领取本人原服殿堂名次对应的永久奖励。 */
    public static readonly HERO_PALACE_CLAIM = "heroPalace.claim";
    /** 查询星盘进度、主阵星级纪录与可操作状态。 */
    public static readonly ASTROLABE_STATUS = "astrolabe.status";
    /** 消耗星盘石，由服务端抽取未激活元素。 */
    public static readonly ASTROLABE_DRAW_ELEMENT = "astrolabe.drawElement";
    /** 集齐五元素后免费开启星盘。 */
    public static readonly ASTROLABE_ACTIVATE = "astrolabe.activate";
    /** 依次点亮节点，技能点提交所选技能。 */
    public static readonly ASTROLABE_LIGHT = "astrolabe.light";
    /** 重置已点节点并按回执返还材料。 */
    public static readonly ASTROLABE_RESET = "astrolabe.reset";
    /** 领悟天赋。 */
    public static readonly HERO_TALENT_LEARN = "hero.talent.learn";
    /** 升级天赋。 */
    public static readonly HERO_TALENT_UPGRADE = "hero.talent.upgrade";
    /** 遗忘天赋并返还精灵魔力。 */
    public static readonly HERO_TALENT_FORGET = "hero.talent.forget";
    /** 查询技能店货架与刷新次数。 */
    public static readonly TALENT_SHOP_STATUS = "talentShop.status";
    /** 刷新技能店货架。 */
    public static readonly TALENT_SHOP_REFRESH = "talentShop.refresh";
    /** 购买魔石。 */
    public static readonly TALENT_SHOP_BUY = "talentShop.buy";
    /** 录像馆与分享，查看本服已开放分类与最新公共录像。 */
    public static readonly VIDEO_HALL = "video.hall";
    /** 录像馆与分享，查询个人对战记录或收藏。 */
    public static readonly VIDEO_PERSONAL = "video.personal";
    /** 录像馆与分享，按列表条目或分享卡读取单场战报。 */
    public static readonly VIDEO_REPLAY = "video.replay";
    /** 录像馆与分享，查看分享时的英雄镜像。 */
    public static readonly HERO_SHARE_DETAIL = "hero.share.detail";
    /** 录像馆与分享，收藏可见录像。 */
    public static readonly VIDEO_KEEP = "video.keep";
    /** 录像馆与分享，移除本人的录像收藏。 */
    public static readonly VIDEO_UNKEEP = "video.unkeep";
    /** 录像馆与分享，分享录像到本服世界或公会频道。 */
    public static readonly VIDEO_SHARE = "video.share";
    /** 录像馆与分享，分享本人的英雄到本服世界或公会频道。 */
    public static readonly HERO_SHARE = "hero.share";
    /** 英雄评价，查询本服模板评论与个人互动状态。 */
    public static readonly HERO_COMMENT_LIST = "hero.comment.list";
    /** 英雄评价，给本服英雄模板点赞。 */
    public static readonly HERO_COMMENT_LIKE_HERO = "hero.comment.likeHero";
    /** 英雄评价，发表评价并刷新本服列表。 */
    public static readonly HERO_COMMENT_POST = "hero.comment.post";
    /** 英雄评价，对单条评价点赞或点踩。 */
    public static readonly HERO_COMMENT_VOTE = "hero.comment.vote";
    /** 英雄皮肤，查询有效皮肤及永久店状态。 */
    public static readonly HERO_FASHION_STATE = "heroFashion.state";
    /** 英雄皮肤，消耗激活券获得皮肤权益。 */
    public static readonly HERO_FASHION_ACTIVATE = "heroFashion.activate";
    /** 英雄皮肤，穿戴或卸下实例皮肤。 */
    public static readonly HERO_FASHION_EQUIP = "heroFashion.equip";
    /** 英雄皮肤，强化永久皮肤。 */
    public static readonly HERO_FASHION_UPGRADE = "heroFashion.upgrade";
    /** 英雄皮肤，分解未用皮肤券。 */
    public static readonly HERO_FASHION_DECOMPOSE = "heroFashion.decompose";
    /** 共鸣魔方，读取供奉榜和已开槽位。 */
    public static readonly MAGIC_CUBE_STATE = "magicCube.state";
    /** 共鸣魔方，将英雄放入指定槽。 */
    public static readonly MAGIC_CUBE_PLACE = "magicCube.place";
    /** 共鸣魔方，取下英雄并开始槽位冷却。 */
    public static readonly MAGIC_CUBE_REMOVE = "magicCube.remove";
    /** 共鸣魔方，按期望已开数量解锁下一槽。 */
    public static readonly MAGIC_CUBE_UNLOCK = "magicCube.unlock";
    /** 共鸣魔方，支付钻石清空仍在进行的冷却。 */
    public static readonly MAGIC_CUBE_CLEAR_COOLDOWN = "magicCube.clearCooldown";
    /** 羁绊幻化，查询激活、穿戴与任务进度。 */
    public static readonly GODDESS_FASHION_STATE = "goddessFashion.state";
    /** 羁绊幻化，熔炼羁绊之心获得灵力。 */
    public static readonly GODDESS_FASHION_SMELT = "goddessFashion.smelt";
    /** 羁绊幻化，激活幻化权益。 */
    public static readonly GODDESS_FASHION_ACTIVATE = "goddessFashion.activate";
    /** 羁绊幻化，领取首款幻化任务奖励。 */
    public static readonly GODDESS_FASHION_CLAIM_TASK = "goddessFashion.claimTask";
    /** 羁绊幻化，穿戴或卸下幻化外观。 */
    public static readonly GODDESS_FASHION_EQUIP = "goddessFashion.equip";
    /** 时光神殿，查询高星英雄及可用材料。 */
    public static readonly TIME_TEMPLE_OVERVIEW = "timeTemple.overview";
    /** 时光神殿，预览降星消耗与返还。 */
    public static readonly TIME_TEMPLE_ROLLBACK_PREVIEW = "timeTemple.rollback.preview";
    /** 时光神殿，原位回退到九星。 */
    public static readonly TIME_TEMPLE_ROLLBACK = "timeTemple.rollback";
    /** 时光神殿，消耗同模板五星材料原位置换。 */
    public static readonly TIME_TEMPLE_SWITCH = "timeTemple.switch";
    /** 圣龙，查询圣龙、鉴定室与金币日商。 */
    public static readonly DRAGON_STATUS = "dragon.status";
    /** 圣龙，按日限购破损遗物。 */
    public static readonly DRAGON_SHOP_BUY = "dragon.shop.buy";
    /** 圣龙，升级或升阶圣龙。 */
    public static readonly DRAGON_LEVEL_UP = "dragon.level.up";
    /** 圣龙，消耗五星英雄提升鉴定室。 */
    public static readonly DRAGON_ROOM_UPGRADE = "dragon.room.upgrade";
    /** 圣龙，向指定鉴定位投入遗物。 */
    public static readonly DRAGON_IDENTIFY_START = "dragon.identify.start";
    /** 圣龙，批量加速并按报价补足消耗。 */
    public static readonly DRAGON_IDENTIFY_SPEED = "dragon.identify.speed";
    /** 圣龙，按槽序结算所有已完成遗物。 */
    public static readonly DRAGON_IDENTIFY_FINISH = "dragon.identify.finish";
    /** 圣龙，单槽穿戴替换或卸下。 */
    public static readonly DRAGON_RELIC_EQUIP = "dragon.relic.equip";
    /** 圣龙，重排四个已穿戴槽位。 */
    public static readonly DRAGON_RELIC_SWAP = "dragon.relic.swap";
    /** 圣龙，背包或原位升星。 */
    public static readonly DRAGON_RELIC_UPGRADE = "dragon.relic.upgrade";
    /** 圣龙，分解未穿戴圣物。 */
    public static readonly DRAGON_RELIC_DISMANTLE = "dragon.relic.dismantle";
    public static readonly HERO_AWAKEN_SELECT = "hero.awaken.select";
    /** 诸神遗迹，查询章节进度和今日次数。 */
    public static readonly RUINS_STATE = "ruins.state";
    /** 诸神遗迹，挑战当前关卡并返回各波战报。 */
    public static readonly RUINS_CHALLENGE = "ruins.challenge";
    /** 诸神遗迹，消耗钻石增加挑战次数。 */
    public static readonly RUINS_BUY_COUNT = "ruins.buyCount";
    /** 诸神遗迹，领取章节星箱。 */
    public static readonly RUINS_CLAIM_STAR_REWARD = "ruins.claimStarReward";
    /** 诸神遗迹，扫荡已满星关卡。 */
    public static readonly RUINS_SWEEP = "ruins.sweep";
    /** 诸神遗迹，查询本服总星榜和本人名次。 */
    public static readonly RUINS_RANK = "ruins.rank";
    /** 冥域魔都，查询两域进度与共享扫荡次数。 */
    public static readonly HADES_INFO = "hades.info";
    /** 冥域魔都，消耗门票挑战下一层。 */
    public static readonly HADES_CHALLENGE = "hades.challenge";
    /** 冥域魔都，扫荡指定域已通关的全部层。 */
    public static readonly HADES_SWEEP = "hades.sweep";
    /** 冥域魔都，查询指定域本服前百与本人名次。 */
    public static readonly HADES_RANK = "hades.rank";
    /** 浮空岛，查询当前阶段、个人次数和本服累计伤害。 */
    public static readonly FLOATING_INFO = "floating.info";
    /** 浮空岛，消耗一次挑战机会并取得战报与即时奖励。 */
    public static readonly FLOATING_CHALLENGE = "floating.challenge";
    /** 浮空岛，以当前活动日、已购次数和报价购买一次挑战机会。 */
    public static readonly FLOATING_BUY_COUNT = "floating.buyCount";
    /** 浮空岛，查询指定场次的本服前五十名和本人名次。 */
    public static readonly FLOATING_RANK = "floating.rank";

    /** 时空魔塔常驻进度、周榜与逐层挑战。 */
    public static readonly TIME_TOWER_INFO = "timeTower.info";
    public static readonly TIME_TOWER_CHALLENGE = "timeTower.challenge";
    public static readonly TIME_TOWER_RANK = "timeTower.rank";
    /** 月神庇护所，查询轮次、锁队、地图及本轮收益。 */
    public static readonly SHELTER_STATE = "shelter.state";
    /** 月神庇护所，查询本服前五十名和本人名次。 */
    public static readonly SHELTER_RANK = "shelter.rank";
    /** 月神庇护所，锁定本轮出战队伍。 */
    public static readonly SHELTER_LOCK_TEAM = "shelter.lockTeam";
    /** 月神庇护所，单挑守军并保存双方续战状态。 */
    public static readonly SHELTER_CHALLENGE = "shelter.challenge";
    /** 月神庇护所，翻开已解锁的事件格。 */
    public static readonly SHELTER_FLIP_GRID = "shelter.flipGrid";
    /** 月神庇护所，领取已翻开格子的奖励或开箱。 */
    public static readonly SHELTER_COLLECT_GRID = "shelter.collectGrid";
    /** 月神庇护所，清场后进入下一层。 */
    public static readonly SHELTER_NEXT_FLOOR = "shelter.nextFloor";
    /** 月神庇护所，使用回血药、驱散药或召商券。 */
    public static readonly SHELTER_USE_ITEM = "shelter.useItem";
    /** 月神庇护所，领取本轮击杀奖励。 */
    public static readonly SHELTER_CLAIM_KILL_REWARD = "shelter.claimKillReward";
    /** 月神庇护所，购买本轮货架商品。 */
    public static readonly SHELTER_SHOP_BUY = "shelter.shopBuy";
    /** 月神庇护所，提交后推送当前角色状态。 */
    public static readonly SHELTER_CHANGED = "shelter.changed";
    /** 消耗金币和英雄经验，将当前英雄提升指定的普通等级数。 */
    public static readonly HERO_LEVEL_UPGRADE = "hero.level.upgrade";
    /** 按原请求编号恢复已提交的普通升级回执。 */
    public static readonly HERO_LEVEL_UPGRADE_STATUS = "hero.level.upgrade.status";
    /** 进阶当前英雄一阶。 */
    public static readonly HERO_STAGE_ADVANCE = "hero.stage.advance";
    /** 查询原编号的进阶回执。 */
    public static readonly HERO_STAGE_ADVANCE_STATUS = "hero.stage.advance.status";
    /** 设定当前角色英雄的锁定状态，当前值由统一资产快照提供。 */
    public static readonly HERO_LOCK_SET = "hero.lock.set";
    /** 提交升星素材与配方，资产由统一快照同步。 */
    public static readonly HERO_STAR_UPGRADE = "hero.star.upgrade";
    /** 镶嵌、卸下或合成宝石，资产由统一快照同步。 */
    public static readonly HERO_JEWEL_CHANGE = "hero.jewel.change";
    /** 穿戴或卸下神装，资产由统一快照同步。 */
    public static readonly HERO_GOD_EQUIPMENT_CHANGE = "hero.god-equipment.change";
    /** 神装探宝，资产由统一快照同步。 */
    public static readonly HERO_GOD_EQUIPMENT_DRAW = "hero.god-equipment.draw";
    /** 圣器激活、穿卸、升星和转换。 */
    public static readonly HERO_ARTIFACT_CHANGE = "hero.artifact.change";
    /** 神装商店按商品和当前日周期购买。 */
    public static readonly HERO_GOD_EQUIPMENT_SHOP_BUY = "hero.god-equipment.shop.buy";
    public static readonly HERO_GOD_EQUIPMENT_WASH = "hero.god-equipment.wash";
    public static readonly HERO_GOD_EQUIPMENT_WASH_SAVE = "hero.god-equipment.wash.save";
    public static readonly HERO_GOD_EQUIPMENT_RECYCLE = "hero.god-equipment.recycle";
    /** 普通装备逐件或批量穿脱；最终装备槽及库存由统一快照提供。 */
    public static readonly HERO_EQUIPMENT_CHANGE = "hero.equipment.change";
    /** 获取当前角色的普通市场货架、已购数量和刷新状态。 */
    public static readonly MARKET_LIST = "market.list";
    /** 按在看的货架版本购买指定商品，价格及库存由服务端处理。 */
    public static readonly MARKET_BUY = "market.buy";
    /** 使用当前货架版本刷新商品，服务端判断免费或付费。 */
    public static readonly MARKET_REFRESH = "market.refresh";
    /** 福利大厅的秘境商城，按服务端报价兑换英雄碎片。 */
    public static readonly SECRET_SHOP_LIST = "secretShop.list";
    public static readonly SECRET_SHOP_BUY = "secretShop.buy";
    /** 成长礼包按累充解锁永久限购档位，至尊月卡额外奖励按区服自然日领取。 */
    public static readonly GROWTH_GIFT_STATUS = "growthGift.status";
    public static readonly GROWTH_GIFT_BUY = "growthGift.buy";
    public static readonly GROWTH_GIFT_DAILY_CLAIM = "growthGift.dailyClaim";
    /** 角色祭坛的遣散、重生和独立货架。 */
    public static readonly ALTAR_SACRIFICE = "altar.sacrifice";
    public static readonly ALTAR_REBORN = "altar.reborn";
    public static readonly ALTAR_SHOP_LIST = "altar.shop.list";
    public static readonly ALTAR_SHOP_BUY = "altar.shop.buy";
    public static readonly ALTAR_SHOP_REFRESH = "altar.shop.refresh";
    public static readonly BLESSING_STATE = "blessing.state";
    public static readonly BLESSING_REFRESH = "blessing.refresh";
    public static readonly BLESSING_DRAW = "blessing.draw";
    public static readonly BLESSING_LUCKY_CLAIM = "blessing.lucky.claim";
    public static readonly BLESSING_SHOP_LIST = "blessing.shop.list";
    public static readonly BLESSING_SHOP_BUY = "blessing.shop.buy";
    public static readonly BLESSING_SHOP_REFRESH = "blessing.shop.refresh";
    /** 获取指定黑市页签的商品、限购和自动刷新时间。 */
    public static readonly BLACK_MARKET_LIST = "black-market.list";
    /** 购买指定黑市货架上的商品，服务端原子结算与计数。 */
    public static readonly BLACK_MARKET_BUY = "black-market.buy";
    /** 按当前库存预演一个部位的一键装备合成。 */
    public static readonly SMITH_PREVIEW = "smith.preview";
    /** 提交普通装备的目标配置和合成数量。 */
    public static readonly SMITH_FORGE = "smith.forge";
    /** 按玩家确认的资产版本提交一个部位的连续合成。 */
    public static readonly SMITH_FORGE_ALL = "smith.forge.all";
    public static readonly SMITH_SPIRIT_COMBINE = "smith.spirit.combine";
    public static readonly SMITH_GOD_EQUIPMENT_UPGRADE = "smith.god-equipment.upgrade";
    /** 查询本区公会与当前成员状态。 */
    public static readonly GUILD_LIST = "guild.list";
    /** 创建、申请、审批或退出公会，按同一业务编号去重。 */
    public static readonly GUILD_CHANGE = "guild.change";

    public static readonly GUILD_HISTORY = "guild.history";
    /** 已提交的公会状态发生变化，通知打开的公会页更新。 */
    public static readonly GUILD_UPDATED = "guild.updated";
    /** 读取当前周可兑换物品和个人限购。 */
    public static readonly GUILD_SHOP_LIST = "guild.shop.list";
    /** 使用服务器提供的周报价兑换公会商店物品。 */
    public static readonly GUILD_SHOP_BUY = "guild.shop.buy";
    /** 读取当天个人捐献资格与全公会点数。 */
    public static readonly GUILD_DONATION_INFO = "guild.donation.info";
    /** 向当前公会完成一档捐献。 */
    public static readonly GUILD_DONATION_DONATE = "guild.donation.donate";
    /** 根据全会每日贡献领取一个宝箱。 */
    public static readonly GUILD_DONATION_CLAIM = "guild.donation.claim";
    /** 读取本服公会榜和所属公会的名次。 */
    public static readonly GUILD_RANKING = "guild.ranking";
    /** 读取本人四职业科技树和下一格的服务端报价。 */
    public static readonly GUILD_TECHNOLOGY_INFO = "guild.technology.info";
    /** 确认本人科技树版本，点亮指定职业的下一格。 */
    public static readonly GUILD_TECHNOLOGY_UPGRADE = "guild.technology.upgrade";
    /** 按同一确认版本消耗钻石、重置职业并实际返还材料。 */
    public static readonly GUILD_TECHNOLOGY_RESET = "guild.technology.reset";
    /** 读取同公会首领、本人次数及独立阵容。 */
    public static readonly GUILD_DUNGEON_INFO = "guild.dungeon.info";
    /** 保存独立出战阵容，沿用阵型校验和版本语义。 */
    public static readonly GUILD_DUNGEON_FORMATION_SAVE = "guild.dungeon.formation.save";
    /** 按当前公会、首领和阵容版本发起一次挑战。 */
    public static readonly GUILD_DUNGEON_CHALLENGE = "guild.dungeon.challenge";
    /** 查询当前公会下自己的最近一场挑战回执和战报。 */
    public static readonly GUILD_DUNGEON_LAST = "guild.dungeon.last";
    /** 读取本公会当前首领的累计伤害榜及本人名次。 */
    public static readonly GUILD_DUNGEON_RANKING = "guild.dungeon.ranking";
    /** 按确认的自然日及报价购买一次挑战。 */
    public static readonly GUILD_DUNGEON_BUY = "guild.dungeon.buy";
    /** 查看当前公会的赛程、配对结果和已经冻结的参赛资格。 */
    public static readonly GUILD_WAR_INFO = "guild.war.info";
    /** 备战时段保存本人的公会战独立阵容。 */
    public static readonly GUILD_WAR_FORMATION_SAVE = "guild.war.formation.save";
    /** 在授权时段调整本方已报名队伍道路与路序。 */
    public static readonly GUILD_WAR_ORDER_ADJUST = "guild.war.order.adjust";
    /** 读取指定路线的持久对战记录。 */
    public static readonly GUILD_WAR_HISTORY = "guild.war.history";
    /** 读取对抗时某一路的双方候战队伍及当前对局。 */
    public static readonly GUILD_WAR_ROAD_ACTIVE = "guild.war.road.active";
    /** 查询本方一个已出战成员保存的完整阵型。 */
    public static readonly GUILD_WAR_MEMBER_DETAIL = "guild.war.member.detail";
    /** 取得已保存的路线对战原战报。 */
    public static readonly GUILD_WAR_REPLAY = "guild.war.replay";
    /** 读取当前公会的共享战果宝箱。 */
    public static readonly GUILD_WAR_REWARDS = "guild.war.rewards";
    /** 一名出战成员选择一个尚未领取的共享宝箱。 */
    public static readonly GUILD_WAR_REWARD_CLAIM = "guild.war.reward.claim";
    /** 读取当前角色持有女神及共享培养。 */
    public static readonly GODDESS_INFO = "goddess.info";
    /** 提交一次女神培养，按版本和请求编号校验。 */
    public static readonly GODDESS_TRAIN = "goddess.train";
    /** 查询角色的酒馆派遣任务、冒险点和刷新资格。 */
    public static readonly TAVERN_DISPATCH_LIST = "tavern.dispatch.list";
    /** 按已查看的资产版本刷新当前可派遣任务。 */
    public static readonly TAVERN_DISPATCH_REFRESH = "tavern.dispatch.refresh";
    /** 用选中的英雄开始一项酒馆派遣。 */
    public static readonly TAVERN_DISPATCH_START = "tavern.dispatch.start";
    /** 领取已到期派遣的真实奖励。 */
    public static readonly TAVERN_DISPATCH_CLAIM = "tavern.dispatch.claim";
    /** 主城读取所在区服的活动开放时间，已登录角色无需入会。 */
    public static readonly GUILD_WORLD_BOSS_SCHEDULE = "guild.worldboss.schedule";
    /** 查看世界首领阶段、参赛资格与本人状态。 */
    public static readonly GUILD_WORLD_BOSS_INFO = "guild.worldboss.info";
    /** 保存挑战与掠夺共用的世界首领阵容。 */
    public static readonly GUILD_WORLD_BOSS_FORMATION_SAVE = "guild.worldboss.formation.save";
    /** 按当前活动日向世界首领发起挑战。 */
    public static readonly GUILD_WORLD_BOSS_CHALLENGE = "guild.worldboss.challenge";
    /** 按当前活动日与已冻结的对手阵容结算掠夺。 */
    public static readonly GUILD_WORLD_BOSS_PLUNDER = "guild.worldboss.plunder";
    /** 恢复本人当前活动日的最近回执。 */
    public static readonly GUILD_WORLD_BOSS_LAST = "guild.worldboss.last";
    /** 读取当前区组的个人榜或公会榜。 */
    public static readonly GUILD_WORLD_BOSS_RANKING = "guild.worldboss.ranking";
    /** 读取当前可以掠夺的活动对手。 */
    public static readonly GUILD_WORLD_BOSS_OPPONENTS = "guild.worldboss.opponents";
    /** 读取本人当前活动日的掠夺和被掠夺记录。 */
    public static readonly GUILD_WORLD_BOSS_HISTORY = "guild.worldboss.history";
    /** 读取本人参与过的世界首领战报。 */
    public static readonly GUILD_WORLD_BOSS_REPLAY = "guild.worldboss.replay";
    /** 读取当前角色的每日任务、活跃奖励和成就。 */
    public static readonly QUEST_LIST = "quest.list";
    /** 领取指定分类和编号的任务或活跃奖励。 */
    public static readonly QUEST_CLAIM = "quest.claim";
    /** 已提交的任务进度变化，携带本次达成的成就。 */
    public static readonly QUEST_CHANGED = "quest.changed";
    /** 获取本服与已开放跨服榜首及当日点赞状态。 */
    public static readonly RANKING_OVERVIEW = "ranking.overview";
    /** 获取指定榜的前列名次及本人名次。 */
    public static readonly RANKING_LIST = "ranking.list";
    /** 向指定榜首点赞，按已展示的日界及榜首校验。 */
    public static readonly RANKING_LIKE = "ranking.like";
    /** 读取角色邮件箱及各封邮件的状态。 */
    public static readonly MAIL_LIST = "mail.list";
    /** 打开、领取或删除邮件。 */
    public static readonly MAIL_CHANGE = "mail.change";
    /** 事务提交后通知在线角色读取邮件。 */
    public static readonly MAIL_CHANGED = "mail.changed";
    /** 读取好友、礼物、申请与黑名单。 */
    public static readonly FRIEND_STATE = "friend.state";
    /** 按角色名称或编号搜索，也提供空查询推荐。 */
    public static readonly FRIEND_SEARCH = "friend.search";
    /** 提交好友关系及友情礼物操作。 */
    public static readonly FRIEND_CHANGE = "friend.change";
    /** 好友关系或礼物提交后的刷新通知。 */
    public static readonly FRIEND_CHANGED = "friend.changed";
    /** 读取当前角色的可用频道、未读和最近私聊。 */
    public static readonly CHAT_OVERVIEW = "chat.overview";
    /** 读取指定频道或私聊最近消息及历史分页。 */
    public static readonly CHAT_HISTORY = "chat.history";
    /** 发布有权限的频道或私聊消息；原业务编号用于结果未知时重试。 */
    public static readonly CHAT_SEND = "chat.send";
    /** 保存本角色在一个频道或会话的已读位置。 */
    public static readonly CHAT_READ = "chat.read";
    /** 角色可访问的消息或已读提交后的空载荷刷新信号。 */
    public static readonly CHAT_CHANGED = "chat.changed";
    /** 领取当前 VIP 档位已达成的契约任务奖励。 */
    public static readonly VIP_CLAIM = "vip.claim";
    /** 读取金币副本的关卡资格、原产物及当天挑战次数。 */
    public static readonly DAILY_DUNGEON_LIST = "dungeon.gold.list";
    /** 提交金币副本的挑战或扫荡并取得权威结算。 */
    public static readonly DAILY_DUNGEON_CHALLENGE = "dungeon.gold.challenge";
    /** 读取经验副本的关卡资格、产物及独立每日次数。 */
    public static readonly EXPERIENCE_DUNGEON_LIST = "dungeon.experience.list";
    /** 提交经验副本的挑战或扫荡并取得权威结算。 */
    public static readonly EXPERIENCE_DUNGEON_CHALLENGE = "dungeon.experience.challenge";
    /** 读取英雄副本的关卡资格、碎片产物及独立每日次数。 */
    public static readonly HERO_DUNGEON_LIST = "dungeon.hero.list";
    /** 提交英雄副本的挑战或扫荡并取得权威结算。 */
    public static readonly HERO_DUNGEON_CHALLENGE = "dungeon.hero.challenge";
    /** 读取羁绊副本的关卡资格、产物及独立每日次数。 */
    public static readonly FETTER_DUNGEON_LIST = "dungeon.fetter.list";
    /** 提交羁绊副本的挑战或扫荡并取得权威结算。 */
    public static readonly FETTER_DUNGEON_CHALLENGE = "dungeon.fetter.challenge";
    /** 读取精灵副本的关卡资格、产物及独立每日次数。 */
    public static readonly SPIRIT_DUNGEON_LIST = "dungeon.spirit.list";
    /** 提交精灵副本的挑战或扫荡并取得权威结算。 */
    public static readonly SPIRIT_DUNGEON_CHALLENGE = "dungeon.spirit.challenge";
    /** 先知之树共用角色状态与已冻结的结算结果。 */
    public static readonly PROPHET_STATE = "prophet.state";
    public static readonly PROPHET_DRAW = "prophet.draw";
    public static readonly PROPHET_SWAP_BEGIN = "prophet.swapBegin";
    public static readonly PROPHET_SWAP_RESOLVE = "prophet.swapResolve";
    /** 查询幻境之塔的布阵、已通关层数、体力和扫荡报价。 */
    public static readonly TOWER_STATE = "tower.state";
    public static readonly TOWER_REPORTS = "tower.reports";
    public static readonly TOWER_REPORT = "tower.report";
    /** 保存幻境之塔的专用出阵。 */
    public static readonly TOWER_FORMATION_SAVE = "tower.formation.save";
    /** 挑战幻境之塔的下一层并返回原战报及实际结算。 */
    public static readonly TOWER_CHALLENGE = "tower.challenge";
    /** 扫荡已通关的最高层，服务端校验次数及价格。 */
    public static readonly TOWER_SWEEP = "tower.sweep";
    /** 领取幻境之塔里程碑奖励。 */
    public static readonly TOWER_MILESTONE_CLAIM = "tower.milestone.claim";
    /** 读取当前梦境挑战、专用阵容、里程碑及可恢复战报。 */
    public static readonly DREAMLAND_STATE = "dreamland.state";
    /** 在服务端确认的状态版本上执行一次梦境操作。 */
    public static readonly DREAMLAND_ACT = "dreamland.act";
    /** 读取本日派遣、已选支援和好友提供的英雄。 */
    public static readonly DREAMLAND_ASSISTANCE = "dreamland.assistance";
    /** 读取同服通关排行、本人名次与零点奖励档。 */
    public static readonly DREAMLAND_RANKING = "dreamland.ranking";
    /** 预估独立草稿与已选好友助战的服务端战力。 */
    public static readonly DREAMLAND_FORMATION_POWER = "dreamland.formation.power";
    /** 读取上海自然日的试炼难度、进度和恢复战报。 */
    public static readonly TRIAL_STATE = "trial.state";
    /** 执行试炼选难度、布阵、挑战、领奖与好友支援。 */
    public static readonly TRIAL_ACT = "trial.act";
    /** 查询当日派遣、已借用和可用好友支援。 */
    public static readonly TRIAL_ASSISTANCE = "trial.assistance";
    /** 读取勇者试炼周货架。 */
    public static readonly TRIAL_SHOP = "trial.shop";
    /** 使用试炼之血按本周报价兑换。 */
    public static readonly TRIAL_SHOP_BUY = "trial.shop.buy";
    /** 读取彩虹圣殿的本服神位、排名与独立阵容。 */
    public static readonly RAINBOW_STATE = "rainbow.state";
    /** 按独立阵容版本保存站位。 */
    public static readonly RAINBOW_LINEUP_SAVE = "rainbow.lineup.save";
    /** 挑战指定神位与进化次数，重试按原请求号取回。 */
    public static readonly RAINBOW_CHALLENGE = "rainbow.challenge";
    /** 读取本服指定神位最近的胜利记录。 */
    public static readonly RAINBOW_HISTORY = "rainbow.history";
    /** 读取神位公开记录中的对应战报。 */
    public static readonly RAINBOW_REPLAY = "rainbow.replay";
    /** 查询新手竞技场的对手、次数、积分与历史。 */
    public static readonly ARENA_STATE = "arena.state";
    /** 请求重新匹配一组配置对手。 */
    public static readonly ARENA_REFRESH = "arena.refresh";
    /** 对已匹配的竞技场对手发起真实挑战。 */
    public static readonly ARENA_CHALLENGE = "arena.challenge";
    /** 按原战斗编号读取竞技场的历史战报。 */
    public static readonly ARENA_REPLAY = "arena.replay";
    /** 购买原竞技场门票，余额由资产快照提交。 */
    public static readonly ARENA_TICKET_BUY = "arena.ticket.buy";
    /** 读取当前赛季本服积分榜与自己的名次。 */
    public static readonly ARENA_RANKING = "arena.ranking";
    /** 读取挑战截止时间、宝箱进度和两类奖励。 */
    public static readonly ARENA_SEASON = "arena.season";
    /** 领取达到挑战场次的赛季宝箱。 */
    public static readonly ARENA_CHEST_CLAIM = "arena.chest.claim";
    /** 给当前榜单上的其他角色点赞。 */
    public static readonly ARENA_LIKE = "arena.like";
    /** 读取自己的专用防守阵容及版本。 */
    public static readonly ARENA_DEFENSE = "arena.defense";
    /** 保存通过名册和槽位校验的防守阵容。 */
    public static readonly ARENA_DEFENSE_SAVE = "arena.defense.save";
    /** 读取每周自然日刷新的竞技商店。 */
    public static readonly ARENA_SHOP = "arena.shop";
    /** 以竞技积分币兑换商店商品。 */
    public static readonly ARENA_SHOP_BUY = "arena.shop.buy";
    /** 查询本机 GM 实际开关。 */
    public static readonly GM_STATUS = "gm.status";
    /** 向当前角色发放开发资产；服务端持久幂等。 */
    public static readonly GM_GRANT = "gm.grant";
    public static readonly GM_TEMPLATE_MAIL = "gm.mail.template";
    /** 设置当前角色等级，资产随统一快照更新。 */
    public static readonly GM_LEVEL_SET = "gm.level.set";
    /** 设置当前角色要挑战的主线关卡。 */
    public static readonly GM_CHAPTER_SET = "gm.chapter.set";
    /** 即时读取开发服务器的游戏时间。 */
    public static readonly GM_TIME_GET = "gm.time.get";
    /** 设置开发服务器的游戏时间，参数 0 恢复真实时间。 */
    public static readonly GM_TIME_SET = "gm.time.set";
    /** 匿名读取开放区服。 */
    public static readonly SERVERS_LIST = SessionProtocol.SERVERS_LIST;
    /** 本地登录并统一初始化角色和背包。 */
    public static readonly SESSION_LOGIN = SessionProtocol.SESSION_LOGIN;
    /** 由服务端为当前角色提供一个随机候选名。 */
    public static readonly ROLE_NAME_RANDOM = "role.name.random";
    /** 保存首次名称，结果通过角色快照同步。 */
    public static readonly ROLE_NAME_SET = "role.name.set";
    /** 二次改名并支付玩家确认的费用，资料随统一快照刷新。 */
    public static readonly ROLE_RENAME = "role.name.rename";
    /** 更换角色形象，服务端按已有解锁条件验证。 */
    public static readonly ROLE_IMAGE_CHANGE = "role.image.change";
    /** 读取当前角色从持久图鉴解锁的形象。 */
    public static readonly ROLE_IMAGES_LIST = "role.image.list";
    /** 读取当前角色已获得的称号和到期时间。 */
    public static readonly ROLE_TITLES_LIST = "role.titles.list";
    /** 读取当前头像、头像框解锁资格及贵重标记设置。 */
    public static readonly ROLE_DECORATIONS_LIST = "role.decorations.list";
    /** 更换已解锁头像。 */
    public static readonly ROLE_HEAD_CHANGE = "role.head.change";
    /** 佩戴已激活头像框。 */
    public static readonly ROLE_BORDER_CHANGE = "role.border.change";
    /** 以原配置所需物品激活头像框。 */
    public static readonly ROLE_BORDER_ACTIVATE = "role.border.activate";
    /** 保存个人贵重标记的聊天展示开关。 */
    public static readonly ROLE_PEERAGE_DISPLAY = "role.peerage.display";
    public static readonly ROLE_SET_LANGUAGE = "role.setLanguage";
    /** 领取当前角色的一次性新手赠礼，已领取时返回原发奖回执。 */
    public static readonly ROLE_WELCOME_CLAIM = "role.welcome.claim";
    /** 查询当前角色的商品报价与累计充值。 */
    public static readonly COMMERCE_CATALOG = "commerce.catalog";
    /** 以当前报价建立幂等充值订单。 */
    public static readonly COMMERCE_ORDER_CREATE = "commerce.order.create";
    /** 用订单凭证确认沙盒支付结果。 */
    public static readonly COMMERCE_SANDBOX_CONFIRM = "commerce.sandbox.confirm";
    /** 续办已支付订单并查询持久回执。 */
    public static readonly COMMERCE_ORDER_SYNC = "commerce.order.sync";
    /** 发货事务提交后推送持久回执。 */
    public static readonly COMMERCE_ORDER_FULFILLED = "commerce.order.fulfilled";
    /** 查询当前角色仍可下单的限时触发礼包。 */
    public static readonly COMMERCE_TRIGGER_GIFT_STATUS = "commerce.triggerGift.status";
    /** 触发或余量变更事务提交后推送当前礼包状态。 */
    public static readonly COMMERCE_TRIGGER_GIFT_CHANGED = "commerce.triggerGift.changed";
    /** 查询当前赛季、双轨奖励和任务。 */
    public static readonly COMMERCE_HERO_PASS_STATUS = "commerce.heroPass.status";
    /** 领取指定奖励或所有已解锁未领奖励。 */
    public static readonly COMMERCE_HERO_PASS_CLAIM_REWARD = "commerce.heroPass.claimReward";
    /** 手动领取已达标战令任务经验。 */
    public static readonly COMMERCE_HERO_PASS_CLAIM_TASK = "commerce.heroPass.claimTask";
    /** 使用钻石购买指定数量的战令等级。 */
    public static readonly COMMERCE_HERO_PASS_BUY_LEVELS = "commerce.heroPass.buyLevels";
    /** 提交后同步当前英雄战令状态。 */
    public static readonly COMMERCE_HERO_PASS_CHANGED = "commerce.heroPass.changed";

    public static readonly COMMERCE_ADVENTURE_DIARY_STATUS = "commerce.adventureDiary.status";

    public static readonly COMMERCE_ADVENTURE_DIARY_CLAIM = "commerce.adventureDiary.claim";

    public static readonly COMMERCE_ADVENTURE_DIARY_CHANGED = "commerce.adventureDiary.changed";
    /** 查询七日登录、月签到和高低两档积天累充的当前进度。 */
    public static readonly RETENTION_STATUS = "retention.status";
    /** 领取指定周期和档位的奖励，签到时显式区分首签与二签。 */
    public static readonly RETENTION_CLAIM = "retention.claim";
    /** 福利进度事务提交后推送最新状态。 */
    public static readonly RETENTION_CHANGED = "retention.changed";
    /** 查询本轮七日目标、巨惠和积分宝箱。 */
    public static readonly SEVEN_DAY_TARGET_STATUS = "sevenTarget.status";
    /** 按轮次、规则版本和确认钻价领取任务或宝箱。 */
    public static readonly SEVEN_DAY_TARGET_CLAIM = "sevenTarget.claim";
    /** 进度提交后推送当前角色的七日目标状态。 */
    public static readonly SEVEN_DAY_TARGET_CHANGED = "sevenTarget.changed";
    /** 查询累计在线时长、月卡资格和各档领取状态。 */
    public static readonly ONLINE_REWARD_STATUS = "onlineReward.status";
    /** 领取指定在线档位的普通奖励或月卡二领奖励。 */
    public static readonly ONLINE_REWARD_CLAIM = "onlineReward.claim";
    /** 月卡资格变更后同步在线奖励状态。 */
    public static readonly ONLINE_REWARD_CHANGED = "onlineReward.changed";
    /** 查询首充各档达标日期、奖励领取状态及下一次自然日解锁时间。 */
    public static readonly COMMERCE_FIRST_RECHARGE_STATUS = "commerce.firstRecharge.status";
    /** 领取同一档全部已解锁且未领取的日期奖励。 */
    public static readonly COMMERCE_FIRST_RECHARGE_CLAIM = "commerce.firstRecharge.claim";
    /** 达标或领奖事务提交后通知重新查询首充。 */
    public static readonly COMMERCE_FIRST_RECHARGE_CHANGED = "commerce.firstRecharge.changed";
    /** 查询当前角色的双月卡进度和可领天数。 */
    public static readonly COMMERCE_MONTH_CARD_STATUS = "commerce.monthCard.status";
    /** 领取指定月卡在当前周期内已生效的未领天数。 */
    public static readonly COMMERCE_MONTH_CARD_CLAIM = "commerce.monthCard.claim";
    /** 充值进度或领奖状态提交后通知重新查询月卡。 */
    public static readonly COMMERCE_MONTH_CARD_CHANGED = "commerce.monthCard.changed";
    /** 查询当前角色的特权货架、持有及领取状态。 */
    public static readonly COMMERCE_PRIVILEGE_STATUS = "commerce.privilege.status";
    /** 使用钻石购买指定特权，重复请求重放原回执。 */
    public static readonly COMMERCE_PRIVILEGE_BUY = "commerce.privilege.buy";
    /** 领取神装特权今日奖励。 */
    public static readonly COMMERCE_PRIVILEGE_CLAIM = "commerce.privilege.claim";
    /** 事务提交后重新读取特权状态。 */
    public static readonly COMMERCE_PRIVILEGE_CHANGED = "commerce.privilege.changed";
    /** 查询当前角色的成长基金与月度基金。 */
    public static readonly COMMERCE_FUND_STATUS = "commerce.fund.status";
    /** 领取成长档位或批领月度奖励。 */
    public static readonly COMMERCE_FUND_CLAIM = "commerce.fund.claim";
    /** 基金事务提交后通知当前角色。 */
    public static readonly COMMERCE_FUND_CHANGED = "commerce.fund.changed";
    /** 消耗一只自选箱并兑现服务端配置的选项。 */
    public static readonly BAG_CHOICE_USE = "bag.choice.use";
    public static readonly COMMERCE_DAILY_PURCHASE_STATUS = "commerce.dailyPurchase.status";
    public static readonly COMMERCE_DAILY_PURCHASE_CLAIM = "commerce.dailyPurchase.claim";
    public static readonly COMMERCE_DAILY_PURCHASE_CHANGED = "commerce.dailyPurchase.changed";
    public static readonly COMMERCE_PACKS_STATUS = "commerce.packs.status";
    public static readonly COMMERCE_PACKS_CLAIM_FREE = "commerce.packs.claimFree";
    public static readonly COMMERCE_PACKS_CHANGED = "commerce.packs.changed";
    public static readonly BAG_RANDOM_BOX_USE = "bag.randomBox.use";
    /** 事务提交后同步角色与背包。 */
    public static readonly STATE_CHANGED = SessionProtocol.STATE_CHANGED;
    /** 原发奖事务提交后的通用反馈；不作为角色或背包资产增量。 */
    public static readonly REWARD_GRANTED = "reward.granted";
    /** 会话：建连后鉴权，凭证只出现在请求体，不打印。 */
    public static readonly SESSION_AUTHENTICATE = SessionProtocol.SESSION_AUTHENTICATE;
    /** 会话：应用层心跳，不更新玩法数据，默认不打印。 */
    public static readonly SESSION_HEARTBEAT = SessionProtocol.SESSION_HEARTBEAT;
    /** 会话：服务端通知当前连接被替换，停止重连并回登录。 */
    public static readonly SESSION_KICKED = SessionProtocol.SESSION_KICKED;
}
/** 聊天协议沿用的频道编号，省略编号的世界频道请求按 2 解读。 */
export const CHAT_CHANNEL_IDS = { system: 1, world: 2, guild: 3, private: 5, cross: 6, global: 7 } as const;

/** 旧客户端页签顺序及对应的真实协议，列表、挑战和战报共用类型名。 */
export const DAILY_DUNGEON_PROTOCOLS = {
    gold: { list: Protocol.DAILY_DUNGEON_LIST, challenge: Protocol.DAILY_DUNGEON_CHALLENGE },
    experience: { list: Protocol.EXPERIENCE_DUNGEON_LIST, challenge: Protocol.EXPERIENCE_DUNGEON_CHALLENGE },
    hero: { list: Protocol.HERO_DUNGEON_LIST, challenge: Protocol.HERO_DUNGEON_CHALLENGE },
    fetter: { list: Protocol.FETTER_DUNGEON_LIST, challenge: Protocol.FETTER_DUNGEON_CHALLENGE },
    spirit: { list: Protocol.SPIRIT_DUNGEON_LIST, challenge: Protocol.SPIRIT_DUNGEON_CHALLENGE },
} as const;
/** 可定位独立进度、发奖和战报的日常副本类型。 */
export type DailyDungeonKind = keyof typeof DAILY_DUNGEON_PROTOCOLS;
/** 五类副本共用请求载荷，按实际协议名区分查询和资产命令。 */
type DailyDungeonRoutes = typeof DAILY_DUNGEON_PROTOCOLS[DailyDungeonKind];
/** 已实现消息标识集合，预留玩法不伪装成可调用协议。 */
export type ProtocolName = Extract<typeof Protocol[keyof typeof Protocol], string>;
/** 当前只允许读取的业务请求；鉴权首帧由连接层单独处理。 */
export type ReadProtocol = typeof Protocol.SESSION_HEARTBEAT | typeof Protocol.GM_STATUS | typeof Protocol.GM_TIME_GET
    | typeof Protocol.ROLE_NAME_RANDOM | typeof Protocol.ROLE_TITLES_LIST | typeof Protocol.ROLE_IMAGES_LIST
    | typeof Protocol.ROLE_DECORATIONS_LIST
    | typeof Protocol.MARKET_LIST | typeof Protocol.BLACK_MARKET_LIST | typeof Protocol.SMITH_PREVIEW
    | typeof Protocol.SECRET_SHOP_LIST | typeof Protocol.GROWTH_GIFT_STATUS | typeof Protocol.ALTAR_SHOP_LIST
    | typeof Protocol.BLESSING_STATE | typeof Protocol.BLESSING_SHOP_LIST
    | typeof Protocol.TAVERN_DISPATCH_LIST
    | DailyDungeonRoutes["list"]
    | typeof Protocol.TOWER_STATE | typeof Protocol.DREAMLAND_STATE | typeof Protocol.ARENA_STATE | typeof Protocol.ARENA_REPLAY
    | typeof Protocol.PROPHET_STATE
    | typeof Protocol.TOWER_REPORTS | typeof Protocol.TOWER_REPORT
    | typeof Protocol.DREAMLAND_ASSISTANCE | typeof Protocol.DREAMLAND_RANKING | typeof Protocol.DREAMLAND_FORMATION_POWER
    | typeof Protocol.TRIAL_STATE | typeof Protocol.TRIAL_ASSISTANCE | typeof Protocol.TRIAL_SHOP
    | typeof Protocol.RAINBOW_STATE | typeof Protocol.RAINBOW_HISTORY | typeof Protocol.RAINBOW_REPLAY
    | typeof Protocol.ARENA_RANKING | typeof Protocol.ARENA_SEASON | typeof Protocol.ARENA_DEFENSE
    | typeof Protocol.ARENA_SHOP
    | typeof Protocol.GUILD_LIST | typeof Protocol.GUILD_HISTORY | typeof Protocol.GUILD_SHOP_LIST | typeof Protocol.GUILD_DONATION_INFO
    | typeof Protocol.GUILD_TECHNOLOGY_INFO | typeof Protocol.GUILD_DUNGEON_INFO | typeof Protocol.GUILD_DUNGEON_LAST
    | typeof Protocol.GUILD_DUNGEON_RANKING | typeof Protocol.GUILD_WAR_INFO
    | typeof Protocol.GUILD_WAR_HISTORY | typeof Protocol.GUILD_WAR_REPLAY | typeof Protocol.GUILD_WAR_REWARDS
    | typeof Protocol.GUILD_WAR_ROAD_ACTIVE | typeof Protocol.GUILD_WAR_MEMBER_DETAIL | typeof Protocol.GODDESS_INFO
    | typeof Protocol.GUILD_WORLD_BOSS_SCHEDULE | typeof Protocol.GUILD_WORLD_BOSS_INFO | typeof Protocol.GUILD_WORLD_BOSS_LAST
    | typeof Protocol.GUILD_WORLD_BOSS_RANKING
    | typeof Protocol.GUILD_WORLD_BOSS_OPPONENTS | typeof Protocol.GUILD_WORLD_BOSS_HISTORY | typeof Protocol.GUILD_WORLD_BOSS_REPLAY
    | typeof Protocol.GUILD_RANKING | typeof Protocol.CHAPTER_QUICK_BATTLE_INFO | typeof Protocol.FORMATION_POWER
    | typeof Protocol.QUEST_LIST | typeof Protocol.RANKING_OVERVIEW | typeof Protocol.RANKING_LIST
    | typeof Protocol.MAIL_LIST | typeof Protocol.FRIEND_STATE | typeof Protocol.FRIEND_SEARCH
    | typeof Protocol.CHAT_HISTORY | typeof Protocol.CHAT_OVERVIEW | typeof Protocol.COMMERCE_CATALOG
    | typeof Protocol.COMMERCE_FIRST_RECHARGE_STATUS | typeof Protocol.COMMERCE_MONTH_CARD_STATUS
    | typeof Protocol.COMMERCE_PRIVILEGE_STATUS | typeof Protocol.COMMERCE_FUND_STATUS
    | typeof Protocol.COMMERCE_DAILY_PURCHASE_STATUS | typeof Protocol.COMMERCE_PACKS_STATUS
    | typeof Protocol.COMMERCE_TRIGGER_GIFT_STATUS | typeof Protocol.COMMERCE_HERO_PASS_STATUS
    | typeof Protocol.COMMERCE_ADVENTURE_DIARY_STATUS | typeof Protocol.RETENTION_STATUS
    | typeof Protocol.SEVEN_DAY_TARGET_STATUS | typeof Protocol.ONLINE_REWARD_STATUS | typeof Protocol.HERO_ADVICE_STATUS
    | typeof Protocol.HERO_PRAYER_STATUS | typeof Protocol.HERO_PALACE_STATUS | typeof Protocol.ASTROLABE_STATUS
    | typeof Protocol.HERO_FASHION_STATE | typeof Protocol.MAGIC_CUBE_STATE | typeof Protocol.GODDESS_FASHION_STATE
    | typeof Protocol.TIME_TEMPLE_OVERVIEW
    | typeof Protocol.TIME_TEMPLE_ROLLBACK_PREVIEW
    | typeof Protocol.DRAGON_STATUS
    | typeof Protocol.HERO_COMMENT_LIST
    | typeof Protocol.RUINS_STATE | typeof Protocol.RUINS_RANK
    | typeof Protocol.HADES_INFO | typeof Protocol.HADES_RANK
    | typeof Protocol.FLOATING_INFO | typeof Protocol.FLOATING_RANK
    | typeof Protocol.TIME_TOWER_INFO | typeof Protocol.TIME_TOWER_RANK
    | typeof Protocol.TALENT_SHOP_STATUS | typeof Protocol.SHELTER_STATE | typeof Protocol.SHELTER_RANK
    | typeof Protocol.VIDEO_HALL | typeof Protocol.VIDEO_PERSONAL | typeof Protocol.VIDEO_REPLAY | typeof Protocol.HERO_SHARE_DETAIL;
/** 具有角色归属回执的操作；查询与原命令经同一条认证连接。 */
export type RoleOperationProtocol = typeof Protocol.HERO_SUMMON | typeof Protocol.HERO_NORMAL_SUMMON
    | typeof Protocol.HERO_PRAYER_DRAW
    | typeof Protocol.HERO_PALACE_WORSHIP | typeof Protocol.HERO_PALACE_CLAIM
    | typeof Protocol.ASTROLABE_DRAW_ELEMENT | typeof Protocol.ASTROLABE_ACTIVATE
    | typeof Protocol.ASTROLABE_LIGHT | typeof Protocol.ASTROLABE_RESET
    | typeof Protocol.HERO_TALENT_LEARN | typeof Protocol.HERO_TALENT_UPGRADE | typeof Protocol.HERO_TALENT_FORGET
    | typeof Protocol.TALENT_SHOP_REFRESH | typeof Protocol.TALENT_SHOP_BUY
    | typeof Protocol.VIDEO_KEEP | typeof Protocol.VIDEO_UNKEEP | typeof Protocol.VIDEO_SHARE | typeof Protocol.HERO_SHARE
    | typeof Protocol.HERO_COMMENT_LIKE_HERO | typeof Protocol.HERO_COMMENT_POST | typeof Protocol.HERO_COMMENT_VOTE
    | typeof Protocol.HERO_FASHION_ACTIVATE | typeof Protocol.HERO_FASHION_EQUIP
    | typeof Protocol.HERO_FASHION_UPGRADE | typeof Protocol.HERO_FASHION_DECOMPOSE
    | typeof Protocol.MAGIC_CUBE_PLACE | typeof Protocol.MAGIC_CUBE_REMOVE
    | typeof Protocol.MAGIC_CUBE_UNLOCK | typeof Protocol.MAGIC_CUBE_CLEAR_COOLDOWN
    | typeof Protocol.GODDESS_FASHION_SMELT | typeof Protocol.GODDESS_FASHION_ACTIVATE
    | typeof Protocol.GODDESS_FASHION_CLAIM_TASK | typeof Protocol.GODDESS_FASHION_EQUIP
    | typeof Protocol.TIME_TEMPLE_ROLLBACK
    | typeof Protocol.TIME_TEMPLE_SWITCH
    | typeof Protocol.DRAGON_SHOP_BUY
    | typeof Protocol.DRAGON_LEVEL_UP
    | typeof Protocol.DRAGON_ROOM_UPGRADE
    | typeof Protocol.DRAGON_IDENTIFY_START
    | typeof Protocol.DRAGON_IDENTIFY_SPEED
    | typeof Protocol.DRAGON_IDENTIFY_FINISH
    | typeof Protocol.DRAGON_RELIC_EQUIP
    | typeof Protocol.DRAGON_RELIC_SWAP
    | typeof Protocol.DRAGON_RELIC_UPGRADE
    | typeof Protocol.DRAGON_RELIC_DISMANTLE
    | typeof Protocol.HERO_AWAKEN_SELECT
    | typeof Protocol.RUINS_CHALLENGE | typeof Protocol.RUINS_BUY_COUNT
    | typeof Protocol.RUINS_CLAIM_STAR_REWARD | typeof Protocol.RUINS_SWEEP
    | typeof Protocol.HADES_CHALLENGE | typeof Protocol.HADES_SWEEP
    | typeof Protocol.FLOATING_CHALLENGE | typeof Protocol.FLOATING_BUY_COUNT
    | typeof Protocol.TIME_TOWER_CHALLENGE
    | typeof Protocol.SHELTER_LOCK_TEAM | typeof Protocol.SHELTER_CHALLENGE
    | typeof Protocol.SHELTER_FLIP_GRID | typeof Protocol.SHELTER_COLLECT_GRID
    | typeof Protocol.SHELTER_NEXT_FLOOR | typeof Protocol.SHELTER_USE_ITEM
    | typeof Protocol.SHELTER_CLAIM_KILL_REWARD | typeof Protocol.SHELTER_SHOP_BUY
    | typeof Protocol.HERO_FIRST_SUMMON | typeof Protocol.HERO_FIRST_SUMMON_STATUS
    | typeof Protocol.HERO_FRAGMENT_COMBINE | typeof Protocol.HERO_FRAGMENT_COMBINE_STATUS
    | typeof Protocol.HERO_LEVEL_UPGRADE | typeof Protocol.HERO_LEVEL_UPGRADE_STATUS
    | typeof Protocol.HERO_STAGE_ADVANCE | typeof Protocol.HERO_STAGE_ADVANCE_STATUS
    | typeof Protocol.HERO_LOCK_SET
    | typeof Protocol.HERO_STAR_UPGRADE
    | typeof Protocol.HERO_JEWEL_CHANGE
    | typeof Protocol.HERO_GOD_EQUIPMENT_CHANGE
    | typeof Protocol.HERO_GOD_EQUIPMENT_DRAW
    | typeof Protocol.HERO_ARTIFACT_CHANGE
    | typeof Protocol.HERO_GOD_EQUIPMENT_SHOP_BUY
    | typeof Protocol.HERO_GOD_EQUIPMENT_WASH
    | typeof Protocol.HERO_GOD_EQUIPMENT_WASH_SAVE
    | typeof Protocol.HERO_GOD_EQUIPMENT_RECYCLE
    | typeof Protocol.HERO_EQUIPMENT_CHANGE | typeof Protocol.MARKET_BUY | typeof Protocol.MARKET_REFRESH
    | typeof Protocol.PROPHET_DRAW | typeof Protocol.PROPHET_SWAP_BEGIN | typeof Protocol.PROPHET_SWAP_RESOLVE
    | typeof Protocol.ALTAR_SACRIFICE | typeof Protocol.ALTAR_REBORN
    | typeof Protocol.GROWTH_GIFT_BUY | typeof Protocol.GROWTH_GIFT_DAILY_CLAIM
    | typeof Protocol.SECRET_SHOP_BUY | typeof Protocol.ALTAR_SHOP_BUY | typeof Protocol.ALTAR_SHOP_REFRESH
    | typeof Protocol.BLESSING_REFRESH | typeof Protocol.BLESSING_DRAW | typeof Protocol.BLESSING_LUCKY_CLAIM
    | typeof Protocol.BLESSING_SHOP_BUY | typeof Protocol.BLESSING_SHOP_REFRESH
    | typeof Protocol.BLACK_MARKET_BUY | typeof Protocol.SMITH_FORGE | typeof Protocol.SMITH_FORGE_ALL
    | typeof Protocol.SMITH_SPIRIT_COMBINE | typeof Protocol.SMITH_GOD_EQUIPMENT_UPGRADE
    | typeof Protocol.TAVERN_DISPATCH_REFRESH | typeof Protocol.TAVERN_DISPATCH_START | typeof Protocol.TAVERN_DISPATCH_CLAIM
    | typeof Protocol.CHAPTER_FIRST_REWARD_CLAIM | typeof Protocol.CHAPTER_FIRST_REWARD_STATUS
    | typeof Protocol.ROLE_WELCOME_CLAIM | DailyDungeonRoutes["challenge"] | typeof Protocol.GUILD_CHANGE
    | typeof Protocol.GUILD_SHOP_BUY | typeof Protocol.GUILD_DONATION_DONATE | typeof Protocol.GUILD_DONATION_CLAIM
    | typeof Protocol.GUILD_TECHNOLOGY_UPGRADE | typeof Protocol.GUILD_TECHNOLOGY_RESET
    | typeof Protocol.GUILD_WAR_FORMATION_SAVE | typeof Protocol.GUILD_WAR_ORDER_ADJUST
    | typeof Protocol.GUILD_WAR_REWARD_CLAIM | typeof Protocol.GODDESS_TRAIN
    | typeof Protocol.GUILD_DUNGEON_FORMATION_SAVE | typeof Protocol.GUILD_DUNGEON_CHALLENGE
    | typeof Protocol.GUILD_DUNGEON_BUY
    | typeof Protocol.GUILD_WORLD_BOSS_FORMATION_SAVE | typeof Protocol.GUILD_WORLD_BOSS_CHALLENGE | typeof Protocol.GUILD_WORLD_BOSS_PLUNDER
    | typeof Protocol.VIP_CLAIM | typeof Protocol.QUEST_CLAIM | typeof Protocol.RANKING_LIKE
    | typeof Protocol.CHAPTER_QUICK_BATTLE_CLAIM | typeof Protocol.MAIL_CHANGE | typeof Protocol.FRIEND_CHANGE
    | typeof Protocol.TOWER_CHALLENGE | typeof Protocol.TOWER_SWEEP | typeof Protocol.DREAMLAND_ACT
    | typeof Protocol.TRIAL_ACT | typeof Protocol.TRIAL_SHOP_BUY
    | typeof Protocol.RAINBOW_LINEUP_SAVE | typeof Protocol.RAINBOW_CHALLENGE
    | typeof Protocol.TOWER_MILESTONE_CLAIM | typeof Protocol.ARENA_CHALLENGE | typeof Protocol.ARENA_TICKET_BUY
    | typeof Protocol.ARENA_CHEST_CLAIM | typeof Protocol.ARENA_LIKE | typeof Protocol.ARENA_DEFENSE_SAVE
    | typeof Protocol.ARENA_SHOP_BUY | typeof Protocol.CHAT_SEND | typeof Protocol.CHAT_READ
    | typeof Protocol.COMMERCE_ORDER_CREATE | typeof Protocol.COMMERCE_SANDBOX_CONFIRM | typeof Protocol.COMMERCE_ORDER_SYNC
    | typeof Protocol.COMMERCE_FIRST_RECHARGE_CLAIM | typeof Protocol.COMMERCE_MONTH_CARD_CLAIM
    | typeof Protocol.COMMERCE_PRIVILEGE_BUY | typeof Protocol.COMMERCE_PRIVILEGE_CLAIM
    | typeof Protocol.COMMERCE_FUND_CLAIM | typeof Protocol.BAG_CHOICE_USE
    | typeof Protocol.COMMERCE_DAILY_PURCHASE_CLAIM | typeof Protocol.COMMERCE_PACKS_CLAIM_FREE
    | typeof Protocol.COMMERCE_HERO_PASS_CLAIM_REWARD | typeof Protocol.COMMERCE_HERO_PASS_CLAIM_TASK
    | typeof Protocol.COMMERCE_HERO_PASS_BUY_LEVELS | typeof Protocol.COMMERCE_ADVENTURE_DIARY_CLAIM
    | typeof Protocol.RETENTION_CLAIM | typeof Protocol.SEVEN_DAY_TARGET_CLAIM
    | typeof Protocol.ONLINE_REWARD_CLAIM | typeof Protocol.BAG_RANDOM_BOX_USE;

/** 现行主线请求，包括历史回执和只读战报。 */
export type ChapterProtocol = Extract<ProtocolName, `chapter.${string}`>;

/** 已完成登录后允许从业务模块发出的请求；连接握手和推送由传输层单独处理。 */
export type AuthenticatedGameProtocol = ReadProtocol | RoleOperationProtocol | ChapterProtocol
    | typeof Protocol.BATTLE_PREVIEW | typeof Protocol.FORMATION_SAVE | typeof Protocol.GM_GRANT
    | typeof Protocol.GM_TEMPLATE_MAIL
    | typeof Protocol.TOWER_FORMATION_SAVE | typeof Protocol.ARENA_REFRESH
    | typeof Protocol.GM_LEVEL_SET | typeof Protocol.GM_CHAPTER_SET | typeof Protocol.GM_TIME_SET
    | typeof Protocol.ROLE_NAME_SET | typeof Protocol.ROLE_RENAME | typeof Protocol.ROLE_IMAGE_CHANGE
    | typeof Protocol.ROLE_HEAD_CHANGE | typeof Protocol.ROLE_BORDER_CHANGE | typeof Protocol.ROLE_BORDER_ACTIVATE
    | typeof Protocol.ROLE_PEERAGE_DISPLAY | typeof Protocol.ROLE_SET_LANGUAGE;

/** 梦境挑战的持久行为与客户端等待阶段。 */
export type DreamlandAction = "START" | "SELECT_BUFF" | "NEXT" | "END" | "CLAIM" | "SAVE_FORMATION"
    | "DISPATCH_ASSIST" | "SELECT_ASSIST" | "CLEAR_ASSIST";
export type DreamlandPhase = "READY" | "SELECT_BUFF" | "NEXT_BATTLE" | "RESULT";

/** 彩虹圣殿独立进攻阵容，版本和英雄实例由服务器确认。 */
export interface RainbowLineup {
    readonly version: number;
    readonly formationId: number;
    readonly slots: readonly { position: number; heroId: string }[];
}

/** 神位当前守军预览、占位资料及属性万分数。 */
export interface RainbowSeat {
    readonly id: number;
    readonly type: number;
    readonly evolution: number;
    readonly requiredRank: number;
    readonly owner?: {
        readonly roleId: string;
        readonly name: string;
        readonly level: number;
        readonly headId: number;
        readonly borderId: number;
        readonly imageId: number;
    };
    readonly occupiedUntil?: number;
    readonly heroTypeId: number;
    readonly heroStar: number;
    readonly activeSkills: readonly { id: number; level: number }[];
    readonly passiveSkills: readonly { id: number; level: number }[];
    readonly attackBonus: number;
    readonly healthBonus: number;
}

/** 彩虹圣殿的本服状态，冷却和占位截止均为 Unix 毫秒。 */
export interface RainbowState {
    readonly seats: readonly RainbowSeat[];
    readonly arenaRank: number;
    readonly cooldownUntil: number;
    readonly lineup: RainbowLineup;
    readonly serverTime: number;
}

/** 进化次数只允许 1、5、10，开战前校验玩家已确认阵容版本。 */
export interface RainbowChallengeRequest {
    readonly requestId: string;
    readonly seatId: number;
    readonly evolution: number;
    readonly expectedLineupVersion: number;
}

/** 原挑战回执附带当前神位快照及同一份战报。 */
export interface RainbowSettlement {
    readonly requestId: string;
    readonly state: RainbowState;
    readonly battleId: string;
    readonly replay: object;
    readonly won: boolean;
    readonly seatId: number;
    readonly evolution: number;
}

/** 冻结胜场结算时的阵容与战力，客户端按战斗编号请求回放。 */
export interface RainbowHistoryEntry {
    readonly battleId: string;
    readonly name: string;
    readonly evolution: number;
    readonly foughtAt: number;
    readonly power: number;
    readonly heroes: readonly { heroTypeId: number; level: number; star: number; iconId: number }[];
}

/** 单神位最近胜利记录。 */
export interface RainbowHistory {
    readonly seatId: number;
    readonly records: readonly RainbowHistoryEntry[];
}

/** 公会副本的个人阵容。实例编号和版本由服务端确认。 */
export interface GuildDungeonFormation {
    readonly version: number;
    readonly formationId: number;
    readonly slots: readonly { position: number; heroId: string }[];
}

/** 公会共享首领及个人参与状态。每日重置时点为 Unix 秒。 */
export interface GuildDungeonState {
    readonly guildId: string;
    readonly version: number;
    readonly boss: {
        readonly id: number;
        readonly templateId: number;
        readonly level: number;
        readonly star: number;
        readonly hp: number;
        readonly maxHp: number;
    };
    readonly usedAttempts: number;
    readonly remainingAttempts: number;
    readonly resetAtSeconds: number;
    readonly formation: GuildDungeonFormation;
    readonly challengeOpen: boolean;
    readonly stages: readonly GuildDungeonStage[];
    readonly battleRewards: readonly GuildDungeonReward[];
    readonly killRewards: readonly GuildDungeonReward[];
    readonly topDamage: readonly GuildDungeonDamageRank[];
    readonly rankRewards: readonly GuildDungeonRankReward[];
    readonly purchasedAttempts: number;
    readonly remainingPurchases: number;
    readonly nextPurchaseDiamonds: number;
    readonly remainingFreeAttempts: number;
}

/** 副本六关展示中的一个位置，由服务端标记通关、当前或锁定。 */
export interface GuildDungeonStage {
    readonly id: number;
    readonly templateId: number;
    readonly level: number;
    readonly star: number;
    readonly status: "CLEARED" | "CURRENT" | "LOCKED";
}

/** 公会副本策划奖励中的物品编号及数量。 */
export interface GuildDungeonReward {
    readonly itemId: number;
    readonly quantity: number;
}

/** 按当前首领累计伤害排序的一行，名次零表示本人尚未上榜。 */
export interface GuildDungeonDamageRank {
    readonly rank: number;
    readonly roleId: string;
    readonly nickname: string;
    readonly level: number;
    readonly avatarId: number;
    readonly damage: number;
}

/** 击杀首领后按包含两端的名次区间发放邮件附件。 */
export interface GuildDungeonRankReward {
    readonly first: number;
    readonly last: number;
    readonly rewards: readonly GuildDungeonReward[];
}

/** 伤害榜包含本人行，空榜也能显示当前角色资料。 */
export interface GuildDungeonDamageRanking {
    readonly guildId: string;
    readonly bossId: number;
    readonly entries: readonly GuildDungeonDamageRank[];
    readonly personal: GuildDungeonDamageRank;
}

/** 挑战券购买确认提交时看到的当日次数和最高钻石支出。 */
export interface GuildDungeonPurchaseRequest {
    readonly requestId: string;
    readonly guildId: string;
    readonly resetAtSeconds: number;
    readonly expectedPurchasedAttempts: number;
    readonly maxDiamonds: number;
}

/** 已提交的实际购买扣费及确认版本，重试返回原扣费回执。 */
export interface GuildDungeonPurchaseReceipt {
    readonly requestId: string;
    readonly roleId: string;
    readonly chargedDiamonds: number;
    readonly assetRevision: number;
    readonly state: GuildDungeonState;
}

/** 保留当前共享进度和本人的出战版本，重试沿用请求编号。 */
export interface GuildDungeonChallengeRequest {
    readonly requestId: string;
    readonly guildId: string;
    readonly bossId: number;
    readonly expectedVersion: number;
    readonly formationVersion: number;
}

/** 独立阵容回执，回显本次业务编号并提供实际阵容。 */
export interface GuildDungeonFormationSaved {
    readonly requestId: string;
    readonly formation: GuildDungeonFormation;
}

/** 持久挑战回执，战报和奖励关联原挑战，当前状态随查询刷新。 */
export interface GuildDungeonReceipt {
    readonly requestId: string;
    readonly battleId: string;
    readonly roleId: string;
    readonly bossId: number;
    readonly damage: number;
    readonly killed: boolean;
    readonly assetRevision: number;
    readonly rewards: readonly { itemId: number; quantity: number }[];
    readonly state: GuildDungeonState;
    readonly replay: object;
}

/** 当前公会没有个人挑战记录时返回空回执。 */
export interface GuildDungeonLast {
    readonly receipt?: GuildDungeonReceipt;
}

/** 有效阶段和榜单类型由服务端按活动日计算。 */
export type GuildWorldBossStage = "FORECAST" | "CHALLENGE" | "PLUNDER" | "IDLE";
export type GuildWorldBossRankKind = "GUILD" | "PERSONAL";

/** 公会战的开放和调整时段，由服务端计算。 */
export type GuildWarStage = "LOCKED" | "REST" | "PREPARE" | "ADJUST" | "FIGHTING";

/** 区组已保存的配对结果，MATCHING 表示配对尚未提交。 */
export type GuildWarMatchStatus = "NONE" | "MATCHING" | "INACTIVE" | "BYE" | "MATCHED";

/** 匹配时保存的对手公开资料。 */
export interface GuildWarOpponent {
    /** 所在区组内持久唯一的公会编号。 */
    readonly guildId: string;
    /** 匹配时的公会名称。 */
    readonly name: string;
    /** 对手所属服务器。 */
    readonly serverId: string;
    /** 匹配时的公会徽章配置编号。 */
    readonly badgeId: number;
    /** 用来排序配对的公会战力。 */
    readonly power: number;
}

/** 当前公会战视图的权威赛程和资格，时间为 Unix 秒。 */
export interface GuildWarState {
    /** 请求发起角色当前所属公会。 */
    readonly guildId: string;
    /** 当前赛程所处的时段。 */
    readonly stage: GuildWarStage;
    /** 下一次阶段切换时间，零表示服务端暂时没有可用的开服日期。 */
    readonly nextStageTime: number;
    /** 当前赛程的起始秒数，零表示没有赛程。 */
    readonly roundStartSeconds: number;
    /** 当前场次已提交的配对状态。 */
    readonly matchStatus: GuildWarMatchStatus;
    /** 参与匹配时的公会活跃成员数。 */
    readonly activeMembers: number;
    /** 优先进入匹配所需的最低活跃成员数。 */
    readonly minimumActiveMembers: number;
    /** 本人具有当前匹配冻结的成员资格。 */
    readonly eligibleMember: boolean;
    /** 双方已成功配对时回包带有对方的公开资料。 */
    readonly opponent?: GuildWarOpponent;
    /** 已配对公会的本方阵容及路序。 */
    readonly lineup?: GuildWarLineup;
    /** 已启动的本轮或休赛时最近一轮三路概览。 */
    readonly battle?: GuildWarBattleSummary;
    /** 本会仍有未过期的战果宝箱页面。 */
    readonly rewardAvailable?: boolean;
    /** 本人可在当前战果宝箱中领取一次。 */
    readonly rewardClaimable?: boolean;
}

/** 地图和阵容编辑器共用的同一版公会战阵容。 */
export interface GuildWarLineup {
    /** 此轮本方写入共用的递增版本。 */
    readonly revision: number;
    /** 当前角色可以在备战期保存自己的阵容。 */
    readonly canSave: boolean;
    /** 当前角色可以在调整期改动其他公会成员的道路与顺序。 */
    readonly canAdjustOthers: boolean;
    /** 出战英雄的最低等级。 */
    readonly minHeroLevel: number;
    /** 本人的报名道路，零表示未报名。 */
    readonly ownRoad: number;
    /** 当前已保存或可以复用的阵型编号。 */
    readonly formationId: number;
    /** 本人的英雄实例站位，供编辑器读入。 */
    readonly slots: readonly { readonly position: number; readonly heroId: string }[];
    /** 上次保存的女神编号，未选择时缺失或为零。 */
    readonly goddessId?: number;
    /** 当前阵型开放的战斗位置。 */
    readonly openPositions: readonly number[];
    /** 已报名的成员，通过道路和顺序定位。 */
    readonly members: readonly GuildWarRoadMember[];
}

/** 本方报名成员与其独立出战阵容的摘要。 */
export interface GuildWarRoadMember {
    readonly roleId: string;
    readonly nickname: string;
    readonly level: number;
    readonly avatarId: number;
    readonly frameId: number;
    readonly road: number;
    readonly sort: number;
    readonly power: number;
    readonly templateId: number;
    readonly heroLevel: number;
    readonly star: number;
}

/** 保存或调序的持久回执，角色归属由认证通道核对。 */
export interface GuildWarWriteReceipt {
    readonly requestId: string;
    readonly roleId: string;
    readonly guildId: string;
    readonly roundStartSeconds: number;
    readonly revision: number;
}

/** 队伍存活人数以本被查询公会为本方，下同。 */
export interface GuildWarBattleRoadStatus {
    readonly road: number;
    readonly result: GuildWarBattleOutcome;
    readonly ownAlive: number;
    readonly ownTotal: number;
    readonly opponentAlive: number;
    readonly opponentTotal: number;
}

/** NONE 表示仍未判定该场公会战或该路胜负。 */
export type GuildWarBattleOutcome = "NONE" | "WIN" | "LOSE";

/** 地图使用的轻量战况，不包含对战场次明细。 */
export interface GuildWarBattleSummary {
    readonly roundStartSeconds: number;
    readonly status: "FIGHTING" | "SETTLED";
    readonly result: GuildWarBattleOutcome;
    readonly nextBattleSeconds: number;
    readonly settledAtSeconds: number;
    readonly roads: readonly GuildWarBattleRoadStatus[];
}

/** 单路或三路的历史列表，可从每场打开战报。 */
export interface GuildWarBattleResults extends GuildWarBattleSummary {
    readonly guildId: string;
    readonly opponentGuildId: string;
    readonly roads: readonly GuildWarBattleRoad[];
}

/** 一路队伍数与该路已保存的出战顺序。 */
export interface GuildWarBattleRoad extends GuildWarBattleRoadStatus {
    readonly duels: readonly GuildWarDuel[];
}

/** 一场真实对战的摘要，顺序从一开始。 */
export interface GuildWarDuel {
    readonly battleId: string;
    readonly order: number;
    readonly foughtAtSeconds: number;
    readonly winnerGuildId: string;
    readonly attacker: GuildWarBattleSide;
    readonly defender: GuildWarBattleSide;
}

/** 按开战冻结资料展示战报两队。 */
export interface GuildWarBattleSide {
    readonly guildId: string;
    readonly roleId: string;
    readonly nickname: string;
    readonly power: number;
    readonly heroes: readonly GuildWarBattleHero[];
    readonly goddess?: GuildWarGoddess;
}

/** 本场上阵英雄及入场时是否存活。 */
export interface GuildWarBattleHero {
    readonly templateId: number;
    readonly level: number;
    readonly star: number;
    readonly position: number;
    readonly alive: boolean;
    readonly portraitIconId: number;
}

/** 对抗期某一路双方按实际出战顺序排列的存活与本分钟刚退场队伍。 */
export interface GuildWarActiveRoad {
    readonly guildId: string;
    readonly opponentGuildId: string;
    readonly roundStartSeconds: number;
    readonly road: number;
    readonly ownTeams: readonly GuildWarActiveTeam[];
    readonly opponentTeams: readonly GuildWarActiveTeam[];
    readonly currentDuel?: GuildWarDuel;
}

/** 一支仍在本路显示的队伍，代表英雄使用报名时冻结的首位上阵英雄。 */
export interface GuildWarActiveTeam {
    readonly roleId: string;
    readonly nickname: string;
    readonly sort: number;
    readonly power: number;
    readonly templateId: number;
    readonly heroLevel: number;
    readonly star: number;
    readonly portraitIconId: number;
}

/** 当前公会已参赛成员的冻结队伍、头像和阵型。 */
export interface GuildWarMemberFormation {
    readonly guildId: string;
    readonly roundStartSeconds: number;
    readonly roleId: string;
    readonly nickname: string;
    readonly serverId: string;
    readonly level: number;
    readonly avatarId: number;
    readonly frameId: number;
    readonly road: number;
    readonly sort: number;
    readonly formationId: number;
    readonly power: number;
    readonly heroes: readonly GuildWarBattleHero[];
    readonly goddess?: GuildWarGoddess;
}

/** 提交时冻结的女神外观与实际技能，用于当轮阵容和回放。 */
export interface GuildWarGoddess {
    readonly type: number;
    readonly level: number;
    readonly skillId: number;
    readonly skillLevel: number;
    readonly breakLevel: number;
    readonly skin: number;
    readonly fashionId?: number;
}

/** 与服务端同源培养表对应的动作。 */
export type GoddessOperation = "LEVEL" | "SKILL" | "BREAK" | "REFINE" | "SOUL" | "WASH" | "RESET";

export interface GoddessTrainingCommand {
    readonly requestId: string;
    readonly expectedVersion: number;
    readonly type: number;
    readonly operation: GoddessOperation;
    readonly quantity?: number;
}

export interface GoddessAttribute {
    readonly attrId: number;
    readonly value: number;
}

export interface GoddessTrainingCost {
    readonly itemId: number;
    readonly quantity: number;
}

export interface GoddessResetQuote {
    readonly blocked: "VIP" | "INITIAL" | "";
    readonly costs: readonly GoddessTrainingCost[];
    readonly refunds: readonly GoddessTrainingCost[];
}

/** 共享培养报价。基础攻血不含铸魂与洗炼，重置返还由服务端结算。 */
export interface GoddessState {
    readonly version: number;
    readonly vipLevel: number;
    readonly requiredTrainingVip: number;
    readonly level: number;
    readonly experience: number;
    readonly skillLevel: number;
    readonly breakLevel: number;
    readonly refineLevel: number;
    readonly maxHp: number;
    readonly attack: number;
    readonly goddesses: readonly {
        readonly type: number;
        readonly requiredVip: number;
        readonly unlocked: boolean;
        readonly skillId: number;
        readonly skin: number;
    }[];
    readonly training: readonly {
        readonly operation: Exclude<GoddessOperation, "RESET">;
        readonly costs: readonly GoddessTrainingCost[];
        readonly requiredLevel: number;
        readonly points: number;
        readonly targetPoints: number;
        readonly blocked: "VIP" | "LEVEL" | "MAX" | "";
    }[];
    readonly soulCount: number;
    readonly soulLimit: number;
    readonly soulHpPerPoint: number;
    readonly soulAttackPerPoint: number;
    readonly washLevel: number;
    readonly washMaxLevel: number;
    readonly resetCount: number;
    readonly washAttributes: readonly GoddessAttribute[];
    readonly nextWashAddAttributes: readonly GoddessAttribute[];
    readonly reset?: GoddessResetQuote;
    readonly equippedFashionId?: number;
}

/** 经统一账号通道核实角色的正式培养回执。 */
export interface GoddessTrainingReceipt {
    readonly requestId: string;
    readonly roleId: string;
    readonly assetRevision: number;
    readonly state: GoddessState;
    readonly actual?: unknown;
}

/** 派遣队伍合计需要满足的一组条件；零表示该维度不限。 */
export interface TavernDispatchRequirement {
    readonly minStar: number;
    readonly element: number;
    readonly profession: number;
}

/** 派遣奖励配置预览，实际到账由回执通知。 */
export interface TavernDispatchReward {
    readonly itemId: number;
    readonly quantity: number;
}

/** 当前角色持久任务，未派遣时完成时刻为零。 */
export interface TavernDispatchTask {
    readonly taskId: string;
    readonly configId: number;
    readonly stars: number;
    readonly durationSeconds: number;
    readonly pointCost: number;
    readonly heroLimit: number;
    readonly requirements: readonly TavernDispatchRequirement[];
    readonly rewards: readonly TavernDispatchReward[];
    readonly heroIds: readonly string[];
    readonly endsAt: number;
}

/** 酒馆快照使用服务端资产版本和上海自然日刷新时刻。 */
export interface TavernDispatchState {
    readonly roleId: string;
    readonly assetRevision: number;
    readonly adventurePoints: number;
    readonly adventurePointLimit: number;
    readonly freeRefreshes: number;
    readonly resetAt: number;
    readonly refreshItemId: number;
    readonly refreshGemCost: number;
    readonly tasks: readonly TavernDispatchTask[];
}

/** 持久派遣操作结果；领奖回执携带通用奖励通知供应用恢复展示。 */
export interface TavernDispatchReceipt {
    readonly requestId: string;
    readonly receiptId: string;
    readonly roleId: string;
    readonly assetRevision: number;
    readonly state: TavernDispatchState;
    readonly rewardNotice?: unknown;
}

/** 当前本会奖池的可用期、本人资格及已开格子。 */
export interface GuildWarChestState {
    readonly guildId: string;
    readonly roundStartSeconds: number;
    readonly expiresAtSeconds: number;
    readonly outcome: 0 | 1 | 2;
    readonly boxCount: number;
    readonly eligible: boolean;
    readonly claimed: boolean;
    readonly claims: readonly GuildWarChestClaim[];
}

/** 已领取的一个格子与服务端实际发放的物品。 */
export interface GuildWarChestClaim {
    readonly position: number;
    readonly roleId: string;
    readonly nickname: string;
    readonly itemId: number;
    readonly quantity: number;
}

/** 世界首领面板配置编号及待机英雄外观。 */
export interface GuildWorldBossProfile {
    readonly id: number;
    readonly templateId: number;
    readonly level: number;
    readonly star: number;
}

/** 世界首领独立阵容使用同一组位置与英雄实例字段。 */
export interface GuildWorldBossFormation {
    readonly version: number;
    readonly formationId: number;
    readonly slots: readonly { position: number; heroId: string }[];
}

/** 已保存的阵容以及用于重连核对的原请求编号。 */
export interface GuildWorldBossFormationSaved {
    readonly requestId: string;
    readonly formation: GuildWorldBossFormation;
}

/** 排名奖励预览，起止名次均包含在该档。 */
export interface GuildWorldBossRankReward {
    readonly fromRank: number;
    readonly toRank: number;
    readonly rewards: readonly { itemId: number; quantity: number }[];
}

/** 所在区服的首领场次，时间均为 Unix 秒。 */
export interface GuildWorldBossSchedule {
    /** 服务器当前的预告、挑战、掠夺或结算后阶段。 */
    readonly stage: GuildWorldBossStage;
    /** 当前阶段截止时间，休战阶段截止于次日零点。 */
    readonly nextStageTime: number;
    /** 区服达到活动开放日时为真，与角色会籍无关。 */
    readonly eligible: boolean;
    /** 首个活动日开始时间，零表示无可信开服时间或区服不可用。 */
    readonly eligibleAtSeconds: number;
}

/** 世界首领页面的个人快照，活动时间与主城查询使用同一套规则。 */
export interface GuildWorldBossState extends GuildWorldBossSchedule {
    readonly guildId: string;
    readonly roundStartSeconds: number;
    readonly roundEndSeconds: number;
    readonly boss: GuildWorldBossProfile;
    readonly usedChallenges: number;
    readonly maxChallenges: number;
    readonly challengeAvailableAtSeconds: number;
    readonly usedPlunders: number;
    readonly maxPlunders: number;
    readonly plunderAvailableAtSeconds: number;
    readonly points: number;
    readonly totalDamage: number;
    readonly formation: GuildWorldBossFormation;
    readonly guildRewards: readonly GuildWorldBossRankReward[];
    readonly personalRewards: readonly GuildWorldBossRankReward[];
    readonly hasNewRecord: boolean;
    readonly minHeroLevel: number;
}

/** 冻结活动日、公会与独立阵容版本，掠夺额外绑定目标角色。 */
export interface GuildWorldBossBattleCommand {
    readonly requestId: string;
    readonly guildId: string;
    readonly roundStartSeconds: number;
    readonly formationVersion: number;
    readonly targetRoleId?: string;
}

/** 原请求的冻结战报与本次得分，状态包含当前剩余资格。 */
export interface GuildWorldBossReceipt {
    readonly requestId: string;
    readonly roleId: string;
    readonly battleId: string;
    readonly damage: number;
    readonly addedPoints: number;
    readonly state: GuildWorldBossState;
    readonly replay: { readonly scenario: string; readonly outcome: "ATTACKER_WIN" | "DEFENDER_WIN" };
    readonly kind: "CHALLENGE" | "PLUNDER";
}

/** 当前活动日无可恢复战斗时省略回执。 */
export interface GuildWorldBossLast {
    readonly receipt?: GuildWorldBossReceipt;
}

/** 当前排名类型和排行行，当前玩家或公会未上榜时名次为零。 */
export interface GuildWorldBossRankEntry {
    readonly rank: number;
    readonly id: string;
    readonly name: string;
    readonly serverId: string;
    readonly points: number;
}

export interface GuildWorldBossRanking {
    readonly guildId: string;
    readonly roundStartSeconds: number;
    readonly kind: GuildWorldBossRankKind;
    readonly entries: readonly GuildWorldBossRankEntry[];
    readonly personal: GuildWorldBossRankEntry;
}

/** 掠夺对象的当前名次、公开资料及其最近一次挑战冻结的英雄阵容。 */
export interface GuildWorldBossOpponent {
    readonly roleId: string;
    readonly name: string;
    readonly serverId: string;
    readonly guildName: string;
    readonly rank: number;
    readonly points: number;
    readonly level?: number;
    readonly avatarId?: number;
    readonly frameId?: number;
    readonly power?: number;
    readonly lineup: readonly { position: number; templateId: number; level: number; star: number }[];
}

export interface GuildWorldBossOpponents {
    readonly guildId: string;
    readonly roundStartSeconds: number;
    readonly entries: readonly GuildWorldBossOpponent[];
}

/** 掠夺记录的积分变化以本人为视角，战报编号用于只读查询。 */
export interface GuildWorldBossHistoryEntry {
    readonly recordId: string;
    readonly opponentName: string;
    readonly madeAttack: boolean;
    readonly won: boolean;
    readonly pointsDelta: number;
    readonly foughtAtSeconds: number;
    readonly opponentRoleId?: string;
    readonly serverId?: string;
    readonly power?: number;
    readonly level?: number;
    readonly avatarId?: number;
    readonly frameId?: number;
}

export interface GuildWorldBossHistory {
    readonly guildId: string;
    readonly roundStartSeconds: number;
    readonly entries: readonly GuildWorldBossHistoryEntry[];
}

/** 公会科技单格。百分比增量和累计量为万分数，速度为原始整数。 */
export interface GuildTechnologyNode {
    readonly slot: number;
    readonly attributeId: number;
    readonly level: number;
    readonly increment: number;
    readonly total: number;
}

/** 公会科技一个职业当前阶、点亮进度、下一格报价及重置返还。 */
export interface GuildTechnologyBranch {
    readonly profession: number;
    readonly stage: number;
    readonly step: number;
    readonly nodes: readonly GuildTechnologyNode[];
    readonly next?: {
        readonly stage: number;
        readonly slot: number;
        readonly gold: number;
        readonly medals: number;
        readonly blocked: boolean;
    };
    readonly refundGold: number;
    readonly refundMedals: number;
}

/** 个人科技独立版本及四职业快照，权限状态和报价从服务器取得。 */
export interface GuildTechnologyState {
    readonly version: number;
    readonly member: boolean;
    readonly maxStage: number;
    readonly stageGap: number;
    readonly resetDiamonds: number;
    readonly branches: readonly GuildTechnologyBranch[];
}

/** 冻结原回执的版本与资产确认号，附带最新整树。 */
export interface GuildTechnologyReceipt {
    readonly requestId: string;
    readonly action: "upgrade" | "reset";
    readonly profession: number;
    readonly version: number;
    readonly assetRevision: number;
    readonly state: GuildTechnologyState;
}

/** 试炼模块接受的状态变更操作，由服务端校验当前难度、节点与请求版本。 */
export type TrialAction = "selectDifficulty" | "saveFormation" | "fight" | "claim" | "revive"
    | "dispatchAssist" | "selectAssist" | "cancelAssist";

/** 原难度档位、所需战力和难度窗口展示的整轮奖励。 */
export interface TrialDifficulty {
    readonly id: number;
    readonly minimumPower: number;
    readonly rewards: readonly DreamlandRewardAmount[];
    readonly combatReady: boolean;
}

/** 守方一个真实站位的头像数据与可恢复生命。 */
export interface TrialOpponentHero {
    readonly position: number;
    readonly templateId: number;
    readonly level: number;
    readonly star: number;
    readonly element: number;
    readonly hp: number;
    readonly maxHp: number;
}

/** 已冻结守方的身份、战力、阵型和英雄。 */
export interface TrialOpponent {
    readonly name: string;
    readonly power: number;
    readonly level: number;
    readonly avatarId: number;
    readonly formationId: number;
    readonly heroes: readonly TrialOpponentHero[];
}

/** 原地图节点、服务端可用状态及预览奖励。 */
export interface TrialNode {
    readonly node: number;
    readonly type: "battle" | "chest";
    readonly status: "locked" | "available" | "cleared" | "blocked";
    readonly displayLevel: number;
    readonly rewards: readonly DreamlandRewardAmount[];
    readonly opponent?: TrialOpponent;
}

/** 当日已参战英雄的持久生命值。 */
export interface TrialHeroHealth {
    readonly heroId: string;
    readonly hp: number;
    readonly maxHp: number;
}

/** 服务端冻结的最近一次挑战和原二进制战报数据。 */
export interface TrialBattle {
    readonly battleId: string;
    readonly node: number;
    readonly won: boolean;
    readonly replay: Readonly<Record<string, unknown>>;
}

/** 权威试炼快照。difficulty 为 0 时等待当天选择；resetAtSeconds 是上海次日零点。 */
export interface TrialState {
    readonly version: number;
    readonly minimumLevel: number;
    readonly resetAtSeconds: number;
    readonly difficulty: number;
    readonly maxDifficulty: number;
    readonly completedDifficulty: number;
    readonly currentNode: number;
    readonly reviveUsed: number;
    readonly reviveLimit: number;
    readonly reviveCost?: DreamlandRewardAmount;
    readonly formationId: number;
    readonly slots: readonly DreamlandSlot[];
    readonly nodes: readonly TrialNode[];
    readonly heroHealth: readonly TrialHeroHealth[];
    readonly todayRewards: readonly DreamlandRewardAmount[];
    readonly battle?: TrialBattle;
    readonly difficulties: readonly TrialDifficulty[];
}

/** 指令携带服务端版本及本次操作需要的选择，标识始终作为字符串传输。 */
export interface TrialCommand {
    readonly requestId: string;
    readonly expectedVersion: number;
    readonly action: TrialAction;
    readonly choice?: number;
    readonly formationId?: number;
    readonly slots?: readonly DreamlandSlot[];
    readonly targetId?: string;
    readonly heroIds?: readonly string[];
}

/** 已提交的原请求、角色资产版本和可安全重放的试炼状态。 */
export interface TrialSettlement {
    readonly requestId: string;
    readonly roleId: string;
    readonly assetRevision: number;
    readonly action: TrialAction;
    readonly state: TrialState;
    readonly actual?: unknown;
}

/** 试炼支援英雄的冻结属性摘要与当天已出战状态。 */
export interface TrialAssistHero {
    readonly roleId: string;
    readonly roleName: string;
    readonly heroId: string;
    readonly templateId: number;
    readonly level: number;
    readonly star: number;
    readonly power: number;
    readonly used: boolean;
}

/** 当日派遣上限、允许借用战力及三个列表。 */
export interface TrialAssistance {
    readonly version: number;
    readonly resetAtSeconds: number;
    readonly dispatched: readonly TrialAssistHero[];
    readonly selected: readonly TrialAssistHero[];
    readonly available: readonly TrialAssistHero[];
    readonly dispatchLimit: number;
    readonly maxAssistPower: number;
}

/** 原货位、单份价格和本周已购数量。 */
export interface TrialShopOffer {
    readonly id: number;
    readonly reward: DreamlandRewardAmount;
    readonly price: number;
    readonly purchaseLimit: number;
    readonly purchased: number;
}

/** 当周试炼之血货架及服务端确认的刷新时间。 */
export interface TrialShopState {
    readonly refreshAt: number;
    readonly offers: readonly TrialShopOffer[];
}

/** 客户端确认原货位、自然周期及份数。价格按服务端配置。 */
export interface TrialShopBuy {
    readonly requestId: string;
    readonly offerId: number;
    readonly count: number;
    readonly refreshAt: number;
}

/** 试炼商店成交回执，通用资产版本与实际发放来自同一事务。 */
export interface TrialShopReceipt {
    readonly requestId: string;
    readonly roleId: string;
    readonly assetRevision: number;
    readonly state: TrialShopState;
    readonly actual: unknown;
}

/** 只展示配置与待结算奖品，最终到账使用实际发奖回执。 */
export interface DreamlandRewardAmount {
    readonly itemId: number;
    readonly quantity: number;
}

/** 按位置保存的独立阵容格位。 */
export interface DreamlandSlot {
    readonly position: number;
    readonly heroId: string;
}

/** 一组可选或已生效的增益说明。 */
export interface DreamlandBuffData {
    readonly id: number;
    readonly name: string;
    readonly description: string;
}

/** 由服务器按原首通奖励配置返回一次性领奖资格。 */
export interface DreamlandMilestoneData {
    readonly id: number;
    readonly floor: number;
    readonly claimed: boolean;
    readonly rewards: readonly DreamlandRewardAmount[];
}

/** 可重放的末次战斗，战报的具体内容由统一战斗解析器校验。 */
export interface DreamlandBattleData {
    readonly battleId: string;
    readonly floor: number;
    readonly won: boolean;
    readonly replay: object;
}

/** 单个角色的完整梦境状态；截止与重置字段均为服务器 Unix 秒。 */
export interface DreamlandStateData {
    readonly version: number;
    readonly minimumLevel: number;
    readonly maxFloor: number;
    readonly startFloor: number;
    readonly currentFloor: number;
    readonly highestFloor: number;
    readonly todayHighestFloor: number;
    readonly todayRewardFloor: number;
    readonly challengeCount: number;
    readonly phase: DreamlandPhase;
    readonly deadlineSeconds: number;
    readonly resetAtSeconds: number;
    readonly activeBuffId: number;
    readonly buffs: readonly DreamlandBuffData[];
    readonly slots: readonly DreamlandSlot[];
    readonly formationId: number;
    readonly pendingRewards: readonly DreamlandRewardAmount[];
    readonly milestones: readonly DreamlandMilestoneData[];
    readonly battle?: DreamlandBattleData;
    readonly assistance?: DreamlandAssistHeroData;
}

/** 查询仅使用连接上当前角色，客户端不提交进度或标识。 */
export type DreamlandStateRequest = Record<string, never>;

/** 发出一条幂等操作，额外参数只允许出现在对应动作。 */
export interface DreamlandActRequest {
    readonly requestId: string;
    readonly expectedVersion: number;
    readonly action: DreamlandAction;
    readonly choice?: number;
    readonly formationId?: number;
    readonly slots?: readonly DreamlandSlot[];
    readonly targetId?: string;
}

/** 写操作的原始回执，角色与资产版本交给认证通道和奖励展示校验。 */
export interface DreamlandActData {
    readonly requestId: string;
    readonly roleId: string;
    readonly assetRevision: number;
    readonly action: DreamlandAction;
    readonly state: DreamlandStateData;
    readonly actual?: unknown;
}

/** 只读预估基于可保存的独立站位和本次玩家看到的梦境版本。 */
export interface DreamlandFormationPowerRequest {
    readonly requestId: string;
    readonly expectedVersion: number;
    readonly formationId: number;
    readonly slots: readonly DreamlandSlot[];
}

/** 回显请求号及同次服务器版本，只用于当前草稿展示。 */
export interface DreamlandFormationPowerData {
    readonly requestId: string;
    readonly version: number;
    readonly power: number;
}

/** 派遣当时的英雄镜像；不会成为借用角色的背包或英雄资产。 */
export interface DreamlandAssistHeroData {
    readonly roleId: string;
    readonly roleName: string;
    readonly heroId: string;
    readonly templateId: number;
    readonly level: number;
    readonly star: number;
    readonly power: number;
}

/** 同一自然日的派遣和借用状态；每天按服务器零点更新。 */
export interface DreamlandAssistanceData {
    readonly version: number;
    readonly resetAtSeconds: number;
    readonly canSelect: boolean;
    readonly maxAssistPower: number;
    readonly dispatched?: DreamlandAssistHeroData;
    readonly selected?: DreamlandAssistHeroData;
    readonly available: readonly DreamlandAssistHeroData[];
    readonly dispatchRewards: readonly DreamlandRewardAmount[];
}

/** 服务端排序后的行，零名次表示未上榜，零到达时间表示旧记录没有时间。 */
export interface DreamlandRankEntryData {
    readonly roleId: string;
    readonly name: string;
    readonly level: number;
    readonly headId: number;
    readonly headBorderId: number;
    readonly power: number;
    readonly floor: number;
    readonly rank: number;
    readonly achievedAtSeconds: number;
}

/** 当前区服排行榜以及下一次结算的奖励区间。 */
export interface DreamlandRankingData {
    readonly entries: readonly DreamlandRankEntryData[];
    readonly own: DreamlandRankEntryData;
    readonly rewardTiers: readonly Readonly<{
        minRank: number;
        maxRank: number;
        rewards: readonly DreamlandRewardAmount[];
    }>[];
    readonly resetAtSeconds: number;
}

/** 协议目录的可读说明，不存玩家数据。 */
export interface ProtocolDefinition {
    /** 与服务端 Frame.name 相同的协议标识。 */
    readonly name: ProtocolName;
    /** 负责处理的功能模块。 */
    readonly module: string;
    /** 人可读的业务含义，供控制台与维护使用。 */
    readonly description: string;
}
/** 仅列出真正已接通的消息，新增协议须同步 .proto、服务端和模块处理。 */
export const ProtocolDefinitions: readonly ProtocolDefinition[] = Object.freeze([
    { name: Protocol.CHAPTER_CHALLENGE, module: "主线", description: "持久挑战回执" },
    { name: Protocol.CHAPTER_CLAIM, module: "主线", description: "幂等结算回执" },
    { name: Protocol.CHAPTER_IDLE_ENCOUNTER, module: "主线", description: "挂机遇敌演出战报" },
    { name: Protocol.CHAPTER_IDLE_CLAIM, module: "主线", description: "挂机领取历史回执" },
    { name: Protocol.CHAPTER_IDLE_CLAIM_STATUS, module: "主线", description: "指定挂机领取结果查询" },
    { name: Protocol.CHAPTER_REPLAY, module: "主线", description: "恢复持久战报" },
    { name: Protocol.CHAPTER_MILESTONE_CLAIM, module: "主线", description: "领取通关里程碑" },
    { name: Protocol.CHAPTER_MILESTONE_STATUS, module: "主线", description: "恢复里程碑领取回执" },
    { name: Protocol.CHAPTER_FIRST_REWARD_CLAIM, module: "主线", description: "领取独立通关奖励" },
    { name: Protocol.CHAPTER_FIRST_REWARD_STATUS, module: "主线", description: "恢复独立通关奖励回执" },
    { name: Protocol.HERO_FRAGMENT_COMBINE, module: "背包", description: "精英碎片合成" },
    { name: Protocol.HERO_FRAGMENT_COMBINE_STATUS, module: "背包", description: "恢复精英碎片合成回执" },
    { name: Protocol.BATTLE_PREVIEW, module: "战斗", description: "当前阵容只读试战" },
    { name: Protocol.FORMATION_SAVE, module: "阵容", description: "主线阵容保存回执" },
    { name: Protocol.FORMATION_POWER, module: "阵容", description: "草稿队员战力预览" },
    { name: Protocol.HERO_SUMMON, module: "召唤", description: "召唤及积分兑换回执" },
    { name: Protocol.HERO_PRAYER_STATUS, module: "召唤", description: "查询祈愿权益、积点与商品信息" },
    { name: Protocol.HERO_PRAYER_DRAW, module: "召唤", description: "祈愿积点兑换指定属性英雄碎片" },
    { name: Protocol.HERO_NORMAL_SUMMON, module: "召唤", description: "普通单抽" },
    { name: Protocol.HERO_FIRST_SUMMON, module: "召唤", description: "普通免费首抽" },
    { name: Protocol.HERO_FIRST_SUMMON_STATUS, module: "召唤", description: "恢复普通首抽回执" },
    { name: Protocol.HERO_ADVICE_STATUS, module: "英雄", description: "查询主阵推荐评分与本服峰值" },
    { name: Protocol.HERO_PALACE_STATUS, module: "英雄殿堂", description: "查询原服榜单与本人奖励状态" },
    { name: Protocol.HERO_PALACE_WORSHIP, module: "英雄殿堂", description: "膜拜指定原服殿堂榜" },
    { name: Protocol.HERO_PALACE_CLAIM, module: "英雄殿堂", description: "领取原服上榜头像框券" },
    { name: Protocol.ASTROLABE_STATUS, module: "星盘", description: "查询星盘进度与主阵星级纪录" },
    { name: Protocol.ASTROLABE_DRAW_ELEMENT, module: "星盘", description: "抽取并激活未获得的元素" },
    { name: Protocol.ASTROLABE_ACTIVATE, module: "星盘", description: "集齐五元素后开启星盘" },
    { name: Protocol.ASTROLABE_LIGHT, module: "星盘", description: "点亮星盘节点" },
    { name: Protocol.ASTROLABE_RESET, module: "星盘", description: "重置节点并返还技能材料" },
    { name: Protocol.HERO_TALENT_LEARN, module: "英雄天赋", description: "领悟天赋" },
    { name: Protocol.HERO_TALENT_UPGRADE, module: "英雄天赋", description: "升级天赋" },
    { name: Protocol.HERO_TALENT_FORGET, module: "英雄天赋", description: "遗忘天赋并返还精灵魔力" },
    { name: Protocol.TALENT_SHOP_STATUS, module: "技能店", description: "查询技能店货架与刷新次数" },
    { name: Protocol.TALENT_SHOP_REFRESH, module: "技能店", description: "刷新技能店货架" },
    { name: Protocol.TALENT_SHOP_BUY, module: "技能店", description: "购买魔石" },
    { name: Protocol.VIDEO_HALL, module: "录像馆与分享", description: "查看本服已开放分类与最新公共录像" },
    { name: Protocol.VIDEO_PERSONAL, module: "录像馆与分享", description: "查询个人对战记录或收藏" },
    { name: Protocol.VIDEO_REPLAY, module: "录像馆与分享", description: "按列表条目或分享卡读取单场战报" },
    { name: Protocol.HERO_SHARE_DETAIL, module: "录像馆与分享", description: "查看分享时的英雄镜像" },
    { name: Protocol.VIDEO_KEEP, module: "录像馆与分享", description: "收藏可见录像" },
    { name: Protocol.VIDEO_UNKEEP, module: "录像馆与分享", description: "移除本人的录像收藏" },
    { name: Protocol.VIDEO_SHARE, module: "录像馆与分享", description: "分享录像到本服世界或公会频道" },
    { name: Protocol.HERO_SHARE, module: "录像馆与分享", description: "分享本人的英雄到本服世界或公会频道" },
    { name: Protocol.HERO_COMMENT_LIST, module: "英雄评价", description: "查询本服模板评论与个人互动状态" },
    { name: Protocol.HERO_COMMENT_LIKE_HERO, module: "英雄评价", description: "给本服英雄模板点赞" },
    { name: Protocol.HERO_COMMENT_POST, module: "英雄评价", description: "发表评价并刷新本服列表" },
    { name: Protocol.HERO_FASHION_STATE, module: "英雄皮肤", description: "查询有效皮肤及永久店状态" },
    { name: Protocol.HERO_FASHION_ACTIVATE, module: "英雄皮肤", description: "消耗激活券获得皮肤权益" },
    { name: Protocol.HERO_FASHION_EQUIP, module: "英雄皮肤", description: "穿戴或卸下实例皮肤" },
    { name: Protocol.HERO_FASHION_UPGRADE, module: "英雄皮肤", description: "强化永久皮肤" },
    { name: Protocol.HERO_FASHION_DECOMPOSE, module: "英雄皮肤", description: "分解未用皮肤券" },
    { name: Protocol.MAGIC_CUBE_STATE, module: "共鸣魔方", description: "查询供奉与共鸣槽" },
    { name: Protocol.MAGIC_CUBE_PLACE, module: "共鸣魔方", description: "放入共鸣英雄" },
    { name: Protocol.MAGIC_CUBE_REMOVE, module: "共鸣魔方", description: "取下共鸣英雄" },
    { name: Protocol.MAGIC_CUBE_UNLOCK, module: "共鸣魔方", description: "解锁下一槽" },
    { name: Protocol.MAGIC_CUBE_CLEAR_COOLDOWN, module: "共鸣魔方", description: "清除槽位冷却" },
    { name: Protocol.GODDESS_FASHION_STATE, module: "羁绊幻化", description: "查询激活、穿戴与任务进度" },
    { name: Protocol.GODDESS_FASHION_SMELT, module: "羁绊幻化", description: "熔炼羁绊之心获得灵力" },
    { name: Protocol.GODDESS_FASHION_ACTIVATE, module: "羁绊幻化", description: "激活幻化权益" },
    { name: Protocol.GODDESS_FASHION_CLAIM_TASK, module: "羁绊幻化", description: "领取首款幻化任务奖励" },
    { name: Protocol.GODDESS_FASHION_EQUIP, module: "羁绊幻化", description: "穿戴或卸下幻化外观" },
    { name: Protocol.TIME_TEMPLE_OVERVIEW, module: "时光神殿", description: "查询高星英雄及可用材料" },
    { name: Protocol.TIME_TEMPLE_ROLLBACK_PREVIEW, module: "时光神殿", description: "预览降星消耗与返还" },
    { name: Protocol.TIME_TEMPLE_ROLLBACK, module: "时光神殿", description: "原位回退到九星" },
    { name: Protocol.TIME_TEMPLE_SWITCH, module: "时光神殿", description: "消耗同模板五星材料原位置换" },
    { name: Protocol.DRAGON_STATUS, module: "圣龙", description: "查询圣龙、鉴定室与金币日商" },
    { name: Protocol.DRAGON_SHOP_BUY, module: "圣龙", description: "按日限购破损遗物" },
    { name: Protocol.DRAGON_LEVEL_UP, module: "圣龙", description: "升级或升阶圣龙" },
    { name: Protocol.DRAGON_ROOM_UPGRADE, module: "圣龙", description: "消耗五星英雄提升鉴定室" },
    { name: Protocol.DRAGON_IDENTIFY_START, module: "圣龙", description: "向指定鉴定位投入遗物" },
    { name: Protocol.DRAGON_IDENTIFY_SPEED, module: "圣龙", description: "批量加速并按报价补足消耗" },
    { name: Protocol.DRAGON_IDENTIFY_FINISH, module: "圣龙", description: "按槽序结算所有已完成遗物" },
    { name: Protocol.DRAGON_RELIC_EQUIP, module: "圣龙", description: "单槽穿戴替换或卸下" },
    { name: Protocol.DRAGON_RELIC_SWAP, module: "圣龙", description: "重排四个已穿戴槽位" },
    { name: Protocol.DRAGON_RELIC_UPGRADE, module: "圣龙", description: "背包或原位升星" },
    { name: Protocol.DRAGON_RELIC_DISMANTLE, module: "圣龙", description: "分解未穿戴圣物" },
    { name: Protocol.HERO_AWAKEN_SELECT, module: "英雄觉醒", description: "保存英雄觉醒属性方案" },
    { name: Protocol.HERO_COMMENT_VOTE, module: "英雄评价", description: "对单条评价点赞或点踩" },
    { name: Protocol.RUINS_STATE, module: "诸神遗迹", description: "查询章节进度和今日次数" },
    { name: Protocol.RUINS_CHALLENGE, module: "诸神遗迹", description: "挑战当前关卡并返回各波战报" },
    { name: Protocol.RUINS_BUY_COUNT, module: "诸神遗迹", description: "消耗钻石增加挑战次数" },
    { name: Protocol.RUINS_CLAIM_STAR_REWARD, module: "诸神遗迹", description: "领取章节星箱" },
    { name: Protocol.RUINS_SWEEP, module: "诸神遗迹", description: "扫荡已满星关卡" },
    { name: Protocol.RUINS_RANK, module: "诸神遗迹", description: "查询本服总星榜和本人名次" },
    { name: Protocol.HADES_INFO, module: "冥域魔都", description: "查询两域进度与共享扫荡次数" },
    { name: Protocol.HADES_CHALLENGE, module: "冥域魔都", description: "消耗门票挑战下一层" },
    { name: Protocol.HADES_SWEEP, module: "冥域魔都", description: "扫荡指定域已通关的全部层" },
    { name: Protocol.HADES_RANK, module: "冥域魔都", description: "查询指定域本服前百与本人名次" },
    { name: Protocol.FLOATING_INFO, module: "浮空岛", description: "查询阶段、次数与伤害" },
    { name: Protocol.FLOATING_CHALLENGE, module: "浮空岛", description: "挑战当前场次并领取即时奖励" },
    { name: Protocol.FLOATING_BUY_COUNT, module: "浮空岛", description: "按当前报价购买一次挑战机会" },
    { name: Protocol.FLOATING_RANK, module: "浮空岛", description: "查询本服前五十与本人名次" },
    { name: Protocol.TIME_TOWER_INFO, module: "时空魔塔", description: "查询赛季、层数、挑战心和评分" },
    { name: Protocol.TIME_TOWER_CHALLENGE, module: "时空魔塔", description: "挑战下一层并结算本关与跳关奖励" },
    { name: Protocol.TIME_TOWER_RANK, module: "时空魔塔", description: "查询本服前五十与本人名次" },
    { name: Protocol.SHELTER_STATE, module: "月神庇护所", description: "查询轮次、锁队、地图及本轮收益" },
    { name: Protocol.SHELTER_RANK, module: "月神庇护所", description: "查询本服前五十名和本人名次" },
    { name: Protocol.SHELTER_LOCK_TEAM, module: "月神庇护所", description: "锁定本轮出战队伍" },
    { name: Protocol.SHELTER_CHALLENGE, module: "月神庇护所", description: "单挑守军并保存双方续战状态" },
    { name: Protocol.SHELTER_FLIP_GRID, module: "月神庇护所", description: "翻开已解锁的事件格" },
    { name: Protocol.SHELTER_COLLECT_GRID, module: "月神庇护所", description: "领取已翻开格子的奖励或开箱" },
    { name: Protocol.SHELTER_NEXT_FLOOR, module: "月神庇护所", description: "清场后进入下一层" },
    { name: Protocol.SHELTER_USE_ITEM, module: "月神庇护所", description: "使用回血药、驱散药或召商券" },
    { name: Protocol.SHELTER_CLAIM_KILL_REWARD, module: "月神庇护所", description: "领取本轮击杀奖励" },
    { name: Protocol.SHELTER_SHOP_BUY, module: "月神庇护所", description: "购买本轮货架商品" },
    { name: Protocol.SHELTER_CHANGED, module: "月神庇护所", description: "提交后推送当前角色状态" },
    { name: Protocol.HERO_LEVEL_UPGRADE, module: "英雄", description: "普通英雄升级" },
    { name: Protocol.HERO_LEVEL_UPGRADE_STATUS, module: "英雄", description: "恢复普通升级回执" },
    { name: Protocol.HERO_STAGE_ADVANCE, module: "英雄", description: "强化英雄进阶" },
    { name: Protocol.HERO_STAGE_ADVANCE_STATUS, module: "英雄", description: "恢复强化进阶回执" },
    { name: Protocol.HERO_LOCK_SET, module: "英雄", description: "设置英雄锁定状态" },
    { name: Protocol.HERO_STAR_UPGRADE, module: "英雄", description: "提交升星素材与配方" },
    { name: Protocol.HERO_JEWEL_CHANGE, module: "英雄", description: "镶嵌、卸下或合成宝石" },
    { name: Protocol.HERO_GOD_EQUIPMENT_CHANGE, module: "英雄", description: "穿戴或卸下神装" },
    { name: Protocol.HERO_GOD_EQUIPMENT_DRAW, module: "英雄", description: "神装探宝" },
    { name: Protocol.HERO_ARTIFACT_CHANGE, module: "英雄", description: "圣器操作" },
    { name: Protocol.HERO_GOD_EQUIPMENT_SHOP_BUY, module: "英雄", description: "购买神装商店商品" },
    { name: Protocol.HERO_GOD_EQUIPMENT_WASH, module: "英雄", description: "洗炼神装生成候选" },
    { name: Protocol.HERO_GOD_EQUIPMENT_WASH_SAVE, module: "英雄", description: "保存神装候选词条" },
    { name: Protocol.HERO_GOD_EQUIPMENT_RECYCLE, module: "英雄", description: "回收未穿戴神装" },
    { name: Protocol.HERO_EQUIPMENT_CHANGE, module: "英雄", description: "普通装备穿脱与一键穿装回执" },
    { name: Protocol.MARKET_LIST, module: "商店", description: "普通市场当前货架及刷新次数" },
    { name: Protocol.MARKET_BUY, module: "商店", description: "购买当前货架商品" },
    { name: Protocol.MARKET_REFRESH, module: "商店", description: "刷新普通市场货架" },
    { name: Protocol.ALTAR_SACRIFICE, module: "祭坛", description: "批量遣散英雄并按实际删除人数计数" },
    { name: Protocol.ALTAR_REBORN, module: "祭坛", description: "使用重生之叶重生七星或八星英雄" },
    { name: Protocol.SECRET_SHOP_LIST, module: "福利", description: "查询秘境商城碎片目录" },
    { name: Protocol.SECRET_SHOP_BUY, module: "福利", description: "用彩虹灵石兑换英雄碎片" },
    { name: Protocol.ALTAR_SHOP_LIST, module: "祭坛", description: "查询祭坛货架和当前英雄保护名单" },
    { name: Protocol.ALTAR_SHOP_BUY, module: "祭坛", description: "兑换祭坛当前货架商品" },
    { name: Protocol.ALTAR_SHOP_REFRESH, module: "祭坛", description: "付费补货并重置该货架限购" },
    { name: Protocol.BLESSING_STATE, module: "祈福", description: "查询已开放的祈福盘及幸运进度" },
    { name: Protocol.BLESSING_REFRESH, module: "祈福", description: "刷新祈福盘并返回免费冷却" },
    { name: Protocol.BLESSING_DRAW, module: "祈福", description: "祈福并返回首抽落点及奖励回执" },
    { name: Protocol.BLESSING_LUCKY_CLAIM, module: "祈福", description: "领取幸运进度奖励" },
    { name: Protocol.BLESSING_SHOP_LIST, module: "祈福", description: "查询祈福商店货架与限购" },
    { name: Protocol.BLESSING_SHOP_BUY, module: "祈福", description: "兑换祈福商店货架商品" },
    { name: Protocol.BLESSING_SHOP_REFRESH, module: "祈福", description: "刷新祈福商店货架并重置限购" },
    { name: Protocol.BLACK_MARKET_LIST, module: "黑市", description: "查询页签货架、已购数量和自动刷新时间" },
    { name: Protocol.BLACK_MARKET_BUY, module: "黑市", description: "购买指定页签和货架的商品" },
    { name: Protocol.SMITH_PREVIEW, module: "铁匠铺", description: "预演一个部位的金币消耗和净产物" },
    { name: Protocol.SMITH_FORGE, module: "铁匠铺", description: "合成指定普通装备" },
    { name: Protocol.SMITH_FORGE_ALL, module: "铁匠铺", description: "确认同一资产版本的一键合成" },
    { name: Protocol.SMITH_SPIRIT_COMBINE, module: "铁匠铺", description: "按精灵实例和素材点数提交升阶" },
    { name: Protocol.SMITH_GOD_EQUIPMENT_UPGRADE, module: "铁匠铺", description: "提交同模板神装与选定的继承词条" },
    { name: Protocol.GUILD_LIST, module: "公会", description: "查询本区公会和成员状态" },
    { name: Protocol.GUILD_HISTORY, module: "公会", description: "读取当前公会的大厅历史" },
    { name: Protocol.GUILD_CHANGE, module: "公会", description: "创建、申请、审批或退出公会" },
    { name: Protocol.GUILD_UPDATED, module: "公会", description: "公会状态已提交更新" },
    { name: Protocol.GUILD_SHOP_LIST, module: "公会", description: "读取公会商店周报价" },
    { name: Protocol.GUILD_SHOP_BUY, module: "公会", description: "兑换公会商店物品" },
    { name: Protocol.GUILD_DONATION_INFO, module: "公会", description: "读取捐献档位和宝箱" },
    { name: Protocol.GUILD_DONATION_DONATE, module: "公会", description: "提交每日公会捐献" },
    { name: Protocol.GUILD_DONATION_CLAIM, module: "公会", description: "领取公会捐献宝箱" },
    { name: Protocol.GUILD_RANKING, module: "公会", description: "读取本服公会战力榜" },
    { name: Protocol.GUILD_TECHNOLOGY_INFO, module: "公会", description: "读取个人科技与下一格报价" },
    { name: Protocol.GUILD_TECHNOLOGY_UPGRADE, module: "公会", description: "按原价点亮下一格科技" },
    { name: Protocol.GUILD_TECHNOLOGY_RESET, module: "公会", description: "重置一项职业并退回累计材料" },
    { name: Protocol.GUILD_DUNGEON_INFO, module: "公会", description: "读取副本共享首领、个人次数与阵容" },
    { name: Protocol.GUILD_DUNGEON_FORMATION_SAVE, module: "公会", description: "保存公会副本独立阵容" },
    { name: Protocol.GUILD_DUNGEON_CHALLENGE, module: "公会", description: "挑战公会共享首领并结算" },
    { name: Protocol.GUILD_DUNGEON_LAST, module: "公会", description: "读取本人最近的公会副本战报" },
    { name: Protocol.GUILD_DUNGEON_RANKING, module: "公会", description: "读取本会当前首领伤害榜与本人名次" },
    { name: Protocol.GUILD_DUNGEON_BUY, module: "公会", description: "购买当日一次公会副本挑战" },
    { name: Protocol.GUILD_WAR_INFO, module: "公会", description: "读取当前公会战赛程、配对与本方路序" },
    { name: Protocol.GUILD_WAR_FORMATION_SAVE, module: "公会", description: "报名公会战道路并保存独立出战阵容" },
    { name: Protocol.GUILD_WAR_ORDER_ADJUST, module: "公会", description: "调整公会战成员的道路和出战顺序" },
    { name: Protocol.GUILD_WAR_HISTORY, module: "公会", description: "查看公会战路线和已完成场次" },
    { name: Protocol.GUILD_WAR_ROAD_ACTIVE, module: "公会", description: "查看公会战路线的双方候战队伍和当前对局" },
    { name: Protocol.GUILD_WAR_MEMBER_DETAIL, module: "公会", description: "查看本会已出战成员的冻结阵型和英雄" },
    { name: Protocol.GUILD_WAR_REPLAY, module: "公会", description: "读取公会战原始战报" },
    { name: Protocol.GUILD_WAR_REWARDS, module: "公会", description: "查看公会战共享宝箱" },
    { name: Protocol.GUILD_WAR_REWARD_CLAIM, module: "公会", description: "领取一个公会战宝箱" },
    { name: Protocol.GODDESS_INFO, module: "女神", description: "读取女神持有、共享进度及培养消耗" },
    { name: Protocol.GODDESS_TRAIN, module: "女神", description: "提交一次女神培养" },
    { name: Protocol.TAVERN_DISPATCH_LIST, module: "酒馆派遣", description: "读取派遣任务和刷新资格" },
    { name: Protocol.TAVERN_DISPATCH_REFRESH, module: "酒馆派遣", description: "刷新未派遣的任务" },
    { name: Protocol.TAVERN_DISPATCH_START, module: "酒馆派遣", description: "为指定任务派出英雄" },
    { name: Protocol.TAVERN_DISPATCH_CLAIM, module: "酒馆派遣", description: "领取已完成的派遣奖励" },
    { name: Protocol.GUILD_WORLD_BOSS_SCHEDULE, module: "公会", description: "读取世界首领活动阶段和开放时间" },
    { name: Protocol.GUILD_WORLD_BOSS_INFO, module: "公会", description: "读取世界首领阶段、资格、次数与阵容" },
    { name: Protocol.GUILD_WORLD_BOSS_FORMATION_SAVE, module: "公会", description: "保存世界首领独立阵容" },
    { name: Protocol.GUILD_WORLD_BOSS_CHALLENGE, module: "公会", description: "挑战世界首领并结算有效伤害" },
    { name: Protocol.GUILD_WORLD_BOSS_PLUNDER, module: "公会", description: "挑战跨公会对手并结算积分" },
    { name: Protocol.GUILD_WORLD_BOSS_LAST, module: "公会", description: "恢复当前活动日的最近回执" },
    { name: Protocol.GUILD_WORLD_BOSS_RANKING, module: "公会", description: "读取世界首领个人或公会排名" },
    { name: Protocol.GUILD_WORLD_BOSS_OPPONENTS, module: "公会", description: "读取世界首领掠夺候选" },
    { name: Protocol.GUILD_WORLD_BOSS_HISTORY, module: "公会", description: "读取本人的掠夺攻防记录" },
    { name: Protocol.GUILD_WORLD_BOSS_REPLAY, module: "公会", description: "读取本人参与的冻结战报" },
    { name: Protocol.QUEST_LIST, module: "任务", description: "读取每日任务和成就" },
    { name: Protocol.QUEST_CLAIM, module: "任务", description: "领取任务、成就或活跃奖励" },
    { name: Protocol.QUEST_CHANGED, module: "任务", description: "任务进度更新和新成就" },
    { name: Protocol.RANKING_OVERVIEW, module: "排行", description: "读取本服和跨服榜首" },
    { name: Protocol.RANKING_LIST, module: "排行", description: "读取榜单和自己的名次" },
    { name: Protocol.RANKING_LIKE, module: "排行", description: "点赞榜首并领取金币" },
    { name: Protocol.MAIL_LIST, module: "邮件", description: "读取邮件列表和状态" },
    { name: Protocol.MAIL_CHANGE, module: "邮件", description: "打开、领取或删除邮件" },
    { name: Protocol.MAIL_CHANGED, module: "邮件", description: "邮件箱状态已更新" },
    { name: Protocol.FRIEND_STATE, module: "好友", description: "读取好友、礼物、申请与黑名单" },
    { name: Protocol.FRIEND_SEARCH, module: "好友", description: "搜索并推荐好友" },
    { name: Protocol.FRIEND_CHANGE, module: "好友", description: "处理好友关系和赠领" },
    { name: Protocol.FRIEND_CHANGED, module: "好友", description: "好友状态已更新" },
    { name: Protocol.CHAT_OVERVIEW, module: "聊天", description: "读取频道提醒和最近私聊" },
    { name: Protocol.CHAT_HISTORY, module: "聊天", description: "读取频道或私聊记录" },
    { name: Protocol.CHAT_SEND, module: "聊天", description: "发送频道或私聊消息" },
    { name: Protocol.CHAT_READ, module: "聊天", description: "更新频道或私聊已读位置" },
    { name: Protocol.CHAT_CHANGED, module: "聊天", description: "可访问的聊天状态已更新" },
    { name: Protocol.VIP_CLAIM, module: "VIP", description: "领取当前档位的契约任务奖励" },
    { name: Protocol.CHAPTER_QUICK_BATTLE_INFO, module: "主线", description: "读取今日快速战斗次数与报价" },
    { name: Protocol.CHAPTER_QUICK_BATTLE_CLAIM, module: "主线", description: "确认报价并结算快速战斗" },
    { name: Protocol.DAILY_DUNGEON_LIST, module: "副本", description: "读取金币副本关卡资格和共享每日次数" },
    { name: Protocol.DAILY_DUNGEON_CHALLENGE, module: "副本", description: "金币副本挑战或清扫与结算回执" },
    { name: Protocol.EXPERIENCE_DUNGEON_LIST, module: "副本", description: "读取经验副本关卡资格和独立每日次数" },
    { name: Protocol.EXPERIENCE_DUNGEON_CHALLENGE, module: "副本", description: "经验副本挑战或扫荡与结算回执" },
    { name: Protocol.HERO_DUNGEON_LIST, module: "副本", description: "读取英雄副本关卡、碎片产物及每日次数" },
    { name: Protocol.HERO_DUNGEON_CHALLENGE, module: "副本", description: "英雄副本挑战或扫荡与结算回执" },
    { name: Protocol.FETTER_DUNGEON_LIST, module: "副本", description: "读取羁绊副本关卡、产物及每日次数" },
    { name: Protocol.FETTER_DUNGEON_CHALLENGE, module: "副本", description: "羁绊副本挑战或扫荡与结算回执" },
    { name: Protocol.SPIRIT_DUNGEON_LIST, module: "副本", description: "读取精灵副本关卡、产物及每日次数" },
    { name: Protocol.SPIRIT_DUNGEON_CHALLENGE, module: "副本", description: "精灵副本挑战或扫荡与结算回执" },
    { name: Protocol.TOWER_STATE, module: "幻境之塔", description: "读取专用阵容、通关、体力及扫荡状态" },
    { name: Protocol.PROPHET_STATE, module: "先知之树", description: "查询四池幸运值与待确认置换" },
    { name: Protocol.PROPHET_DRAW, module: "先知之树", description: "消耗先知球单抽" },
    { name: Protocol.PROPHET_SWAP_BEGIN, module: "先知之树", description: "付费锁定置换结果" },
    { name: Protocol.PROPHET_SWAP_RESOLVE, module: "先知之树", description: "确认或放弃指定置换" },
    { name: Protocol.TOWER_REPORTS, module: "幻境之塔", description: "查询指定层的最低战力和本人最近通关摘要" },
    { name: Protocol.TOWER_REPORT, module: "幻境之塔", description: "读取指定层和槽位的通关回放" },
    { name: Protocol.TOWER_FORMATION_SAVE, module: "幻境之塔", description: "保存专用阵容" },
    { name: Protocol.TOWER_CHALLENGE, module: "幻境之塔", description: "挑战下一层及结算" },
    { name: Protocol.TOWER_SWEEP, module: "幻境之塔", description: "扫荡已通关最高层" },
    { name: Protocol.TOWER_MILESTONE_CLAIM, module: "幻境之塔", description: "领取通关里程碑奖励" },
    { name: Protocol.DREAMLAND_STATE, module: "永恒梦境", description: "读取梦境挑战、阵容与可恢复战报" },
    { name: Protocol.DREAMLAND_ACT, module: "永恒梦境", description: "执行梦境挑战、增益、布阵或领取操作" },
    { name: Protocol.DREAMLAND_ASSISTANCE, module: "永恒梦境", description: "读取派遣和可用好友支援" },
    { name: Protocol.DREAMLAND_RANKING, module: "永恒梦境", description: "读取同服排行与奖励档" },
    { name: Protocol.DREAMLAND_FORMATION_POWER, module: "永恒梦境", description: "预估梦境布阵及好友助战的战力" },
    { name: Protocol.TRIAL_STATE, module: "勇者试炼", description: "读取当天难度、挑战和英雄生命" },
    { name: Protocol.TRIAL_ACT, module: "勇者试炼", description: "执行试炼挑战、宝箱、布阵或支援" },
    { name: Protocol.TRIAL_ASSISTANCE, module: "勇者试炼", description: "读取当天派遣和好友支援" },
    { name: Protocol.TRIAL_SHOP, module: "勇者试炼", description: "读取试炼之血兑换货架" },
    { name: Protocol.TRIAL_SHOP_BUY, module: "勇者试炼", description: "兑换试炼商品" },
    { name: Protocol.RAINBOW_STATE, module: "彩虹圣殿", description: "读取本服神位、竞技场资格与独立阵容" },
    { name: Protocol.RAINBOW_LINEUP_SAVE, module: "彩虹圣殿", description: "保存圣殿独立进攻阵容" },
    { name: Protocol.RAINBOW_CHALLENGE, module: "彩虹圣殿", description: "挑战配置守军并结算所选神位" },
    { name: Protocol.RAINBOW_HISTORY, module: "彩虹圣殿", description: "读取神位挑战胜场历史" },
    { name: Protocol.RAINBOW_REPLAY, module: "彩虹圣殿", description: "查看神位历史战报" },
    { name: Protocol.ARENA_STATE, module: "竞技场", description: "读取当前对手、积分、次数与战报列表" },
    { name: Protocol.ARENA_REFRESH, module: "竞技场", description: "刷新当前对手" },
    { name: Protocol.ARENA_CHALLENGE, module: "竞技场", description: "发起挑战并结算积分与奖励" },
    { name: Protocol.ARENA_REPLAY, module: "竞技场", description: "读取冻结战报" },
    { name: Protocol.ARENA_TICKET_BUY, module: "竞技场", description: "购买挑战门票" },
    { name: Protocol.ARENA_RANKING, module: "竞技场", description: "读取当前积分榜及个人名次" },
    { name: Protocol.ARENA_SEASON, module: "竞技场", description: "读取赛季、宝箱和名次奖励" },
    { name: Protocol.ARENA_CHEST_CLAIM, module: "竞技场", description: "领取赛季宝箱" },
    { name: Protocol.ARENA_LIKE, module: "竞技场", description: "给积分榜角色点赞" },
    { name: Protocol.ARENA_DEFENSE, module: "竞技场", description: "读取防守阵容" },
    { name: Protocol.ARENA_DEFENSE_SAVE, module: "竞技场", description: "保存专用防守阵容" },
    { name: Protocol.ARENA_SHOP, module: "竞技场", description: "读取竞技商店周限购目录" },
    { name: Protocol.ARENA_SHOP_BUY, module: "竞技场", description: "兑换竞技商店奖励" },
    { name: Protocol.GM_STATUS, module: "开发GM", description: "GM 开关" },
    { name: Protocol.GM_GRANT, module: "开发GM", description: "当前角色资产发放回执" },
    { name: Protocol.GM_TEMPLATE_MAIL, module: "开发GM", description: "为当前开发角色投递模板和传统验收邮件" },
    { name: Protocol.GM_LEVEL_SET, module: "开发GM", description: "设置当前角色等级" },
    { name: Protocol.GM_CHAPTER_SET, module: "开发GM", description: "设置主线挑战关卡" },
    { name: Protocol.GM_TIME_GET, module: "开发GM", description: "读取服务器时间" },
    { name: Protocol.GM_TIME_SET, module: "开发GM", description: "设置服务器时间" },
    { name: Protocol.SESSION_AUTHENTICATE, module: "会话", description: "连接鉴权确认" },
    { name: Protocol.SERVERS_LIST, module: "选服", description: "开放区服" },
    { name: Protocol.SESSION_LOGIN, module: "登录", description: "统一初始化角色和背包" },
    { name: Protocol.ROLE_NAME_RANDOM, module: "角色", description: "首次命名候选" },
    { name: Protocol.ROLE_NAME_SET, module: "角色", description: "保存首次名称" },
    { name: Protocol.ROLE_RENAME, module: "角色", description: "二次改名" },
    { name: Protocol.ROLE_IMAGE_CHANGE, module: "角色", description: "更换角色形象" },
    { name: Protocol.ROLE_IMAGES_LIST, module: "角色", description: "查看已解锁角色形象" },
    { name: Protocol.ROLE_TITLES_LIST, module: "角色", description: "查看已获得称号" },
    { name: Protocol.ROLE_DECORATIONS_LIST, module: "角色", description: "读取装饰资格" },
    { name: Protocol.ROLE_HEAD_CHANGE, module: "角色", description: "更换头像" },
    { name: Protocol.ROLE_BORDER_CHANGE, module: "角色", description: "佩戴头像框" },
    { name: Protocol.ROLE_BORDER_ACTIVATE, module: "角色", description: "激活头像框" },
    { name: Protocol.ROLE_PEERAGE_DISPLAY, module: "角色", description: "保存贵重标记展示状态" },
    { name: Protocol.ROLE_SET_LANGUAGE, module: "角色", description: "同步当前设备使用的角色语言" },
    { name: Protocol.ROLE_WELCOME_CLAIM, module: "角色", description: "领取新手赠礼" },
    { name: Protocol.COMMERCE_CATALOG, module: "充值", description: "查询当前报价及累计充值" },
    { name: Protocol.COMMERCE_ORDER_CREATE, module: "充值", description: "按目录版本生成订单" },
    { name: Protocol.COMMERCE_SANDBOX_CONFIRM, module: "充值", description: "确认沙盒支付结果" },
    { name: Protocol.COMMERCE_ORDER_SYNC, module: "充值", description: "续办并查询订单与持久回执" },
    { name: Protocol.COMMERCE_ORDER_FULFILLED, module: "充值", description: "提交后的发货回执" },
    { name: Protocol.COMMERCE_TRIGGER_GIFT_STATUS, module: "礼包", description: "查询有效的限时触发礼包" },
    { name: Protocol.COMMERCE_TRIGGER_GIFT_CHANGED, module: "礼包", description: "提交后的限时触发礼包状态" },
    { name: Protocol.COMMERCE_HERO_PASS_STATUS, module: "战令", description: "查询当前赛季、双轨奖励和任务" },
    { name: Protocol.COMMERCE_HERO_PASS_CLAIM_REWARD, module: "战令", description: "领取指定奖励或所有已解锁未领奖励" },
    { name: Protocol.COMMERCE_HERO_PASS_CLAIM_TASK, module: "战令", description: "手动领取已达标战令任务经验" },
    { name: Protocol.COMMERCE_HERO_PASS_BUY_LEVELS, module: "战令", description: "使用钻石购买指定数量的战令等级" },
    { name: Protocol.COMMERCE_HERO_PASS_CHANGED, module: "战令", description: "提交后同步当前英雄战令状态" },
    { name: Protocol.COMMERCE_ADVENTURE_DIARY_STATUS, module: "冒险日记", description: "查询当前轮次、任务和奖励" },
    { name: Protocol.COMMERCE_ADVENTURE_DIARY_CLAIM, module: "冒险日记", description: "领取指定任务、等级或累充奖励" },
    { name: Protocol.COMMERCE_ADVENTURE_DIARY_CHANGED, module: "冒险日记", description: "提交后同步当前冒险日记状态" },
    { name: Protocol.RETENTION_STATUS, module: "登录福利", description: "查询七日登录、月签到和双轨积天累充进度" },
    { name: Protocol.RETENTION_CLAIM, module: "登录福利", description: "领取指定周期、档位和签次的奖励" },
    { name: Protocol.RETENTION_CHANGED, module: "登录福利", description: "提交后同步当前角色的福利进度" },
    { name: Protocol.SEVEN_DAY_TARGET_STATUS, module: "七日目标", description: "查询本轮任务、巨惠和积分宝箱" },
    { name: Protocol.SEVEN_DAY_TARGET_CLAIM, module: "七日目标", description: "领取指定任务、巨惠或积分宝箱" },
    { name: Protocol.SEVEN_DAY_TARGET_CHANGED, module: "七日目标", description: "提交后同步当前角色的七日目标进度" },
    { name: Protocol.ONLINE_REWARD_STATUS, module: "在线奖励", description: "查询累计在线时长与各档领取状态" },
    { name: Protocol.ONLINE_REWARD_CLAIM, module: "在线奖励", description: "领取普通奖励或月卡二领奖励" },
    { name: Protocol.ONLINE_REWARD_CHANGED, module: "在线奖励", description: "月卡资格变更后同步在线奖励状态" },
    { name: Protocol.COMMERCE_FIRST_RECHARGE_STATUS, module: "充值", description: "查询超值首充状态" },
    { name: Protocol.COMMERCE_FIRST_RECHARGE_CLAIM, module: "充值", description: "批量领取同档已解锁日奖励" },
    { name: Protocol.COMMERCE_FIRST_RECHARGE_CHANGED, module: "充值", description: "提交后的超值首充变更" },
    { name: Protocol.GROWTH_GIFT_STATUS, module: "充值", description: "查询成长礼包与每日额外奖励" },
    { name: Protocol.GROWTH_GIFT_BUY, module: "充值", description: "消耗钻石购买成长礼包" },
    { name: Protocol.GROWTH_GIFT_DAILY_CLAIM, module: "充值", description: "领取至尊月卡成长礼包每日额外奖励" },
    { name: Protocol.COMMERCE_MONTH_CARD_STATUS, module: "充值", description: "查询双月卡进度与可领奖励" },
    { name: Protocol.COMMERCE_MONTH_CARD_CLAIM, module: "充值", description: "领取指定月卡累计未领奖励" },
    { name: Protocol.COMMERCE_MONTH_CARD_CHANGED, module: "充值", description: "提交后的月卡变更" },
    { name: Protocol.COMMERCE_PRIVILEGE_STATUS, module: "特权", description: "查询特权货架与持有状态" },
    { name: Protocol.COMMERCE_PRIVILEGE_BUY, module: "特权", description: "购买钻石特权" },
    { name: Protocol.COMMERCE_PRIVILEGE_CLAIM, module: "特权", description: "领取神装特权当日奖励" },
    { name: Protocol.COMMERCE_PRIVILEGE_CHANGED, module: "特权", description: "提交后的特权变更" },
    { name: Protocol.COMMERCE_FUND_STATUS, module: "基金", description: "查询两类基金状态" },
    { name: Protocol.COMMERCE_FUND_CLAIM, module: "基金", description: "领取成长档位或批领月度奖励" },
    { name: Protocol.COMMERCE_FUND_CHANGED, module: "基金", description: "提交后的基金变更" },
    { name: Protocol.BAG_CHOICE_USE, module: "背包", description: "使用自选箱" },
    { name: Protocol.BAG_RANDOM_BOX_USE, module: "背包", description: "使用随机箱" },
    { name: Protocol.COMMERCE_DAILY_PURCHASE_STATUS, module: "充值", description: "查询每日首充状态" },
    { name: Protocol.COMMERCE_DAILY_PURCHASE_CLAIM, module: "充值", description: "领取当天达标档位" },
    { name: Protocol.COMMERCE_DAILY_PURCHASE_CHANGED, module: "充值", description: "提交后的每日首充变更" },
    { name: Protocol.COMMERCE_PACKS_STATUS, module: "礼包", description: "查询日周月限购周期与余量" },
    { name: Protocol.COMMERCE_PACKS_CLAIM_FREE, module: "礼包", description: "领取当日免费礼盒" },
    { name: Protocol.COMMERCE_PACKS_CHANGED, module: "礼包", description: "提交后的礼包状态变更" },
    { name: Protocol.STATE_CHANGED, module: "资产", description: "提交后的角色与背包同步" },
    { name: Protocol.REWARD_GRANTED, module: "奖励", description: "已提交奖励的通用反馈" },
    { name: Protocol.SESSION_HEARTBEAT, module: "会话", description: "连接心跳" },
    { name: Protocol.SESSION_KICKED, module: "会话", description: "当前连接被替换" },
]);
