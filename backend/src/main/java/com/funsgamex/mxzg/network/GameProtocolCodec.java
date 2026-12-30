/**
 * Protobuf 信封适配：唯一外部输入为二进制，使用生成协议类解析和构造，不接收 JSON 文本。
 * JsonNode 仅承接已有业务字段校验及记录投影，不在网络上传输；库存、英雄与角色均有明确消息类型。
 */
package com.funsgamex.mxzg.network;

import com.funsgamex.mxzg.protocol.GameProtocol;
import com.google.protobuf.*;
import java.util.*;
import tools.jackson.databind.*;
import tools.jackson.databind.node.*;

public final class GameProtocolCodec {
    /** 消息字节上限；连接层和编解码层共同限制。 */
    public static final int FRAME_LIMIT = 262144;
    /** WebSocket 握手协议名，防止新版二进制客户端误连旧 JSON 进程。 */
    public static final String SUBPROTOCOL = "mxzg.protobuf.v2";
    /** 只用于将已有业务记录转换为内存字段树，不解析网络 JSON。 */
    private static final ObjectMapper MAPPER = new ObjectMapper();
    /** oneof 载荷名，由唯一 .proto 定义约束。 */
    private static final Set<String> PAYLOADS = Set.of(
        "authenticate", "accepted", "snapshot", "inventory", "heartbeat", "kicked", "empty", "login", "servers",
        "gmGrant", "gmResult", "gmStatus", "gmSetRoleLevel", "gmSetChapter", "gmSetTime", "gmTime",
        "roleSetLanguage", "roleLanguageSet", "gmTemplateMailRequest", "gmTemplateMailReceipt",
        "formationSave", "formationSaved", "formationPowerRequest", "formationPower", "battlePreview", "battlePreviewed",
        "chapterChallenge", "chapterBattleId", "chapterReceipt", "chapterReplay", "idleEncounter",
        "chapterIdleClaim", "chapterIdleClaimStatusRequest", "chapterIdleClaimReceipt", "chapterIdleClaimStatus",
        "rewardNotice", "chapterMilestoneClaim", "chapterMilestoneReceipt", "chapterMilestoneStatus",
        "heroFirstSummonRequest", "heroFirstSummonReceipt", "heroFirstSummonStatus",
        "chapterFirstRewardRequest", "chapterFirstRewardReceipt", "chapterFirstRewardStatus",
        "heroFragmentCombineRequest", "heroFragmentCombineStatusRequest", "heroFragmentCombineReceipt", "heroFragmentCombineStatus",
        "heroAdviceStatusState",
        "heroPalaceState", "heroPalaceWorshipRequest", "heroPalaceClaimRequest", "heroPalaceReceipt",
        "astrolabeState", "astrolabeDrawElementRequest", "astrolabeActivateRequest", "astrolabeLightRequest",
        "astrolabeResetRequest", "astrolabeActionReceipt",
        "heroTalentLearnRequest", "heroTalentUpgradeRequest", "heroTalentForgetRequest", "heroTalentReceipt",
        "talentShopState", "talentShopRefreshRequest", "talentShopBuyRequest", "talentShopReceipt",
        "videoHallRequest", "videoHallState", "videoPersonalRequest", "videoPersonalState",
        "videoReplayRequest", "videoReplayState", "heroShareDetailRequest", "heroShareDetailState",
        "videoKeepRequest", "videoUnkeepRequest", "videoShareRequest", "heroShareRequest", "videoShareReceipt",
        "heroCommentListRequest", "heroCommentListState",
        "heroCommentLikeHeroRequest", "heroCommentLikeHeroReceipt",
        "heroCommentPostRequest", "heroCommentPostReceipt",
        "heroFashionState", "heroFashionActivateRequest", "heroFashionEquipRequest",
        "heroFashionUpgradeRequest", "heroFashionDecomposeRequest", "heroFashionReceipt",
        "magicCubeState", "magicCubePlaceRequest", "magicCubeRemoveRequest",
        "magicCubeUnlockRequest", "magicCubeClearCooldownRequest", "magicCubeReceipt",
        "goddessFashionState", "goddessFashionSmeltRequest", "goddessFashionActivateRequest",
        "goddessFashionClaimTaskRequest", "goddessFashionEquipRequest", "goddessFashionReceipt",
        "hadesState", "hadesChallengeRequest", "hadesChallengeReceipt", "hadesSweepRequest",
        "hadesSweepReceipt", "hadesRankRequest", "hadesRankState",
        "floatingIslandsState", "floatingIslandsChallengeRequest", "floatingIslandsChallengeReceipt",
        "floatingIslandsBuyCountRequest", "floatingIslandsBuyCountReceipt",
        "floatingIslandsRankRequest", "floatingIslandsRankState",
        "timeTowerState", "timeTowerChallengeRequest", "timeTowerChallengeReceipt",
        "timeTowerRankRequest", "timeTowerRankState",
        "timeTempleOverview", "timeTemplePreviewRequest", "timeTemplePreview",
        "timeTempleRequest", "timeTempleReceipt",
        "dragonState", "dragonReceipt",
        "dragonShopBuyRequest",
        "dragonLevelUpRequest",
        "dragonRoomUpgradeRequest",
        "dragonIdentifyStartRequest",
        "dragonIdentifySpeedRequest",
        "dragonIdentifyFinishRequest",
        "dragonRelicEquipRequest",
        "dragonRelicSwapRequest",
        "dragonRelicUpgradeRequest",
        "dragonRelicDismantleRequest",
        "heroAwakenSelectRequest", "heroAwakenSelectReceipt",
        "heroCommentVoteRequest", "heroCommentVoteReceipt",
        "godRelicStateRequest", "godRelicState",
        "godRelicChallengeRequest", "godRelicChallengeReceipt",
        "godRelicBuyCountRequest", "godRelicBuyCountReceipt",
        "godRelicClaimStarRewardRequest", "godRelicClaimStarRewardReceipt",
        "godRelicSweepRequest", "godRelicSweepReceipt",
        "godRelicRankRequest", "godRelicRankState",
        "shelterState", "shelterRankState", "shelterLockTeamRequest", "shelterChallengeRequest",
        "shelterFlipGridRequest", "shelterCollectGridRequest", "shelterNextFloorRequest", "shelterUseItemRequest",
        "shelterClaimKillRewardRequest", "shelterShopBuyRequest", "shelterActionReceipt",
        "heroPrayerStatusState", "heroPrayerDrawRequest", "heroPrayerDrawReceipt",
        "secretShopState", "secretShopBuyRequest", "secretShopBuyReceipt",
        "growthGiftState", "growthGiftBuyRequest", "growthGiftBuyReceipt",
        "growthGiftDailyClaimRequest", "growthGiftDailyClaimReceipt",
        "heroLevelUpgradeRequest", "heroLevelUpgradeStatusRequest", "heroLevelUpgradeReceipt", "heroLevelUpgradeStatus",
        "heroStageAdvanceRequest", "heroStageAdvanceStatusRequest", "heroStageAdvanceReceipt", "heroStageAdvanceStatus",
        "heroLockSetRequest", "heroLockSetReceipt",
        "heroStarUpgradeRequest", "heroStarUpgradeReceipt",
        "heroJewelChangeRequest", "heroJewelChangeReceipt",
        "heroGodEquipmentChangeRequest", "heroGodEquipmentChangeReceipt",
        "heroGodEquipmentDrawRequest", "heroGodEquipmentDrawReceipt",
        "godEquipmentWashRequest", "godEquipmentWashReceipt",
        "godEquipmentWashSaveRequest", "godEquipmentWashSaveReceipt",
        "godEquipmentRecycleRequest", "godEquipmentRecycleReceipt",
        "heroArtifactChangeRequest", "heroArtifactChangeReceipt",
        "godEquipmentShopBuyRequest", "godEquipmentShopBuyReceipt",
        "roleName", "roleImageChange", "roleRename", "roleTitles", "roleImages", "heroSummonRequest", "heroSummonReceipt",
        "roleDecorations", "roleDecorationId", "rolePeerageDisplay",
        "heroEquipmentChangeRequest", "heroEquipmentChangeReceipt",
        "marketState", "marketBuyRequest", "marketRefreshRequest", "marketReceipt",
        "altarSacrificeRequest", "altarSacrificeReceipt", "altarRebornRequest", "altarRebornReceipt",
        "altarShopState", "altarShopBuyRequest", "altarShopRefreshRequest", "altarShopReceipt",
        "blessingState", "blessingRefreshRequest", "blessingDrawRequest", "blessingLuckyClaimRequest", "blessingPoolReceipt",
        "blessingShopState", "blessingShopBuyRequest", "blessingShopRefreshRequest", "blessingShopReceipt",
        "blackMarketListRequest", "blackMarketBuyRequest", "blackMarketState", "blackMarketReceipt",
        "tavernDispatchRefresh", "tavernDispatchStart", "tavernDispatchClaim", "tavernDispatchState", "tavernDispatchReceipt",
        "smithPreviewRequest", "smithForgeRequest", "smithForgeAllRequest", "smithPreview", "smithReceipt",
        "smithSpiritCombineRequest", "smithSpiritCombineReceipt",
        "smithGodEquipmentUpgradeRequest", "smithGodEquipmentUpgradeReceipt",
        "dailyDungeonState", "dailyDungeonChallengeRequest", "dailyDungeonReceipt",
        "prophetState", "prophetDrawRequest", "prophetSwapBeginRequest", "prophetSwapResolveRequest", "prophetReceipt",
        "towerState", "towerFormationSave", "towerRequest", "towerSettlement",
        "towerReportListRequest", "towerReportListState", "towerReportReplayRequest", "towerReportReplayState",
        "dreamlandState", "dreamlandCommand", "dreamlandSettlement", "dreamlandAssistance", "dreamlandRanking",
        "dreamlandFormationPowerRequest", "dreamlandFormationPower",
        "trialState", "trialCommand", "trialSettlement", "trialAssistance",
        "trialShopState", "trialShopBuy", "trialShopReceipt",
        "rainbowState", "rainbowChallengeRequest", "rainbowChallengeResponse", "rainbowHistoryRequest",
        "rainbowHistory", "rainbowReplayRequest", "rainbowLineupSaved",
        "arenaState", "arenaChallengeRequest", "arenaReplayRequest", "arenaReplay", "arenaSettlement",
        "arenaTicketBuyRequest", "arenaTicketPurchase",
        "arenaRanking", "arenaSeason", "arenaChestRequest", "arenaChestReceipt", "arenaLikeRequest", "arenaLikeReceipt",
        "arenaDefense", "arenaDefenseSave", "arenaDefenseSaved", "arenaShopState", "arenaShopBuy", "arenaShopReceipt",
        "guildListRequest", "guildChangeRequest", "guildState", "vipClaimRequest", "vipClaimReceipt",
        "guildShopBuyRequest", "guildShopState", "guildDonationRequest", "guildDonationState", "guildRankingState",
        "guildHistoryState",
        "guildTechnologyState", "guildTechnologyCommand", "guildTechnologyReceipt",
        "guildDungeonState", "guildDungeonFormationSaved", "guildDungeonChallenge", "guildDungeonReceipt", "guildDungeonLast",
        "guildDungeonDamageRanking", "guildDungeonPurchase", "guildDungeonPurchaseReceipt",
        "guildWorldBossState", "guildWorldBossFormationSaved", "guildWorldBossBattleCommand", "guildWorldBossReceipt",
        "guildWorldBossLast", "guildWorldBossRankQuery", "guildWorldBossRanking", "guildWorldBossOpponents",
        "guildWorldBossHistory", "guildWorldBossReplayQuery", "guildWorldBossSchedule", "guildWarState",
        "guildWarFormationCommand", "guildWarOrderCommand", "guildWarWriteReceipt",
        "guildWarHistoryQuery", "guildWarBattleResults", "guildWarReplayQuery", "guildWarReplay",
        "guildWarChestState", "guildWarChestCommand", "guildWarChestReceipt",
        "guildWarActiveRoad", "guildWarMemberQuery", "guildWarMemberDetail",
        "goddessState", "goddessTrainingCommand", "goddessTrainingReceipt",
        "chapterQuickBattleState", "chapterQuickBattleClaim", "chapterQuickBattleReceipt",
        "questClaimRequest", "questSnapshot", "questClaimReceipt", "questChanged",
        "rankingListRequest", "rankingLikeRequest", "rankingOverview", "rankingDetail", "rankingLikeReceipt",
        "mailCommand", "mailboxState", "mailboxReceipt", "friendSearchRequest", "friendChangeRequest", "friendState",
        "friendSearchResult", "friendChangeResult", "chatHistoryRequest", "chatSendRequest", "chatReadRequest",
        "chatHistory", "chatSendResult", "chatOverview",
        "commerceCatalog", "commerceOrderCreateRequest", "commerceOrderCreated", "commerceSandboxConfirmRequest",
        "commerceSandboxConfirmed", "commerceOrderSyncRequest", "commerceOrdersSynced", "commerceOrderFulfilled",
        "triggerGiftStatus", "triggerGiftChanged",
        "heroPassStatus", "heroPassClaimRewardRequest", "heroPassClaimRewardReceipt",
        "heroPassClaimTaskRequest", "heroPassClaimTaskReceipt", "heroPassBuyLevelsRequest",
        "heroPassBuyLevelsReceipt", "heroPassChanged",
        "adventureDiaryStatus", "adventureDiaryClaimRequest", "adventureDiaryClaimReceipt", "adventureDiaryChanged",
        "retentionStatusState", "retentionClaimRequest", "retentionClaimReceipt",
        "sevenDayTargetStatusState", "sevenDayTargetClaimRequest", "sevenDayTargetClaimReceipt",
        "onlineRewardStatusState", "onlineRewardClaimRequest", "onlineRewardClaimReceipt",
        "firstRechargeState", "firstRechargeClaimRequest", "firstRechargeClaimReceipt",
        "monthCardStatus", "monthCardClaimRequest", "monthCardClaimReceipt",
        "privilegeShopStatus", "privilegeShopBuyRequest", "privilegeShopClaimRequest", "privilegeShopReceipt",
        "fundStatus", "fundClaimRequest", "fundClaimReceipt", "bagChoiceUseRequest", "bagChoiceUseReceipt",
        "dailyPurchaseStatus", "dailyPurchaseClaimRequest", "dailyPurchaseReceipt", "dailyPurchaseChanged",
        "packsStatusRequest", "packsStatus", "packsClaimFreeRequest", "packsFreeReceipt",
        "packsChanged", "bagRandomBoxUseRequest", "bagRandomBoxUseReceipt");
    /** 工具类不持有实例状态。 */
    private GameProtocolCodec() {}

    /** 解析完整二进制消息；字段必填、长度、载荷与消息方向不符时拒绝，不返回部分结果。 */
    public static JsonNode decode(byte[] bytes) throws java.io.IOException {
        if (bytes.length == 0 || bytes.length > FRAME_LIMIT) throw new IllegalArgumentException("Invalid frame length");
        var input = CodedInputStream.newInstance(bytes);
        input.setSizeLimit(FRAME_LIMIT); input.setRecursionLimit(16);
        var frame = GameProtocol.Frame.parseFrom(input);
        if (!input.isAtEnd()) throw new IllegalArgumentException("Trailing frame data");
        ObjectNode tree = tree(frame);
        String expected = payload(tree);
        String actual = frame.getPayloadCase() == GameProtocol.Frame.PayloadCase.PAYLOAD_NOT_SET ? null
            : frame.getDescriptorForType().findFieldByNumber(frame.getPayloadCase().getNumber()).getJsonName();
        if (!Objects.equals(expected, actual)) throw new IllegalArgumentException("Payload mismatch");
        if (expected == null) tree.putNull("body");
        else tree.set("body", expected.equals("inventory") ? tree.path(expected).path("items") : tree.path(expected));
        for (String field : PAYLOADS) tree.remove(field);
        return tree;
    }

    /** 仅标识编码后的出站信封超限，处理器可将已结算的业务与非法入站消息分开处理。 */
    public static final class FrameTooLargeException extends IllegalArgumentException {
        private FrameTooLargeException() {
            super("Frame too large");
        }
    }

    /** 将经过业务处理的信封构造成强类型 Protobuf；不把业务结果作为 JSON 字符串塞进 bytes。 */
    public static byte[] encode(Object value) {
        ObjectNode tree = (ObjectNode) MAPPER.valueToTree(value);
        JsonNode body = tree.remove("body");
        String payload = payload(tree);
        if (payload != null) {
            if (payload.equals("inventory")) {
                ObjectNode inventory = MAPPER.createObjectNode(); inventory.set("items", body); tree.set(payload, inventory);
            } else tree.set(payload, body);
        }
        var builder = GameProtocol.Frame.newBuilder();
        populate(builder, tree);
        byte[] bytes = builder.build().toByteArray();
        if (bytes.length > FRAME_LIMIT) {
            throw new FrameTooLargeException();
        }
        return bytes;
    }

    /** 按方向和消息名选择载荷，业务成功回执使用各自已登记的结构。 */
    private static String payload(JsonNode frame) {
        String kind = frame.path("kind").asString(), name = frame.path("name").asString();
        if (kind.equals("response") && frame.has("ok") && !frame.path("ok").asBoolean()) return null;
        if (kind.equals("request")) {
            return switch (name) {
                case "session.authenticate" -> "authenticate";
                case "session.login" -> "login";
                case "commerce.catalog" -> "empty";
                case "commerce.order.create" -> "commerceOrderCreateRequest";
                case "commerce.sandbox.confirm" -> "commerceSandboxConfirmRequest";
                case "commerce.order.sync" -> "commerceOrderSyncRequest";
                case "commerce.triggerGift.status", "commerce.heroPass.status", "commerce.adventureDiary.status" -> "empty";
                case "commerce.heroPass.claimReward" -> "heroPassClaimRewardRequest";
                case "commerce.heroPass.claimTask" -> "heroPassClaimTaskRequest";
                case "commerce.heroPass.buyLevels" -> "heroPassBuyLevelsRequest";
                case "commerce.adventureDiary.claim" -> "adventureDiaryClaimRequest";
                case "retention.status", "sevenTarget.status", "onlineReward.status", "heroAdvice.status" -> "empty";
                case "heroPalace.status" -> "empty";
                case "heroPalace.worship" -> "heroPalaceWorshipRequest";
                case "heroPalace.claim" -> "heroPalaceClaimRequest";
                case "astrolabe.status" -> "empty";
                case "astrolabe.drawElement" -> "astrolabeDrawElementRequest";
                case "astrolabe.activate" -> "astrolabeActivateRequest";
                case "astrolabe.light" -> "astrolabeLightRequest";
                case "astrolabe.reset" -> "astrolabeResetRequest";
                case "hero.talent.learn" -> "heroTalentLearnRequest";
                case "hero.talent.upgrade" -> "heroTalentUpgradeRequest";
                case "hero.talent.forget" -> "heroTalentForgetRequest";
                case "talentShop.status" -> "empty";
                case "talentShop.refresh" -> "talentShopRefreshRequest";
                case "talentShop.buy" -> "talentShopBuyRequest";
                case "video.hall" -> "videoHallRequest";
                case "video.personal" -> "videoPersonalRequest";
                case "video.replay" -> "videoReplayRequest";
                case "hero.share.detail" -> "heroShareDetailRequest";
                case "video.keep" -> "videoKeepRequest";
                case "video.unkeep" -> "videoUnkeepRequest";
                case "video.share" -> "videoShareRequest";
                case "hero.share" -> "heroShareRequest";
                case "hero.comment.list" -> "heroCommentListRequest";
                case "hero.comment.likeHero" -> "heroCommentLikeHeroRequest";
                case "hero.comment.post" -> "heroCommentPostRequest";
                case "hero.comment.vote" -> "heroCommentVoteRequest";
                case "heroFashion.state" -> "empty";
                case "heroFashion.activate" -> "heroFashionActivateRequest";
                case "heroFashion.equip" -> "heroFashionEquipRequest";
                case "heroFashion.upgrade" -> "heroFashionUpgradeRequest";
                case "heroFashion.decompose" -> "heroFashionDecomposeRequest";
                case "magicCube.state" -> "empty";
                case "magicCube.place" -> "magicCubePlaceRequest";
                case "magicCube.remove" -> "magicCubeRemoveRequest";
                case "magicCube.unlock" -> "magicCubeUnlockRequest";
                case "magicCube.clearCooldown" -> "magicCubeClearCooldownRequest";
                case "goddessFashion.state" -> "empty";
                case "goddessFashion.smelt" -> "goddessFashionSmeltRequest";
                case "goddessFashion.activate" -> "goddessFashionActivateRequest";
                case "goddessFashion.claimTask" -> "goddessFashionClaimTaskRequest";
                case "goddessFashion.equip" -> "goddessFashionEquipRequest";
                case "timeTemple.overview" -> "empty";
                case "timeTemple.rollback.preview" -> "timeTemplePreviewRequest";
                case "timeTemple.rollback" -> "timeTempleRequest";
                case "timeTemple.switch" -> "timeTempleRequest";
                case "dragon.status" -> "empty";
                case "dragon.shop.buy" -> "dragonShopBuyRequest";
                case "dragon.level.up" -> "dragonLevelUpRequest";
                case "dragon.room.upgrade" -> "dragonRoomUpgradeRequest";
                case "dragon.identify.start" -> "dragonIdentifyStartRequest";
                case "dragon.identify.speed" -> "dragonIdentifySpeedRequest";
                case "dragon.identify.finish" -> "dragonIdentifyFinishRequest";
                case "dragon.relic.equip" -> "dragonRelicEquipRequest";
                case "dragon.relic.swap" -> "dragonRelicSwapRequest";
                case "dragon.relic.upgrade" -> "dragonRelicUpgradeRequest";
                case "dragon.relic.dismantle" -> "dragonRelicDismantleRequest";
                case "hero.awaken.select" -> "heroAwakenSelectRequest";
                case "ruins.state" -> "godRelicStateRequest";
                case "ruins.challenge" -> "godRelicChallengeRequest";
                case "ruins.buyCount" -> "godRelicBuyCountRequest";
                case "ruins.claimStarReward" -> "godRelicClaimStarRewardRequest";
                case "ruins.sweep" -> "godRelicSweepRequest";
                case "ruins.rank" -> "godRelicRankRequest";
                case "hades.info" -> "empty";
                case "hades.challenge" -> "hadesChallengeRequest";
                case "hades.sweep" -> "hadesSweepRequest";
                case "hades.rank" -> "hadesRankRequest";
                case "floating.info" -> "empty";
                case "floating.challenge" -> "floatingIslandsChallengeRequest";
                case "floating.buyCount" -> "floatingIslandsBuyCountRequest";
                case "floating.rank" -> "floatingIslandsRankRequest";
                case "timeTower.info" -> "empty";
                case "timeTower.challenge" -> "timeTowerChallengeRequest";
                case "timeTower.rank" -> "timeTowerRankRequest";
                case "shelter.state", "shelter.rank" -> "empty";
                case "shelter.lockTeam" -> "shelterLockTeamRequest";
                case "shelter.challenge" -> "shelterChallengeRequest";
                case "shelter.flipGrid" -> "shelterFlipGridRequest";
                case "shelter.collectGrid" -> "shelterCollectGridRequest";
                case "shelter.nextFloor" -> "shelterNextFloorRequest";
                case "shelter.useItem" -> "shelterUseItemRequest";
                case "shelter.claimKillReward" -> "shelterClaimKillRewardRequest";
                case "shelter.shopBuy" -> "shelterShopBuyRequest";
                case "retention.claim" -> "retentionClaimRequest";
                case "sevenTarget.claim" -> "sevenDayTargetClaimRequest";
                case "onlineReward.claim" -> "onlineRewardClaimRequest";
                case "commerce.heroPass.changed", "commerce.adventureDiary.changed",
                        "retention.changed", "sevenTarget.changed", "onlineReward.changed" ->
                    throw new IllegalArgumentException("Invalid direction");
                case "commerce.firstRecharge.status" -> "empty";
                case "commerce.firstRecharge.claim" -> "firstRechargeClaimRequest";
                case "commerce.monthCard.status" -> "empty";
                case "commerce.monthCard.claim" -> "monthCardClaimRequest";
                case "commerce.privilege.status" -> "empty";
                case "commerce.privilege.buy" -> "privilegeShopBuyRequest";
                case "commerce.privilege.claim" -> "privilegeShopClaimRequest";
                case "commerce.fund.status" -> "empty";
                case "commerce.fund.claim" -> "fundClaimRequest";
                case "bag.choice.use" -> "bagChoiceUseRequest";
                case "commerce.dailyPurchase.status" -> "empty";
                case "commerce.dailyPurchase.claim" -> "dailyPurchaseClaimRequest";
                case "commerce.packs.status" -> "packsStatusRequest";
                case "commerce.packs.claimFree" -> "packsClaimFreeRequest";
                case "bag.randomBox.use" -> "bagRandomBoxUseRequest";
                case "commerce.dailyPurchase.changed", "commerce.packs.changed", "commerce.triggerGift.changed" ->
                    throw new IllegalArgumentException("Invalid direction");
                case "commerce.firstRecharge.changed", "commerce.monthCard.changed", "commerce.privilege.changed", "commerce.fund.changed" ->
                    throw new IllegalArgumentException("Invalid direction");
                case "gm.grant" -> "gmGrant";
                case "gm.mail.template" -> "gmTemplateMailRequest";
                case "gm.level.set" -> "gmSetRoleLevel";
                case "gm.chapter.set" -> "gmSetChapter";
                case "gm.time.set" -> "gmSetTime";
                case "formation.save" -> "formationSave";
                case "formation.power" -> "formationPowerRequest";
                case "battle.preview" -> "battlePreview";
                case "chapter.challenge" -> "chapterChallenge";
                case "chapter.claim", "chapter.replay" -> "chapterBattleId";
                case "chapter.idle.claim" -> "chapterIdleClaim";
                case "chapter.idle.claim.status" -> "chapterIdleClaimStatusRequest";
                case "chapter.quick-battle.claim" -> "chapterQuickBattleClaim";
                case "chapter.milestone.claim", "chapter.milestone.claim.status" -> "chapterMilestoneClaim";
                case "hero.summon" -> "heroSummonRequest";
                case "hero.prayer.status", "secretShop.list", "growthGift.status" -> "empty";
                case "secretShop.buy" -> "secretShopBuyRequest";
                case "growthGift.buy" -> "growthGiftBuyRequest";
                case "growthGift.dailyClaim" -> "growthGiftDailyClaimRequest";
                case "hero.prayer.draw" -> "heroPrayerDrawRequest";
                case "hero.summon.normal", "hero.summon.first", "hero.summon.first.status" -> "heroFirstSummonRequest";
                case "chapter.firstreward.claim", "chapter.firstreward.claim.status" -> "chapterFirstRewardRequest";
                case "bag.fragment.combine" -> "heroFragmentCombineRequest";
                case "bag.fragment.combine.status" -> "heroFragmentCombineStatusRequest";
                case "hero.level.upgrade" -> "heroLevelUpgradeRequest";
                case "hero.level.upgrade.status" -> "heroLevelUpgradeStatusRequest";
                case "hero.stage.advance" -> "heroStageAdvanceRequest";
                case "hero.stage.advance.status" -> "heroStageAdvanceStatusRequest";
                case "hero.lock.set" -> "heroLockSetRequest";
                case "hero.star.upgrade" -> "heroStarUpgradeRequest";
                case "hero.jewel.change" -> "heroJewelChangeRequest";
                case "hero.god-equipment.change" -> "heroGodEquipmentChangeRequest";
                case "hero.god-equipment.draw" -> "heroGodEquipmentDrawRequest";
                case "hero.god-equipment.wash" -> "godEquipmentWashRequest";
                case "hero.god-equipment.wash.save" -> "godEquipmentWashSaveRequest";
                case "hero.god-equipment.recycle" -> "godEquipmentRecycleRequest";
                case "hero.artifact.change" -> "heroArtifactChangeRequest";
                case "hero.god-equipment.shop.buy" -> "godEquipmentShopBuyRequest";
                case "hero.equipment.change" -> "heroEquipmentChangeRequest";
                case "market.buy" -> "marketBuyRequest";
                case "market.refresh" -> "marketRefreshRequest";
                case "altar.sacrifice" -> "altarSacrificeRequest";
                case "altar.reborn" -> "altarRebornRequest";
                case "altar.shop.buy" -> "altarShopBuyRequest";
                case "altar.shop.refresh" -> "altarShopRefreshRequest";
                case "blessing.refresh" -> "blessingRefreshRequest";
                case "blessing.draw" -> "blessingDrawRequest";
                case "blessing.lucky.claim" -> "blessingLuckyClaimRequest";
                case "blessing.shop.buy" -> "blessingShopBuyRequest";
                case "blessing.shop.refresh" -> "blessingShopRefreshRequest";
                case "black-market.list" -> "blackMarketListRequest";
                case "black-market.buy" -> "blackMarketBuyRequest";
                case "tavern.dispatch.refresh" -> "tavernDispatchRefresh";
                case "tavern.dispatch.start" -> "tavernDispatchStart";
                case "tavern.dispatch.claim" -> "tavernDispatchClaim";
                case "smith.preview" -> "smithPreviewRequest";
                case "smith.forge" -> "smithForgeRequest";
                case "smith.forge.all" -> "smithForgeAllRequest";
                case "smith.spirit.combine" -> "smithSpiritCombineRequest";
                case "smith.god-equipment.upgrade" -> "smithGodEquipmentUpgradeRequest";
                case "guild.list" -> "guildListRequest";
                case "guild.change" -> "guildChangeRequest";
                case "guild.war.formation.save" -> "guildWarFormationCommand";
                case "guild.war.order.adjust" -> "guildWarOrderCommand";
                case "guild.war.history", "guild.war.road.active" -> "guildWarHistoryQuery";
                case "guild.war.member.detail" -> "guildWarMemberQuery";
                case "guild.war.replay" -> "guildWarReplayQuery";
                case "guild.war.reward.claim" -> "guildWarChestCommand";
                case "goddess.info" -> "empty";
                case "goddess.train" -> "goddessTrainingCommand";
                case "guild.shop.buy" -> "guildShopBuyRequest";
                case "guild.donation.donate", "guild.donation.claim" -> "guildDonationRequest";
                case "guild.technology.upgrade", "guild.technology.reset" -> "guildTechnologyCommand";
                case "guild.dungeon.formation.save" -> "formationSave";
                case "guild.dungeon.challenge" -> "guildDungeonChallenge";
                case "guild.dungeon.buy" -> "guildDungeonPurchase";
                case "guild.worldboss.formation.save" -> "formationSave";
                case "guild.worldboss.challenge", "guild.worldboss.plunder" -> "guildWorldBossBattleCommand";
                case "guild.worldboss.ranking" -> "guildWorldBossRankQuery";
                case "guild.worldboss.replay" -> "guildWorldBossReplayQuery";
                case "quest.claim" -> "questClaimRequest";
                case "ranking.list" -> "rankingListRequest";
                case "ranking.like" -> "rankingLikeRequest";
                case "mail.change" -> "mailCommand";
                case "friend.search" -> "friendSearchRequest";
                case "friend.change" -> "friendChangeRequest";
                case "chat.history" -> "chatHistoryRequest";
                case "chat.send" -> "chatSendRequest";
                case "chat.read" -> "chatReadRequest";
                case "vip.claim" -> "vipClaimRequest";
                case "tower.formation.save" -> "towerFormationSave";
                case "tower.challenge", "tower.sweep", "tower.milestone.claim" -> "towerRequest";
                case "prophet.state" -> "empty";
                case "prophet.draw" -> "prophetDrawRequest";
                case "prophet.swapBegin" -> "prophetSwapBeginRequest";
                case "prophet.swapResolve" -> "prophetSwapResolveRequest";
                case "tower.reports" -> "towerReportListRequest";
                case "tower.report" -> "towerReportReplayRequest";
                case "dreamland.act" -> "dreamlandCommand";
                case "dreamland.formation.power" -> "dreamlandFormationPowerRequest";
                case "trial.act" -> "trialCommand";
                case "trial.shop.buy" -> "trialShopBuy";
                case "rainbow.lineup.save" -> "formationSave";
                case "rainbow.challenge" -> "rainbowChallengeRequest";
                case "rainbow.history" -> "rainbowHistoryRequest";
                case "rainbow.replay" -> "rainbowReplayRequest";
                case "arena.challenge" -> "arenaChallengeRequest";
                case "arena.replay" -> "arenaReplayRequest";
                case "arena.ticket.buy" -> "arenaTicketBuyRequest";
                case "arena.chest.claim" -> "arenaChestRequest";
                case "arena.like" -> "arenaLikeRequest";
                case "arena.defense.save" -> "arenaDefenseSave";
                case "arena.shop.buy" -> "arenaShopBuy";
                case "dungeon.gold.challenge", "dungeon.experience.challenge", "dungeon.hero.challenge",
                        "dungeon.fetter.challenge", "dungeon.spirit.challenge" -> "dailyDungeonChallengeRequest";
                case "role.name.set" -> "roleName";
                case "role.setLanguage" -> "roleSetLanguage";
                case "role.image.change" -> "roleImageChange";
                case "role.name.rename" -> "roleRename";
                case "role.head.change", "role.border.change", "role.border.activate" -> "roleDecorationId";
                case "role.peerage.display" -> "rolePeerageDisplay";
                default -> "empty";
            };
        }
        if (kind.equals("event") && name.equals("state.changed")) return "snapshot";
        if (kind.equals("event") && name.equals("shelter.changed")) return "shelterState";
        if (kind.equals("event") && name.equals("session.kicked")) return "kicked";
        if (kind.equals("event") && name.equals("reward.granted")) return "rewardNotice";
        if (kind.equals("event") && name.equals("commerce.order.fulfilled")) return "commerceOrderFulfilled";
        if (kind.equals("event") && name.equals("commerce.triggerGift.changed")) return "triggerGiftChanged";
        if (kind.equals("event") && name.equals("commerce.heroPass.changed")) return "heroPassChanged";
        if (kind.equals("event") && name.equals("commerce.adventureDiary.changed")) return "adventureDiaryChanged";
        if (kind.equals("event") && name.equals("retention.changed")) {
            return "retentionStatusState";
        }
        if (kind.equals("event") && name.equals("sevenTarget.changed")) {
            return "sevenDayTargetStatusState";
        }
        if (kind.equals("event") && name.equals("onlineReward.changed")) {
            return "onlineRewardStatusState";
        }
        if (kind.equals("event") && name.equals("commerce.dailyPurchase.changed")) return "dailyPurchaseChanged";
        if (kind.equals("event") && name.equals("commerce.packs.changed")) return "packsChanged";
        if (kind.equals("event")
                && (name.equals("commerce.firstRecharge.changed") || name.equals("commerce.monthCard.changed")
                    || name.equals("commerce.privilege.changed") || name.equals("commerce.fund.changed"))) return "empty";
        if (kind.equals("event") && name.equals("guild.updated")) return "empty";
        if (kind.equals("event") && name.equals("quest.changed")) return "questChanged";
        if (kind.equals("event")
                && (name.equals("mail.changed") || name.equals("friend.changed") || name.equals("chat.changed"))) return "empty";
        if (kind.equals("response")) return switch (name) {
            case "session.login", "session.authenticate" -> "accepted"; case "servers.list" -> "servers";
            case "commerce.catalog" -> "commerceCatalog";
            case "commerce.order.create" -> "commerceOrderCreated";
            case "commerce.sandbox.confirm" -> "commerceSandboxConfirmed";
            case "commerce.order.sync" -> "commerceOrdersSynced";
            case "commerce.triggerGift.status" -> "triggerGiftStatus";
            case "commerce.heroPass.status" -> "heroPassStatus";
            case "commerce.heroPass.claimReward" -> "heroPassClaimRewardReceipt";
            case "commerce.heroPass.claimTask" -> "heroPassClaimTaskReceipt";
            case "commerce.heroPass.buyLevels" -> "heroPassBuyLevelsReceipt";
            case "commerce.adventureDiary.status" -> "adventureDiaryStatus";
            case "commerce.adventureDiary.claim" -> "adventureDiaryClaimReceipt";
            case "retention.status" -> "retentionStatusState";
            case "retention.claim" -> "retentionClaimReceipt";
            case "sevenTarget.status" -> "sevenDayTargetStatusState";
            case "sevenTarget.claim" -> "sevenDayTargetClaimReceipt";
            case "onlineReward.status" -> "onlineRewardStatusState";
            case "onlineReward.claim" -> "onlineRewardClaimReceipt";
            case "commerce.firstRecharge.status" -> "firstRechargeState";
            case "commerce.firstRecharge.claim" -> "firstRechargeClaimReceipt";
            case "commerce.monthCard.status" -> "monthCardStatus";
            case "commerce.monthCard.claim" -> "monthCardClaimReceipt";
            case "commerce.privilege.status" -> "privilegeShopStatus";
            case "commerce.privilege.buy", "commerce.privilege.claim" -> "privilegeShopReceipt";
            case "commerce.fund.status" -> "fundStatus";
            case "commerce.fund.claim" -> "fundClaimReceipt";
            case "bag.choice.use" -> "bagChoiceUseReceipt";
            case "commerce.dailyPurchase.status" -> "dailyPurchaseStatus";
            case "commerce.dailyPurchase.claim" -> "dailyPurchaseReceipt";
            case "commerce.packs.status" -> "packsStatus";
            case "commerce.packs.claimFree" -> "packsFreeReceipt";
            case "bag.randomBox.use" -> "bagRandomBoxUseReceipt";
            case "chapter.idle.claim" -> "chapterIdleClaimReceipt";
            case "chapter.idle.claim.status" -> "chapterIdleClaimStatus";
            case "chapter.quick-battle.info" -> "chapterQuickBattleState";
            case "chapter.quick-battle.claim" -> "chapterQuickBattleReceipt";
            case "chapter.milestone.claim" -> "chapterMilestoneReceipt";
            case "chapter.milestone.claim.status" -> "chapterMilestoneStatus";
            case "hero.summon" -> "heroSummonReceipt";
            case "hero.prayer.status" -> "heroPrayerStatusState";
            case "secretShop.list" -> "secretShopState";
            case "secretShop.buy" -> "secretShopBuyReceipt";
            case "growthGift.status" -> "growthGiftState";
            case "growthGift.buy" -> "growthGiftBuyReceipt";
            case "growthGift.dailyClaim" -> "growthGiftDailyClaimReceipt";
            case "hero.prayer.draw" -> "heroPrayerDrawReceipt";
            case "hero.summon.normal", "hero.summon.first" -> "heroFirstSummonReceipt";
            case "hero.summon.first.status" -> "heroFirstSummonStatus";
            case "chapter.firstreward.claim" -> "chapterFirstRewardReceipt";
            case "chapter.firstreward.claim.status" -> "chapterFirstRewardStatus";
            case "bag.fragment.combine" -> "heroFragmentCombineReceipt";
            case "bag.fragment.combine.status" -> "heroFragmentCombineStatus";
            case "heroAdvice.status" -> "heroAdviceStatusState";
            case "heroPalace.status" -> "heroPalaceState";
            case "heroPalace.worship", "heroPalace.claim" -> "heroPalaceReceipt";
            case "astrolabe.status" -> "astrolabeState";
            case "astrolabe.drawElement", "astrolabe.activate", "astrolabe.light", "astrolabe.reset" -> "astrolabeActionReceipt";
            case "hero.talent.learn", "hero.talent.upgrade", "hero.talent.forget" -> "heroTalentReceipt";
            case "talentShop.status" -> "talentShopState";
            case "talentShop.refresh", "talentShop.buy" -> "talentShopReceipt";
            case "video.hall" -> "videoHallState";
            case "video.personal" -> "videoPersonalState";
            case "video.replay" -> "videoReplayState";
            case "hero.share.detail" -> "heroShareDetailState";
            case "video.keep", "video.unkeep", "video.share", "hero.share" -> "videoShareReceipt";
            case "hero.comment.list" -> "heroCommentListState";
            case "hero.comment.likeHero" -> "heroCommentLikeHeroReceipt";
            case "hero.comment.post" -> "heroCommentPostReceipt";
            case "hero.comment.vote" -> "heroCommentVoteReceipt";
            case "heroFashion.state" -> "heroFashionState";
            case "magicCube.state" -> "magicCubeState";
            case "magicCube.place", "magicCube.remove", "magicCube.unlock", "magicCube.clearCooldown" -> "magicCubeReceipt";
            case "goddessFashion.state" -> "goddessFashionState";
            case "goddessFashion.smelt", "goddessFashion.activate", "goddessFashion.claimTask",
                    "goddessFashion.equip" -> "goddessFashionReceipt";
            case "heroFashion.activate", "heroFashion.equip", "heroFashion.upgrade",
                    "heroFashion.decompose" -> "heroFashionReceipt";
            case "timeTemple.overview" -> "timeTempleOverview";
            case "timeTemple.rollback.preview" -> "timeTemplePreview";
            case "timeTemple.rollback" -> "timeTempleReceipt";
            case "timeTemple.switch" -> "timeTempleReceipt";
            case "dragon.status" -> "dragonState";
            case "dragon.shop.buy",
                    "dragon.level.up",
                    "dragon.room.upgrade",
                    "dragon.identify.start",
                    "dragon.identify.speed",
                    "dragon.identify.finish",
                    "dragon.relic.equip",
                    "dragon.relic.swap",
                    "dragon.relic.upgrade",
                    "dragon.relic.dismantle" -> "dragonReceipt";
            case "hero.awaken.select" -> "heroAwakenSelectReceipt";
            case "ruins.state" -> "godRelicState";
            case "ruins.challenge" -> "godRelicChallengeReceipt";
            case "ruins.buyCount" -> "godRelicBuyCountReceipt";
            case "ruins.claimStarReward" -> "godRelicClaimStarRewardReceipt";
            case "ruins.sweep" -> "godRelicSweepReceipt";
            case "ruins.rank" -> "godRelicRankState";
            case "hades.info" -> "hadesState";
            case "hades.challenge" -> "hadesChallengeReceipt";
            case "hades.sweep" -> "hadesSweepReceipt";
            case "hades.rank" -> "hadesRankState";
            case "floating.info" -> "floatingIslandsState";
            case "floating.challenge" -> "floatingIslandsChallengeReceipt";
            case "floating.buyCount" -> "floatingIslandsBuyCountReceipt";
            case "floating.rank" -> "floatingIslandsRankState";
            case "timeTower.info" -> "timeTowerState";
            case "timeTower.challenge" -> "timeTowerChallengeReceipt";
            case "timeTower.rank" -> "timeTowerRankState";
            case "shelter.state" -> "shelterState";
            case "shelter.rank" -> "shelterRankState";
            case "shelter.lockTeam", "shelter.challenge", "shelter.flipGrid", "shelter.collectGrid",
                "shelter.nextFloor", "shelter.useItem", "shelter.claimKillReward", "shelter.shopBuy" -> "shelterActionReceipt";
            case "hero.level.upgrade" -> "heroLevelUpgradeReceipt";
            case "hero.level.upgrade.status" -> "heroLevelUpgradeStatus";
            case "hero.stage.advance" -> "heroStageAdvanceReceipt";
            case "hero.stage.advance.status" -> "heroStageAdvanceStatus";
            case "hero.lock.set" -> "heroLockSetReceipt";
            case "hero.star.upgrade" -> "heroStarUpgradeReceipt";
            case "hero.jewel.change" -> "heroJewelChangeReceipt";
            case "hero.god-equipment.change" -> "heroGodEquipmentChangeReceipt";
            case "hero.god-equipment.draw" -> "heroGodEquipmentDrawReceipt";
            case "hero.god-equipment.wash" -> "godEquipmentWashReceipt";
            case "hero.god-equipment.wash.save" -> "godEquipmentWashSaveReceipt";
            case "hero.god-equipment.recycle" -> "godEquipmentRecycleReceipt";
            case "hero.artifact.change" -> "heroArtifactChangeReceipt";
            case "hero.god-equipment.shop.buy" -> "godEquipmentShopBuyReceipt";
            case "hero.equipment.change" -> "heroEquipmentChangeReceipt";
            case "market.list" -> "marketState";
            case "market.buy", "market.refresh" -> "marketReceipt";
            case "altar.sacrifice" -> "altarSacrificeReceipt";
            case "altar.reborn" -> "altarRebornReceipt";
            case "altar.shop.list" -> "altarShopState";
            case "altar.shop.buy", "altar.shop.refresh" -> "altarShopReceipt";
            case "blessing.state" -> "blessingState";
            case "blessing.refresh", "blessing.draw", "blessing.lucky.claim" -> "blessingPoolReceipt";
            case "blessing.shop.list" -> "blessingShopState";
            case "blessing.shop.buy", "blessing.shop.refresh" -> "blessingShopReceipt";
            case "black-market.list" -> "blackMarketState";
            case "black-market.buy" -> "blackMarketReceipt";
            case "tavern.dispatch.list" -> "tavernDispatchState";
            case "tavern.dispatch.refresh", "tavern.dispatch.start", "tavern.dispatch.claim" -> "tavernDispatchReceipt";
            case "smith.preview" -> "smithPreview";
            case "smith.forge", "smith.forge.all" -> "smithReceipt";
            case "smith.spirit.combine" -> "smithSpiritCombineReceipt";
            case "smith.god-equipment.upgrade" -> "smithGodEquipmentUpgradeReceipt";
            case "guild.list", "guild.change" -> "guildState";
            case "guild.history" -> "guildHistoryState";
            case "guild.shop.list", "guild.shop.buy" -> "guildShopState";
            case "guild.donation.info", "guild.donation.donate", "guild.donation.claim" -> "guildDonationState";
            case "quest.list" -> "questSnapshot";
            case "quest.claim" -> "questClaimReceipt";
            case "ranking.overview" -> "rankingOverview";
            case "ranking.list" -> "rankingDetail";
            case "ranking.like" -> "rankingLikeReceipt";
            case "mail.list" -> "mailboxState";
            case "mail.change" -> "mailboxReceipt";
            case "friend.state" -> "friendState";
            case "friend.search" -> "friendSearchResult";
            case "friend.change" -> "friendChangeResult";
            case "chat.history", "chat.read" -> "chatHistory";
            case "chat.send" -> "chatSendResult";
            case "chat.overview" -> "chatOverview";
            case "guild.ranking" -> "guildRankingState";
            case "guild.technology.info" -> "guildTechnologyState";
            case "guild.technology.upgrade", "guild.technology.reset" -> "guildTechnologyReceipt";
            case "guild.dungeon.info" -> "guildDungeonState";
            case "guild.dungeon.formation.save" -> "guildDungeonFormationSaved";
            case "guild.dungeon.challenge" -> "guildDungeonReceipt";
            case "guild.dungeon.last" -> "guildDungeonLast";
            case "guild.dungeon.ranking" -> "guildDungeonDamageRanking";
            case "guild.dungeon.buy" -> "guildDungeonPurchaseReceipt";
            case "guild.war.info" -> "guildWarState";
            case "guild.war.formation.save", "guild.war.order.adjust" -> "guildWarWriteReceipt";
            case "guild.war.history" -> "guildWarBattleResults";
            case "guild.war.road.active" -> "guildWarActiveRoad";
            case "guild.war.member.detail" -> "guildWarMemberDetail";
            case "guild.war.replay" -> "guildWarReplay";
            case "guild.war.rewards" -> "guildWarChestState";
            case "guild.war.reward.claim" -> "guildWarChestReceipt";
            case "goddess.info" -> "goddessState";
            case "goddess.train" -> "goddessTrainingReceipt";
            case "guild.worldboss.info" -> "guildWorldBossState";
            case "guild.worldboss.schedule" -> "guildWorldBossSchedule";
            case "guild.worldboss.formation.save" -> "guildWorldBossFormationSaved";
            case "guild.worldboss.challenge", "guild.worldboss.plunder" -> "guildWorldBossReceipt";
            case "guild.worldboss.last" -> "guildWorldBossLast";
            case "guild.worldboss.ranking" -> "guildWorldBossRanking";
            case "guild.worldboss.opponents" -> "guildWorldBossOpponents";
            case "guild.worldboss.history" -> "guildWorldBossHistory";
            case "guild.worldboss.replay" -> "arenaReplay";
            case "vip.claim" -> "vipClaimReceipt";
            case "prophet.state" -> "prophetState";
            case "prophet.draw", "prophet.swapBegin", "prophet.swapResolve" -> "prophetReceipt";
            case "tower.state", "tower.formation.save" -> "towerState";
            case "tower.challenge", "tower.sweep", "tower.milestone.claim" -> "towerSettlement";
            case "tower.reports" -> "towerReportListState";
            case "tower.report" -> "towerReportReplayState";
            case "dreamland.state" -> "dreamlandState";
            case "dreamland.act" -> "dreamlandSettlement";
            case "dreamland.assistance" -> "dreamlandAssistance";
            case "dreamland.ranking" -> "dreamlandRanking";
            case "dreamland.formation.power" -> "dreamlandFormationPower";
            case "trial.state" -> "trialState";
            case "trial.act" -> "trialSettlement";
            case "trial.assistance" -> "trialAssistance";
            case "trial.shop" -> "trialShopState";
            case "trial.shop.buy" -> "trialShopReceipt";
            case "rainbow.state" -> "rainbowState";
            case "rainbow.lineup.save" -> "rainbowLineupSaved";
            case "rainbow.challenge" -> "rainbowChallengeResponse";
            case "rainbow.history" -> "rainbowHistory";
            case "rainbow.replay" -> "arenaReplay";
            case "arena.state", "arena.refresh" -> "arenaState";
            case "arena.challenge" -> "arenaSettlement";
            case "arena.replay" -> "arenaReplay";
            case "arena.ticket.buy" -> "arenaTicketPurchase";
            case "arena.ranking" -> "arenaRanking";
            case "arena.season" -> "arenaSeason";
            case "arena.chest.claim" -> "arenaChestReceipt";
            case "arena.like" -> "arenaLikeReceipt";
            case "arena.defense" -> "arenaDefense";
            case "arena.defense.save" -> "arenaDefenseSaved";
            case "arena.shop" -> "arenaShopState";
            case "arena.shop.buy" -> "arenaShopReceipt";
            case "dungeon.gold.list", "dungeon.experience.list", "dungeon.hero.list",
                    "dungeon.fetter.list", "dungeon.spirit.list" -> "dailyDungeonState";
            case "dungeon.gold.challenge", "dungeon.experience.challenge", "dungeon.hero.challenge",
                    "dungeon.fetter.challenge", "dungeon.spirit.challenge" -> "dailyDungeonReceipt";
            case "role.name.random" -> "roleName";
            case "role.setLanguage" -> "roleLanguageSet";
            case "role.name.set", "role.name.rename", "role.image.change" -> "empty";
            case "role.titles.list" -> "roleTitles";
            case "role.image.list" -> "roleImages";
            case "role.decorations.list", "role.head.change", "role.border.change",
                "role.border.activate", "role.peerage.display" -> "roleDecorations";
            case "role.welcome.claim" -> "rewardNotice";
            case "gm.level.set" -> "gmSetRoleLevel";
            case "gm.mail.template" -> "gmTemplateMailReceipt";
            case "gm.chapter.set" -> "gmSetChapter";
            case "gm.time.get", "gm.time.set" -> "gmTime";
            case "formation.power" -> "formationPower";
            case "chapter.challenge", "chapter.claim" -> "chapterReceipt"; case "chapter.replay" -> "chapterReplay"; case "chapter.idle.encounter" -> "idleEncounter"; case "battle.preview" -> "battlePreviewed"; case "formation.save" -> "formationSaved"; case "session.heartbeat" -> "heartbeat"; case "gm.grant" -> "gmResult"; case "gm.status" -> "gmStatus";
            default -> throw new IllegalArgumentException("Unknown payload");
        };
        throw new IllegalArgumentException("Invalid direction");
    }

    /** 由协议描述符生成内存字段树，保留 bool 的缺失/false 区别，空 repeated 显式保留为空数组。 */
    public static ObjectNode tree(Message message) {
        ObjectNode result = MAPPER.createObjectNode();
        for (var field : message.getDescriptorForType().getFields()) {
            if (field.isRepeated()) {
                ArrayNode array = result.putArray(field.getJsonName());
                for (Object value : (List<?>) message.getField(field)) array.add(node(value));
            } else if (message.hasField(field)) result.set(field.getJsonName(), node(message.getField(field)));
        }
        return result;
    }

    /** 将嵌套消息递归投影，标量保留原类型，不进行字符串到数值的强转。 */
    private static JsonNode node(Object value) {
        if (value instanceof Descriptors.EnumValueDescriptor option) {
            return MAPPER.valueToTree(option.getNumber());
        }
        return value instanceof Message message ? tree(message) : MAPPER.valueToTree(value);
    }

    /** 根据同一生成描述符构建消息，未知字段和类型强转均拒绝，必填字段由 build 校验。 */
    private static void populate(Message.Builder builder, JsonNode value) {
        if (value == null || !value.isObject()) throw new IllegalArgumentException("Expected object");
        for (String name : value.propertyNames()) {
            var field = builder.getDescriptorForType().getFields().stream()
                .filter(candidate -> candidate.getJsonName().equals(name)).findFirst().orElseThrow(() -> new IllegalArgumentException("Unknown field"));
            JsonNode child = value.path(name);
            if (child.isNull()) continue;
            if (field.isRepeated()) {
                if (!child.isArray()) throw new IllegalArgumentException("Expected array");
                for (JsonNode row : child) builder.addRepeatedField(field, scalar(builder, field, row));
            } else builder.setField(field, scalar(builder, field, child));
        }
    }

    /** 构建单字段值；业务数值范围仍由 handler/Service 校验，编解码不代替鉴权。 */
    private static Object scalar(Message.Builder parent, Descriptors.FieldDescriptor field, JsonNode value) {
        return switch (field.getJavaType()) {
            case MESSAGE -> {
                var nested = parent.newBuilderForField(field); populate(nested, value); yield nested.build();
            }
            case ENUM -> {
                if (!value.isIntegralNumber() || !value.canConvertToInt()) {
                    throw new IllegalArgumentException("Expected enum number");
                }
                var option = field.getEnumType().findValueByNumber(value.asInt());
                if (option == null) {
                    throw new IllegalArgumentException("Unknown enum number");
                }
                yield option;
            }
            case STRING -> { if (!value.isString()) throw new IllegalArgumentException("Expected string"); yield value.asString(); }
            case BOOLEAN -> { if (!value.isBoolean()) throw new IllegalArgumentException("Expected boolean"); yield value.asBoolean(); }
            case INT -> { if (!value.isIntegralNumber() || !value.canConvertToInt()) throw new IllegalArgumentException("Expected int"); yield value.asInt(); }
            case LONG -> { if (!value.isIntegralNumber() || !value.canConvertToLong()) throw new IllegalArgumentException("Expected long"); yield value.asLong(); }
            default -> throw new IllegalArgumentException("Unsupported field");
        };
    }
}
