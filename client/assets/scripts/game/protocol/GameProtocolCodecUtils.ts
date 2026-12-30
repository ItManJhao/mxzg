/**
 * 游戏 Protobuf 信封与 DTO 编解码。协议名和 oneof 载荷在此配对。
 * 会话归属与资产快照由连接和应用校验，玩法规则由服务端负责。
 */
import { mxzg } from "./GameProtocol.generated";
import type { GameFrame } from "../../kernel/network/GlobalSocket";
import { Protocol } from "./Protocol";

export type { GameFrame } from "../../kernel/network/GlobalSocket";

/** WebSocket 握手约定及单帧字节上限。 */
export const GAME_SOCKET_PROTOCOL = "mxzg.protobuf.v2";
export const GAME_FRAME_LIMIT = 262144;

interface GeneratedFrame {
    verify(value: object): string | null;
    encode(value: object): { finish(): Uint8Array };
    decode(bytes: Uint8Array): object;
    toObject(value: object, options: object): Record<string, unknown>;
}

const Frame = (mxzg as unknown as { game: { Frame: GeneratedFrame } }).game.Frame;

/** 请求和成功回复各自对应的 oneof 字段。 */
const exchanges = new Map<string, readonly [request: string, response: string]>([
    [Protocol.CHAPTER_CHALLENGE, ["chapterChallenge", "chapterReceipt"]],
    [Protocol.CHAPTER_CLAIM, ["chapterBattleId", "chapterReceipt"]],
    [Protocol.CHAPTER_IDLE_ENCOUNTER, ["empty", "idleEncounter"]],
    [Protocol.CHAPTER_IDLE_CLAIM, ["chapterIdleClaim", "chapterIdleClaimReceipt"]],
    [Protocol.CHAPTER_IDLE_CLAIM_STATUS, ["chapterIdleClaimStatusRequest", "chapterIdleClaimStatus"]],
    [Protocol.CHAPTER_QUICK_BATTLE_INFO, ["empty", "chapterQuickBattleState"]],
    [Protocol.CHAPTER_QUICK_BATTLE_CLAIM, ["chapterQuickBattleClaim", "chapterQuickBattleReceipt"]],
    [Protocol.CHAPTER_REPLAY, ["chapterBattleId", "chapterReplay"]],
    [Protocol.CHAPTER_MILESTONE_CLAIM, ["chapterMilestoneClaim", "chapterMilestoneReceipt"]],
    [Protocol.CHAPTER_MILESTONE_STATUS, ["chapterMilestoneClaim", "chapterMilestoneStatus"]],
    [Protocol.CHAPTER_FIRST_REWARD_CLAIM, ["chapterFirstRewardRequest", "chapterFirstRewardReceipt"]],
    [Protocol.CHAPTER_FIRST_REWARD_STATUS, ["chapterFirstRewardRequest", "chapterFirstRewardStatus"]],
    [Protocol.HERO_FRAGMENT_COMBINE, ["heroFragmentCombineRequest", "heroFragmentCombineReceipt"]],
    [Protocol.HERO_FRAGMENT_COMBINE_STATUS, ["heroFragmentCombineStatusRequest", "heroFragmentCombineStatus"]],
    [Protocol.BATTLE_PREVIEW, ["battlePreview", "battlePreviewed"]],
    [Protocol.FORMATION_SAVE, ["formationSave", "formationSaved"]],
    [Protocol.FORMATION_POWER, ["formationPowerRequest", "formationPower"]],
    [Protocol.HERO_SUMMON, ["heroSummonRequest", "heroSummonReceipt"]],
    [Protocol.HERO_PRAYER_STATUS, ["empty", "heroPrayerStatusState"]],
    [Protocol.HERO_PRAYER_DRAW, ["heroPrayerDrawRequest", "heroPrayerDrawReceipt"]],
    [Protocol.HERO_NORMAL_SUMMON, ["heroFirstSummonRequest", "heroFirstSummonReceipt"]],
    [Protocol.HERO_FIRST_SUMMON, ["heroFirstSummonRequest", "heroFirstSummonReceipt"]],
    [Protocol.HERO_FIRST_SUMMON_STATUS, ["heroFirstSummonRequest", "heroFirstSummonStatus"]],
    [Protocol.HERO_ADVICE_STATUS, ["empty", "heroAdviceStatusState"]],
    [Protocol.HERO_PALACE_STATUS, ["empty", "heroPalaceState"]],
    [Protocol.HERO_PALACE_WORSHIP, ["heroPalaceWorshipRequest", "heroPalaceReceipt"]],
    [Protocol.HERO_PALACE_CLAIM, ["heroPalaceClaimRequest", "heroPalaceReceipt"]],
    [Protocol.ASTROLABE_STATUS, ["empty", "astrolabeState"]],
    [Protocol.ASTROLABE_DRAW_ELEMENT, ["astrolabeDrawElementRequest", "astrolabeActionReceipt"]],
    [Protocol.ASTROLABE_ACTIVATE, ["astrolabeActivateRequest", "astrolabeActionReceipt"]],
    [Protocol.ASTROLABE_LIGHT, ["astrolabeLightRequest", "astrolabeActionReceipt"]],
    [Protocol.ASTROLABE_RESET, ["astrolabeResetRequest", "astrolabeActionReceipt"]],
    [Protocol.HERO_TALENT_LEARN, ["heroTalentLearnRequest", "heroTalentReceipt"]],
    [Protocol.HERO_TALENT_UPGRADE, ["heroTalentUpgradeRequest", "heroTalentReceipt"]],
    [Protocol.HERO_TALENT_FORGET, ["heroTalentForgetRequest", "heroTalentReceipt"]],
    [Protocol.TALENT_SHOP_STATUS, ["empty", "talentShopState"]],
    [Protocol.TALENT_SHOP_REFRESH, ["talentShopRefreshRequest", "talentShopReceipt"]],
    [Protocol.TALENT_SHOP_BUY, ["talentShopBuyRequest", "talentShopReceipt"]],
    [Protocol.VIDEO_HALL, ["videoHallRequest", "videoHallState"]],
    [Protocol.VIDEO_PERSONAL, ["videoPersonalRequest", "videoPersonalState"]],
    [Protocol.VIDEO_REPLAY, ["videoReplayRequest", "videoReplayState"]],
    [Protocol.HERO_SHARE_DETAIL, ["heroShareDetailRequest", "heroShareDetailState"]],
    [Protocol.VIDEO_KEEP, ["videoKeepRequest", "videoShareReceipt"]],
    [Protocol.VIDEO_UNKEEP, ["videoUnkeepRequest", "videoShareReceipt"]],
    [Protocol.VIDEO_SHARE, ["videoShareRequest", "videoShareReceipt"]],
    [Protocol.HERO_SHARE, ["heroShareRequest", "videoShareReceipt"]],
    [Protocol.HERO_COMMENT_LIST, ["heroCommentListRequest", "heroCommentListState"]],
    [Protocol.HERO_COMMENT_LIKE_HERO, ["heroCommentLikeHeroRequest", "heroCommentLikeHeroReceipt"]],
    [Protocol.HERO_COMMENT_POST, ["heroCommentPostRequest", "heroCommentPostReceipt"]],
    [Protocol.HERO_FASHION_STATE, ["empty", "heroFashionState"]],
    [Protocol.HERO_FASHION_ACTIVATE, ["heroFashionActivateRequest", "heroFashionReceipt"]],
    [Protocol.HERO_FASHION_EQUIP, ["heroFashionEquipRequest", "heroFashionReceipt"]],
    [Protocol.HERO_FASHION_UPGRADE, ["heroFashionUpgradeRequest", "heroFashionReceipt"]],
    [Protocol.HERO_FASHION_DECOMPOSE, ["heroFashionDecomposeRequest", "heroFashionReceipt"]],
    [Protocol.MAGIC_CUBE_STATE, ["empty", "magicCubeState"]],
    [Protocol.MAGIC_CUBE_PLACE, ["magicCubePlaceRequest", "magicCubeReceipt"]],
    [Protocol.MAGIC_CUBE_REMOVE, ["magicCubeRemoveRequest", "magicCubeReceipt"]],
    [Protocol.MAGIC_CUBE_UNLOCK, ["magicCubeUnlockRequest", "magicCubeReceipt"]],
    [Protocol.MAGIC_CUBE_CLEAR_COOLDOWN, ["magicCubeClearCooldownRequest", "magicCubeReceipt"]],
    [Protocol.GODDESS_FASHION_STATE, ["empty", "goddessFashionState"]],
    [Protocol.GODDESS_FASHION_SMELT, ["goddessFashionSmeltRequest", "goddessFashionReceipt"]],
    [Protocol.GODDESS_FASHION_ACTIVATE, ["goddessFashionActivateRequest", "goddessFashionReceipt"]],
    [Protocol.GODDESS_FASHION_CLAIM_TASK, ["goddessFashionClaimTaskRequest", "goddessFashionReceipt"]],
    [Protocol.GODDESS_FASHION_EQUIP, ["goddessFashionEquipRequest", "goddessFashionReceipt"]],
    [Protocol.TIME_TEMPLE_OVERVIEW, ["empty", "timeTempleOverview"]],
    [Protocol.TIME_TEMPLE_ROLLBACK_PREVIEW, ["timeTemplePreviewRequest", "timeTemplePreview"]],
    [Protocol.TIME_TEMPLE_ROLLBACK, ["timeTempleRequest", "timeTempleReceipt"]],
    [Protocol.TIME_TEMPLE_SWITCH, ["timeTempleRequest", "timeTempleReceipt"]],
    [Protocol.DRAGON_STATUS, ["empty", "dragonState"]],
    [Protocol.DRAGON_SHOP_BUY, ["dragonShopBuyRequest", "dragonReceipt"]],
    [Protocol.DRAGON_LEVEL_UP, ["dragonLevelUpRequest", "dragonReceipt"]],
    [Protocol.DRAGON_ROOM_UPGRADE, ["dragonRoomUpgradeRequest", "dragonReceipt"]],
    [Protocol.DRAGON_IDENTIFY_START, ["dragonIdentifyStartRequest", "dragonReceipt"]],
    [Protocol.DRAGON_IDENTIFY_SPEED, ["dragonIdentifySpeedRequest", "dragonReceipt"]],
    [Protocol.DRAGON_IDENTIFY_FINISH, ["dragonIdentifyFinishRequest", "dragonReceipt"]],
    [Protocol.DRAGON_RELIC_EQUIP, ["dragonRelicEquipRequest", "dragonReceipt"]],
    [Protocol.DRAGON_RELIC_SWAP, ["dragonRelicSwapRequest", "dragonReceipt"]],
    [Protocol.DRAGON_RELIC_UPGRADE, ["dragonRelicUpgradeRequest", "dragonReceipt"]],
    [Protocol.DRAGON_RELIC_DISMANTLE, ["dragonRelicDismantleRequest", "dragonReceipt"]],
    [Protocol.HERO_AWAKEN_SELECT, ["heroAwakenSelectRequest", "heroAwakenSelectReceipt"]],
    [Protocol.HERO_COMMENT_VOTE, ["heroCommentVoteRequest", "heroCommentVoteReceipt"]],
    [Protocol.RUINS_STATE, ["godRelicStateRequest", "godRelicState"]],
    [Protocol.RUINS_CHALLENGE, ["godRelicChallengeRequest", "godRelicChallengeReceipt"]],
    [Protocol.RUINS_BUY_COUNT, ["godRelicBuyCountRequest", "godRelicBuyCountReceipt"]],
    [Protocol.RUINS_CLAIM_STAR_REWARD, ["godRelicClaimStarRewardRequest", "godRelicClaimStarRewardReceipt"]],
    [Protocol.RUINS_SWEEP, ["godRelicSweepRequest", "godRelicSweepReceipt"]],
    [Protocol.RUINS_RANK, ["godRelicRankRequest", "godRelicRankState"]],
    [Protocol.HADES_INFO, ["empty", "hadesState"]],
    [Protocol.HADES_CHALLENGE, ["hadesChallengeRequest", "hadesChallengeReceipt"]],
    [Protocol.HADES_SWEEP, ["hadesSweepRequest", "hadesSweepReceipt"]],
    [Protocol.HADES_RANK, ["hadesRankRequest", "hadesRankState"]],
    [Protocol.FLOATING_INFO, ["empty", "floatingIslandsState"]],
    [Protocol.FLOATING_CHALLENGE, ["floatingIslandsChallengeRequest", "floatingIslandsChallengeReceipt"]],
    [Protocol.FLOATING_BUY_COUNT, ["floatingIslandsBuyCountRequest", "floatingIslandsBuyCountReceipt"]],
    [Protocol.FLOATING_RANK, ["floatingIslandsRankRequest", "floatingIslandsRankState"]],
    [Protocol.TIME_TOWER_INFO, ["empty", "timeTowerState"]],
    [Protocol.TIME_TOWER_CHALLENGE, ["timeTowerChallengeRequest", "timeTowerChallengeReceipt"]],
    [Protocol.TIME_TOWER_RANK, ["timeTowerRankRequest", "timeTowerRankState"]],
    [Protocol.SHELTER_STATE, ["empty", "shelterState"]],
    [Protocol.SHELTER_RANK, ["empty", "shelterRankState"]],
    [Protocol.SHELTER_LOCK_TEAM, ["shelterLockTeamRequest", "shelterActionReceipt"]],
    [Protocol.SHELTER_CHALLENGE, ["shelterChallengeRequest", "shelterActionReceipt"]],
    [Protocol.SHELTER_FLIP_GRID, ["shelterFlipGridRequest", "shelterActionReceipt"]],
    [Protocol.SHELTER_COLLECT_GRID, ["shelterCollectGridRequest", "shelterActionReceipt"]],
    [Protocol.SHELTER_NEXT_FLOOR, ["shelterNextFloorRequest", "shelterActionReceipt"]],
    [Protocol.SHELTER_USE_ITEM, ["shelterUseItemRequest", "shelterActionReceipt"]],
    [Protocol.SHELTER_CLAIM_KILL_REWARD, ["shelterClaimKillRewardRequest", "shelterActionReceipt"]],
    [Protocol.SHELTER_SHOP_BUY, ["shelterShopBuyRequest", "shelterActionReceipt"]],
    [Protocol.HERO_LEVEL_UPGRADE, ["heroLevelUpgradeRequest", "heroLevelUpgradeReceipt"]],
    [Protocol.HERO_LEVEL_UPGRADE_STATUS, ["heroLevelUpgradeStatusRequest", "heroLevelUpgradeStatus"]],
    [Protocol.HERO_STAGE_ADVANCE, ["heroStageAdvanceRequest", "heroStageAdvanceReceipt"]],
    [Protocol.HERO_STAGE_ADVANCE_STATUS, ["heroStageAdvanceStatusRequest", "heroStageAdvanceStatus"]],
    [Protocol.HERO_LOCK_SET, ["heroLockSetRequest", "heroLockSetReceipt"]],
    [Protocol.HERO_STAR_UPGRADE, ["heroStarUpgradeRequest", "heroStarUpgradeReceipt"]],
    [Protocol.HERO_JEWEL_CHANGE, ["heroJewelChangeRequest", "heroJewelChangeReceipt"]],
    [Protocol.HERO_GOD_EQUIPMENT_CHANGE, ["heroGodEquipmentChangeRequest", "heroGodEquipmentChangeReceipt"]],
    [Protocol.HERO_GOD_EQUIPMENT_DRAW, ["heroGodEquipmentDrawRequest", "heroGodEquipmentDrawReceipt"]],
    [Protocol.HERO_ARTIFACT_CHANGE, ["heroArtifactChangeRequest", "heroArtifactChangeReceipt"]],
    [Protocol.HERO_GOD_EQUIPMENT_SHOP_BUY, ["godEquipmentShopBuyRequest", "godEquipmentShopBuyReceipt"]],
    [Protocol.HERO_GOD_EQUIPMENT_WASH, ["godEquipmentWashRequest", "godEquipmentWashReceipt"]],
    [Protocol.HERO_GOD_EQUIPMENT_WASH_SAVE, ["godEquipmentWashSaveRequest", "godEquipmentWashSaveReceipt"]],
    [Protocol.HERO_GOD_EQUIPMENT_RECYCLE, ["godEquipmentRecycleRequest", "godEquipmentRecycleReceipt"]],
    [Protocol.HERO_EQUIPMENT_CHANGE, ["heroEquipmentChangeRequest", "heroEquipmentChangeReceipt"]],
    [Protocol.SECRET_SHOP_LIST, ["empty", "secretShopState"]],
    [Protocol.SECRET_SHOP_BUY, ["secretShopBuyRequest", "secretShopBuyReceipt"]],
    [Protocol.GROWTH_GIFT_STATUS, ["empty", "growthGiftState"]],
    [Protocol.GROWTH_GIFT_BUY, ["growthGiftBuyRequest", "growthGiftBuyReceipt"]],
    [Protocol.GROWTH_GIFT_DAILY_CLAIM, ["growthGiftDailyClaimRequest", "growthGiftDailyClaimReceipt"]],
    [Protocol.MARKET_LIST, ["empty", "marketState"]],
    [Protocol.MARKET_BUY, ["marketBuyRequest", "marketReceipt"]],
    [Protocol.MARKET_REFRESH, ["marketRefreshRequest", "marketReceipt"]],
    [Protocol.ALTAR_SACRIFICE, ["altarSacrificeRequest", "altarSacrificeReceipt"]],
    [Protocol.ALTAR_REBORN, ["altarRebornRequest", "altarRebornReceipt"]],
    [Protocol.ALTAR_SHOP_LIST, ["empty", "altarShopState"]],
    [Protocol.ALTAR_SHOP_BUY, ["altarShopBuyRequest", "altarShopReceipt"]],
    [Protocol.ALTAR_SHOP_REFRESH, ["altarShopRefreshRequest", "altarShopReceipt"]],
    [Protocol.BLESSING_STATE, ["empty", "blessingState"]],
    [Protocol.BLESSING_REFRESH, ["blessingRefreshRequest", "blessingPoolReceipt"]],
    [Protocol.BLESSING_DRAW, ["blessingDrawRequest", "blessingPoolReceipt"]],
    [Protocol.BLESSING_LUCKY_CLAIM, ["blessingLuckyClaimRequest", "blessingPoolReceipt"]],
    [Protocol.BLESSING_SHOP_LIST, ["empty", "blessingShopState"]],
    [Protocol.BLESSING_SHOP_BUY, ["blessingShopBuyRequest", "blessingShopReceipt"]],
    [Protocol.BLESSING_SHOP_REFRESH, ["blessingShopRefreshRequest", "blessingShopReceipt"]],
    [Protocol.BLACK_MARKET_LIST, ["blackMarketListRequest", "blackMarketState"]],
    [Protocol.BLACK_MARKET_BUY, ["blackMarketBuyRequest", "blackMarketReceipt"]],
    [Protocol.SMITH_PREVIEW, ["smithPreviewRequest", "smithPreview"]],
    [Protocol.SMITH_FORGE, ["smithForgeRequest", "smithReceipt"]],
    [Protocol.SMITH_FORGE_ALL, ["smithForgeAllRequest", "smithReceipt"]],
    [Protocol.SMITH_SPIRIT_COMBINE, ["smithSpiritCombineRequest", "smithSpiritCombineReceipt"]],
    [Protocol.SMITH_GOD_EQUIPMENT_UPGRADE, ["smithGodEquipmentUpgradeRequest", "smithGodEquipmentUpgradeReceipt"]],
    [Protocol.GUILD_LIST, ["guildListRequest", "guildState"]],
    [Protocol.GUILD_CHANGE, ["guildChangeRequest", "guildState"]],
    [Protocol.GUILD_HISTORY, ["empty", "guildHistoryState"]],
    [Protocol.GUILD_SHOP_LIST, ["empty", "guildShopState"]],
    [Protocol.GUILD_SHOP_BUY, ["guildShopBuyRequest", "guildShopState"]],
    [Protocol.GUILD_DONATION_INFO, ["empty", "guildDonationState"]],
    [Protocol.GUILD_DONATION_DONATE, ["guildDonationRequest", "guildDonationState"]],
    [Protocol.GUILD_DONATION_CLAIM, ["guildDonationRequest", "guildDonationState"]],
    [Protocol.GUILD_RANKING, ["empty", "guildRankingState"]],
    [Protocol.GUILD_TECHNOLOGY_INFO, ["empty", "guildTechnologyState"]],
    [Protocol.GUILD_TECHNOLOGY_UPGRADE, ["guildTechnologyCommand", "guildTechnologyReceipt"]],
    [Protocol.GUILD_TECHNOLOGY_RESET, ["guildTechnologyCommand", "guildTechnologyReceipt"]],
    [Protocol.GUILD_DUNGEON_INFO, ["empty", "guildDungeonState"]],
    [Protocol.GUILD_DUNGEON_FORMATION_SAVE, ["formationSave", "guildDungeonFormationSaved"]],
    [Protocol.GUILD_DUNGEON_CHALLENGE, ["guildDungeonChallenge", "guildDungeonReceipt"]],
    [Protocol.GUILD_DUNGEON_LAST, ["empty", "guildDungeonLast"]],
    [Protocol.GUILD_DUNGEON_RANKING, ["empty", "guildDungeonDamageRanking"]],
    [Protocol.GUILD_DUNGEON_BUY, ["guildDungeonPurchase", "guildDungeonPurchaseReceipt"]],
    [Protocol.GUILD_WAR_INFO, ["empty", "guildWarState"]],
    [Protocol.GUILD_WAR_FORMATION_SAVE, ["guildWarFormationCommand", "guildWarWriteReceipt"]],
    [Protocol.GUILD_WAR_ORDER_ADJUST, ["guildWarOrderCommand", "guildWarWriteReceipt"]],
    [Protocol.GUILD_WAR_HISTORY, ["guildWarHistoryQuery", "guildWarBattleResults"]],
    [Protocol.GUILD_WAR_ROAD_ACTIVE, ["guildWarHistoryQuery", "guildWarActiveRoad"]],
    [Protocol.GUILD_WAR_MEMBER_DETAIL, ["guildWarMemberQuery", "guildWarMemberDetail"]],
    [Protocol.GUILD_WAR_REPLAY, ["guildWarReplayQuery", "guildWarReplay"]],
    [Protocol.GUILD_WAR_REWARDS, ["empty", "guildWarChestState"]],
    [Protocol.GUILD_WAR_REWARD_CLAIM, ["guildWarChestCommand", "guildWarChestReceipt"]],
    [Protocol.GODDESS_INFO, ["empty", "goddessState"]],
    [Protocol.GODDESS_TRAIN, ["goddessTrainingCommand", "goddessTrainingReceipt"]],
    [Protocol.TAVERN_DISPATCH_LIST, ["empty", "tavernDispatchState"]],
    [Protocol.TAVERN_DISPATCH_REFRESH, ["tavernDispatchRefresh", "tavernDispatchReceipt"]],
    [Protocol.TAVERN_DISPATCH_START, ["tavernDispatchStart", "tavernDispatchReceipt"]],
    [Protocol.TAVERN_DISPATCH_CLAIM, ["tavernDispatchClaim", "tavernDispatchReceipt"]],
    [Protocol.GUILD_WORLD_BOSS_SCHEDULE, ["empty", "guildWorldBossSchedule"]],
    [Protocol.GUILD_WORLD_BOSS_INFO, ["empty", "guildWorldBossState"]],
    [Protocol.GUILD_WORLD_BOSS_FORMATION_SAVE, ["formationSave", "guildWorldBossFormationSaved"]],
    [Protocol.GUILD_WORLD_BOSS_CHALLENGE, ["guildWorldBossBattleCommand", "guildWorldBossReceipt"]],
    [Protocol.GUILD_WORLD_BOSS_PLUNDER, ["guildWorldBossBattleCommand", "guildWorldBossReceipt"]],
    [Protocol.GUILD_WORLD_BOSS_LAST, ["empty", "guildWorldBossLast"]],
    [Protocol.GUILD_WORLD_BOSS_RANKING, ["guildWorldBossRankQuery", "guildWorldBossRanking"]],
    [Protocol.GUILD_WORLD_BOSS_OPPONENTS, ["empty", "guildWorldBossOpponents"]],
    [Protocol.GUILD_WORLD_BOSS_HISTORY, ["empty", "guildWorldBossHistory"]],
    [Protocol.GUILD_WORLD_BOSS_REPLAY, ["guildWorldBossReplayQuery", "arenaReplay"]],
    [Protocol.QUEST_LIST, ["empty", "questSnapshot"]],
    [Protocol.QUEST_CLAIM, ["questClaimRequest", "questClaimReceipt"]],
    [Protocol.RANKING_OVERVIEW, ["empty", "rankingOverview"]],
    [Protocol.RANKING_LIST, ["rankingListRequest", "rankingDetail"]],
    [Protocol.RANKING_LIKE, ["rankingLikeRequest", "rankingLikeReceipt"]],
    [Protocol.MAIL_LIST, ["empty", "mailboxState"]],
    [Protocol.MAIL_CHANGE, ["mailCommand", "mailboxReceipt"]],
    [Protocol.FRIEND_STATE, ["empty", "friendState"]],
    [Protocol.FRIEND_SEARCH, ["friendSearchRequest", "friendSearchResult"]],
    [Protocol.FRIEND_CHANGE, ["friendChangeRequest", "friendChangeResult"]],
    [Protocol.CHAT_OVERVIEW, ["empty", "chatOverview"]],
    [Protocol.CHAT_HISTORY, ["chatHistoryRequest", "chatHistory"]],
    [Protocol.CHAT_SEND, ["chatSendRequest", "chatSendResult"]],
    [Protocol.CHAT_READ, ["chatReadRequest", "chatHistory"]],
    [Protocol.VIP_CLAIM, ["vipClaimRequest", "vipClaimReceipt"]],
    [Protocol.DAILY_DUNGEON_LIST, ["empty", "dailyDungeonState"]],
    [Protocol.DAILY_DUNGEON_CHALLENGE, ["dailyDungeonChallengeRequest", "dailyDungeonReceipt"]],
    [Protocol.EXPERIENCE_DUNGEON_LIST, ["empty", "dailyDungeonState"]],
    [Protocol.EXPERIENCE_DUNGEON_CHALLENGE, ["dailyDungeonChallengeRequest", "dailyDungeonReceipt"]],
    [Protocol.HERO_DUNGEON_LIST, ["empty", "dailyDungeonState"]],
    [Protocol.HERO_DUNGEON_CHALLENGE, ["dailyDungeonChallengeRequest", "dailyDungeonReceipt"]],
    [Protocol.FETTER_DUNGEON_LIST, ["empty", "dailyDungeonState"]],
    [Protocol.FETTER_DUNGEON_CHALLENGE, ["dailyDungeonChallengeRequest", "dailyDungeonReceipt"]],
    [Protocol.SPIRIT_DUNGEON_LIST, ["empty", "dailyDungeonState"]],
    [Protocol.SPIRIT_DUNGEON_CHALLENGE, ["dailyDungeonChallengeRequest", "dailyDungeonReceipt"]],
    [Protocol.PROPHET_STATE, ["empty", "prophetState"]],
    [Protocol.PROPHET_DRAW, ["prophetDrawRequest", "prophetReceipt"]],
    [Protocol.PROPHET_SWAP_BEGIN, ["prophetSwapBeginRequest", "prophetReceipt"]],
    [Protocol.PROPHET_SWAP_RESOLVE, ["prophetSwapResolveRequest", "prophetReceipt"]],
    [Protocol.TOWER_STATE, ["empty", "towerState"]],
    [Protocol.TOWER_FORMATION_SAVE, ["towerFormationSave", "towerState"]],
    [Protocol.TOWER_CHALLENGE, ["towerRequest", "towerSettlement"]],
    [Protocol.TOWER_REPORTS, ["towerReportListRequest", "towerReportListState"]],
    [Protocol.TOWER_REPORT, ["towerReportReplayRequest", "towerReportReplayState"]],
    [Protocol.TOWER_SWEEP, ["towerRequest", "towerSettlement"]],
    [Protocol.TOWER_MILESTONE_CLAIM, ["towerRequest", "towerSettlement"]],
    [Protocol.DREAMLAND_STATE, ["empty", "dreamlandState"]],
    [Protocol.DREAMLAND_ACT, ["dreamlandCommand", "dreamlandSettlement"]],
    [Protocol.DREAMLAND_ASSISTANCE, ["empty", "dreamlandAssistance"]],
    [Protocol.DREAMLAND_RANKING, ["empty", "dreamlandRanking"]],
    [Protocol.DREAMLAND_FORMATION_POWER, ["dreamlandFormationPowerRequest", "dreamlandFormationPower"]],
    [Protocol.TRIAL_STATE, ["empty", "trialState"]],
    [Protocol.TRIAL_ACT, ["trialCommand", "trialSettlement"]],
    [Protocol.TRIAL_ASSISTANCE, ["empty", "trialAssistance"]],
    [Protocol.TRIAL_SHOP, ["empty", "trialShopState"]],
    [Protocol.TRIAL_SHOP_BUY, ["trialShopBuy", "trialShopReceipt"]],
    [Protocol.RAINBOW_STATE, ["empty", "rainbowState"]],
    [Protocol.RAINBOW_LINEUP_SAVE, ["formationSave", "rainbowLineupSaved"]],
    [Protocol.RAINBOW_CHALLENGE, ["rainbowChallengeRequest", "rainbowChallengeResponse"]],
    [Protocol.RAINBOW_HISTORY, ["rainbowHistoryRequest", "rainbowHistory"]],
    [Protocol.RAINBOW_REPLAY, ["rainbowReplayRequest", "arenaReplay"]],
    [Protocol.ARENA_STATE, ["empty", "arenaState"]],
    [Protocol.ARENA_REFRESH, ["empty", "arenaState"]],
    [Protocol.ARENA_CHALLENGE, ["arenaChallengeRequest", "arenaSettlement"]],
    [Protocol.ARENA_REPLAY, ["arenaReplayRequest", "arenaReplay"]],
    [Protocol.ARENA_TICKET_BUY, ["arenaTicketBuyRequest", "arenaTicketPurchase"]],
    [Protocol.ARENA_RANKING, ["empty", "arenaRanking"]],
    [Protocol.ARENA_SEASON, ["empty", "arenaSeason"]],
    [Protocol.ARENA_CHEST_CLAIM, ["arenaChestRequest", "arenaChestReceipt"]],
    [Protocol.ARENA_LIKE, ["arenaLikeRequest", "arenaLikeReceipt"]],
    [Protocol.ARENA_DEFENSE, ["empty", "arenaDefense"]],
    [Protocol.ARENA_DEFENSE_SAVE, ["arenaDefenseSave", "arenaDefenseSaved"]],
    [Protocol.ARENA_SHOP, ["empty", "arenaShopState"]],
    [Protocol.ARENA_SHOP_BUY, ["arenaShopBuy", "arenaShopReceipt"]],
    [Protocol.GM_STATUS, ["empty", "gmStatus"]],
    [Protocol.GM_GRANT, ["gmGrant", "gmResult"]],
    [Protocol.GM_TEMPLATE_MAIL, ["gmTemplateMailRequest", "gmTemplateMailReceipt"]],
    [Protocol.GM_LEVEL_SET, ["gmSetRoleLevel", "gmSetRoleLevel"]],
    [Protocol.GM_CHAPTER_SET, ["gmSetChapter", "gmSetChapter"]],
    [Protocol.GM_TIME_GET, ["empty", "gmTime"]],
    [Protocol.GM_TIME_SET, ["gmSetTime", "gmTime"]],
    [Protocol.SERVERS_LIST, ["empty", "servers"]],
    [Protocol.SESSION_LOGIN, ["login", "accepted"]],
    [Protocol.ROLE_NAME_RANDOM, ["empty", "roleName"]],
    [Protocol.ROLE_NAME_SET, ["roleName", "empty"]],
    [Protocol.ROLE_RENAME, ["roleRename", "empty"]],
    [Protocol.ROLE_IMAGE_CHANGE, ["roleImageChange", "empty"]],
    [Protocol.ROLE_IMAGES_LIST, ["empty", "roleImages"]],
    [Protocol.ROLE_TITLES_LIST, ["empty", "roleTitles"]],
    [Protocol.ROLE_DECORATIONS_LIST, ["empty", "roleDecorations"]],
    [Protocol.ROLE_HEAD_CHANGE, ["roleDecorationId", "roleDecorations"]],
    [Protocol.ROLE_BORDER_CHANGE, ["roleDecorationId", "roleDecorations"]],
    [Protocol.ROLE_BORDER_ACTIVATE, ["roleDecorationId", "roleDecorations"]],
    [Protocol.ROLE_PEERAGE_DISPLAY, ["rolePeerageDisplay", "roleDecorations"]],
    [Protocol.ROLE_SET_LANGUAGE, ["roleSetLanguage", "roleLanguageSet"]],
    [Protocol.ROLE_WELCOME_CLAIM, ["empty", "rewardNotice"]],
    [Protocol.COMMERCE_CATALOG, ["empty", "commerceCatalog"]],
    [Protocol.COMMERCE_ORDER_CREATE, ["commerceOrderCreateRequest", "commerceOrderCreated"]],
    [Protocol.COMMERCE_SANDBOX_CONFIRM, ["commerceSandboxConfirmRequest", "commerceSandboxConfirmed"]],
    [Protocol.COMMERCE_ORDER_SYNC, ["commerceOrderSyncRequest", "commerceOrdersSynced"]],
    [Protocol.COMMERCE_TRIGGER_GIFT_STATUS, ["empty", "triggerGiftStatus"]],
    [Protocol.COMMERCE_HERO_PASS_STATUS, ["empty", "heroPassStatus"]],
    [Protocol.COMMERCE_HERO_PASS_CLAIM_REWARD, ["heroPassClaimRewardRequest", "heroPassClaimRewardReceipt"]],
    [Protocol.COMMERCE_HERO_PASS_CLAIM_TASK, ["heroPassClaimTaskRequest", "heroPassClaimTaskReceipt"]],
    [Protocol.COMMERCE_HERO_PASS_BUY_LEVELS, ["heroPassBuyLevelsRequest", "heroPassBuyLevelsReceipt"]],
    [Protocol.COMMERCE_ADVENTURE_DIARY_STATUS, ["empty", "adventureDiaryStatus"]],
    [Protocol.COMMERCE_ADVENTURE_DIARY_CLAIM, ["adventureDiaryClaimRequest", "adventureDiaryClaimReceipt"]],
    [Protocol.RETENTION_STATUS, ["empty", "retentionStatusState"]],
    [Protocol.RETENTION_CLAIM, ["retentionClaimRequest", "retentionClaimReceipt"]],
    [Protocol.SEVEN_DAY_TARGET_STATUS, ["empty", "sevenDayTargetStatusState"]],
    [Protocol.SEVEN_DAY_TARGET_CLAIM, ["sevenDayTargetClaimRequest", "sevenDayTargetClaimReceipt"]],
    [Protocol.ONLINE_REWARD_STATUS, ["empty", "onlineRewardStatusState"]],
    [Protocol.ONLINE_REWARD_CLAIM, ["onlineRewardClaimRequest", "onlineRewardClaimReceipt"]],
    [Protocol.COMMERCE_FIRST_RECHARGE_STATUS, ["empty", "firstRechargeState"]],
    [Protocol.COMMERCE_FIRST_RECHARGE_CLAIM, ["firstRechargeClaimRequest", "firstRechargeClaimReceipt"]],
    [Protocol.COMMERCE_MONTH_CARD_STATUS, ["empty", "monthCardStatus"]],
    [Protocol.COMMERCE_MONTH_CARD_CLAIM, ["monthCardClaimRequest", "monthCardClaimReceipt"]],
    [Protocol.COMMERCE_PRIVILEGE_STATUS, ["empty", "privilegeShopStatus"]],
    [Protocol.COMMERCE_PRIVILEGE_BUY, ["privilegeShopBuyRequest", "privilegeShopReceipt"]],
    [Protocol.COMMERCE_PRIVILEGE_CLAIM, ["privilegeShopClaimRequest", "privilegeShopReceipt"]],
    [Protocol.COMMERCE_FUND_STATUS, ["empty", "fundStatus"]],
    [Protocol.COMMERCE_FUND_CLAIM, ["fundClaimRequest", "fundClaimReceipt"]],
    [Protocol.BAG_CHOICE_USE, ["bagChoiceUseRequest", "bagChoiceUseReceipt"]],
    [Protocol.COMMERCE_DAILY_PURCHASE_STATUS, ["empty", "dailyPurchaseStatus"]],
    [Protocol.COMMERCE_DAILY_PURCHASE_CLAIM, ["dailyPurchaseClaimRequest", "dailyPurchaseReceipt"]],
    [Protocol.COMMERCE_PACKS_STATUS, ["packsStatusRequest", "packsStatus"]],
    [Protocol.COMMERCE_PACKS_CLAIM_FREE, ["packsClaimFreeRequest", "packsFreeReceipt"]],
    [Protocol.BAG_RANDOM_BOX_USE, ["bagRandomBoxUseRequest", "bagRandomBoxUseReceipt"]],
    [Protocol.SESSION_AUTHENTICATE, ["authenticate", "accepted"]],
    [Protocol.SESSION_HEARTBEAT, ["empty", "heartbeat"]],
]);

/** 服务端单向通知的 oneof 字段。 */
const events = new Map<string, string>([
    [Protocol.QUEST_CHANGED, "questChanged"],
    [Protocol.STATE_CHANGED, "snapshot"],
    [Protocol.REWARD_GRANTED, "rewardNotice"],
    [Protocol.COMMERCE_ORDER_FULFILLED, "commerceOrderFulfilled"],
    [Protocol.COMMERCE_TRIGGER_GIFT_CHANGED, "triggerGiftChanged"],
    [Protocol.COMMERCE_HERO_PASS_CHANGED, "heroPassChanged"],
    [Protocol.COMMERCE_ADVENTURE_DIARY_CHANGED, "adventureDiaryChanged"],
    [Protocol.RETENTION_CHANGED, "retentionStatusState"],
    [Protocol.SEVEN_DAY_TARGET_CHANGED, "sevenDayTargetStatusState"],
    [Protocol.ONLINE_REWARD_CHANGED, "onlineRewardStatusState"],
    [Protocol.SHELTER_CHANGED, "shelterState"],
    [Protocol.COMMERCE_FIRST_RECHARGE_CHANGED, "empty"],
    [Protocol.COMMERCE_MONTH_CARD_CHANGED, "empty"],
    [Protocol.COMMERCE_PRIVILEGE_CHANGED, "empty"],
    [Protocol.COMMERCE_FUND_CHANGED, "empty"],
    [Protocol.COMMERCE_DAILY_PURCHASE_CHANGED, "dailyPurchaseChanged"],
    [Protocol.COMMERCE_PACKS_CHANGED, "packsChanged"],
    [Protocol.SESSION_KICKED, "kicked"],
    [Protocol.GUILD_UPDATED, "empty"],
    [Protocol.MAIL_CHANGED, "empty"],
    [Protocol.FRIEND_CHANGED, "empty"],
    [Protocol.CHAT_CHANGED, "empty"],
]);

export class GameProtocolCodecUtils {
    private constructor() { }

    /** 编码已登记的消息并校验 Protobuf 结构，返回独立的发送缓冲区。 */
    public static encodeGameFrame(frame: GameFrame): ArrayBuffer {
        const payload = GameProtocolCodecUtils.payloadName(frame);
        const { version, kind, name, id, connectionId, ok, error, body } = frame;
        if (payload ? !body || typeof body !== "object" || Array.isArray(body) : body != null) {
            throw new Error("协议载荷不匹配");
        }
        const message: Record<string, unknown> = { version, kind, name, id, connectionId, ok, error };
        if (payload) {
            message[payload] = body;
        }
        GameProtocolCodecUtils.requireSafeIntegers(message);
        GameProtocolCodecUtils.verify(message);
        const bytes = Frame.encode(message).finish();
        if (bytes.byteLength > GAME_FRAME_LIMIT) {
            throw new Error("协议帧超限");
        }
        return Uint8Array.from(bytes).buffer;
    }

    /** 解码非空、未超限的二进制帧，拒绝非法字段及错误的 oneof 组合。 */
    public static decodeGameFrame(raw: unknown): GameFrame {
        const bytes = raw instanceof ArrayBuffer ? new Uint8Array(raw)
            : raw instanceof Uint8Array ? raw : null;
        if (!bytes || !bytes.byteLength || bytes.byteLength > GAME_FRAME_LIMIT) {
            throw new Error("协议帧无效");
        }
        const decoded = Frame.decode(bytes);
        GameProtocolCodecUtils.verify(decoded);
        const { payload, ...value } = Frame.toObject(decoded, { longs: Number, arrays: true, oneofs: true });
        const frame = value as unknown as GameFrame;
        const expected = GameProtocolCodecUtils.payloadName(frame);
        if (payload !== expected) {
            throw new Error("协议载荷不匹配");
        }
        GameProtocolCodecUtils.requireSafeIntegers(value);
        frame.body = expected ? value[expected] : null;
        if (expected) {
            delete value[expected];
        }
        return frame;
    }

    /** 按已登记的方向选择载荷，失败回复只携带错误。 */
    private static payloadName(frame: GameFrame): string | undefined {
        if (frame.version !== 1) {
            throw new Error("协议版本无效");
        }
        const route = exchanges.get(frame.name);
        switch (frame.kind) {
            case "request":
                GameProtocolCodecUtils.requireNoStatus(frame);
                if (route) {
                    return route[0];
                }
                break;
            case "event":
                GameProtocolCodecUtils.requireNoStatus(frame);
                if (events.has(frame.name)) {
                    return events.get(frame.name);
                }
                break;
            case "response":
                if (route) {
                    if (typeof frame.ok !== "boolean" || (frame.ok ? frame.error !== undefined : frame.error == null)) {
                        throw new Error("协议回复状态无效");
                    }
                    return frame.ok ? route[1] : undefined;
                }
                break;
            default:
                throw new Error("协议消息方向无效");
        }
        throw new Error("不支持的消息载荷");
    }

    /** ok 和 error 只属于回复信封。 */
    private static requireNoStatus(frame: GameFrame): void {
        if (frame.ok !== undefined || frame.error !== undefined) {
            throw new Error("协议回复状态无效");
        }
    }

    /** 生成代码负责字段类型、必填项与 oneof 互斥。 */
    private static verify(message: object): void {
        const error = Frame.verify(message);
        if (error) {
            throw new Error("协议编码字段无效：" + error);
        }
    }

    /** 现有 DTO 使用 number 表示线上的整数，无法精确表示时拒绝；字符串实例 ID 原样保留。 */
    private static requireSafeIntegers(value: unknown): void {
        if (typeof value === "number" && !Number.isSafeInteger(value)) {
            throw new Error("协议整数超出安全范围");
        }
        if (value && typeof value === "object") {
            for (const child of Object.values(value)) {
                GameProtocolCodecUtils.requireSafeIntegers(child);
            }
        }
    }
}
