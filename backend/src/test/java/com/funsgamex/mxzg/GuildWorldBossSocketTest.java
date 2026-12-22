/**
 * 通过真实二进制 WebSocket 验证世界首领的完整自然日流程。
 * 隔离库只准备区服和持有的英雄，公会、阵容、计分、掠夺与邮件均走玩家协议。
 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import com.funsgamex.mxzg.protocol.GameProtocol.GuildWorldBossBattleCommand;
import com.funsgamex.mxzg.protocol.GameProtocol.GuildWorldBossRanking;
import com.funsgamex.mxzg.protocol.GameProtocol.GuildWorldBossReceipt;
import com.funsgamex.mxzg.protocol.GameProtocol.GuildWorldBossState;
import com.funsgamex.mxzg.protocol.GameProtocol.MailEntry;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.video.VideoRecorder;
import com.funsgamex.mxzg.video.VideoSummary.Participant;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "spring.datasource.url=jdbc:h2:mem:guild_world_boss_socket;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false",
    "mxzg.idle-activity-maintenance.enabled=false", "mxzg.arena-maintenance.enabled=false",
    "mxzg.rainbow-maintenance.enabled=false", "mxzg.trial-maintenance.enabled=false",
    "mxzg.dreamland-maintenance.enabled=false", "mxzg.guild-dungeon-maintenance.enabled=false",
    "mxzg.guild-world-boss-maintenance.interval-millis=150"
})
@ActiveProfiles("local")
class GuildWorldBossSocketTest {
    /** 上海星期一零点，隔离场景只使用当前进程的游戏时钟。 */
    private static final long DAY_START = Instant.parse("2026-12-06T16:00:00Z").getEpochSecond();
    /** 无法和本地开发区队伍一起进入积分榜的真实第三逻辑区服。 */
    private static final String OUTSIDE_SERVER = "world-outside";
    /** 原策划的积分兑换物，用于验证个人榜奖励实际入包。 */
    private static final int CONTRIBUTION = 901301;
    /** 原策划的称号道具，附在个人榜前三名邮件。 */
    private static final int PERSONAL_TITLE = 905214;
    /** 测试连接每条消息至少间隔 40 毫秒，低于网关每秒 32 帧的上限。 */
    private static final long REQUEST_SPACING_NANOS = TimeUnit.MILLISECONDS.toNanos(40);
    /** 查询当前活动及个人次数。 */
    private static final String INFO = "guild.worldboss.info";
    /** 主城图标读取当前角色区服的活动时段。 */
    private static final String SCHEDULE = "guild.worldboss.schedule";
    /** 保存世界首领独立阵容。 */
    private static final String SAVE = "guild.worldboss.formation.save";
    /** 对实际原守军发起战斗。 */
    private static final String CHALLENGE = "guild.worldboss.challenge";
    /** 对已冻结的其他公会成员发起实战。 */
    private static final String PLUNDER = "guild.worldboss.plunder";
    /** 由当前认证角色读取原结算回执。 */
    private static final String LAST = "guild.worldboss.last";
    /** 从同组活动日榜单读取可挑战角色。 */
    private static final String OPPONENTS = "guild.worldboss.opponents";
    /** 从当前角色读取攻防视角和对应战报。 */
    private static final String HISTORY = "guild.worldboss.history";
    /** 从真实世界首领对战历史读取存档二进制。 */
    private static final String REPLAY = "guild.worldboss.replay";

    /** 随机绑定的隔离 WebSocket 端口。 */
    @LocalServerPort private int port;
    /** 创建登录身份，角色本身仍经正式鉴权协议接入。 */
    @Autowired private DevelopmentLoginService login;
    /** 仅准备隔离区服和角色既有英雄，另用于核对持久邮件统计。 */
    @Autowired private JdbcTemplate jdbc;
    /** 按阶段推进上海自然日，测试退出时会恢复真实时间。 */
    @Autowired private GameClock clock;
    /** 在隔离测试事务复用真实掠夺战报压满列表，不额外改变世界首领计分。 */
    @Autowired private VideoRecorder videos;
    @Autowired private PlatformTransactionManager transactions;

    /** 仅在测试内持有的认证身份及真实持有英雄。 */
    private record Player(String id, String credential, String heroId) {}

    /** 主城在加入公会之前仍按角色区服读取日程，边界使用上海自然日。 */
    @Test
    void servesScheduleWithoutGuildMembership() throws Exception {
        at(7, 59);
        long openedAt = DAY_START - 3 * 86400;
        assertEquals(1, jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id='local-1'", openedAt));
        assertEquals(1, jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id='local-2'", DAY_START - 86400));
        var established = player("local-1", 80, 1, 5);
        var upcoming = player("local-2", 80, 1, 5);
        try (var first = new Peer(); var second = new Peer()) {
            first.authenticate(established);
            second.authenticate(upcoming);
            first.rejects("GUILD_NOT_MEMBER", INFO, GuildWorldBossSocketTest::empty);
            assertSchedule(first, "FORECAST", true, DAY_START - 86400, hour(8));
            assertSchedule(second, "FORECAST", false, DAY_START + 86400, hour(8));
            capture("schedule", first.success(SCHEDULE, GuildWorldBossSocketTest::empty));

            assertEquals(1, jdbc.update("UPDATE game_server SET opened_at_seconds=NULL WHERE id='local-1'"));
            assertSchedule(first, "FORECAST", false, 0, hour(8));
            assertEquals(1, jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id='local-1'", openedAt));
            at(8, 0);
            assertSchedule(first, "CHALLENGE", true, DAY_START - 86400, hour(14));
            at(14, 0);
            assertSchedule(first, "PLUNDER", true, DAY_START - 86400, hour(20));
            at(20, 0);
            assertSchedule(first, "IDLE", true, DAY_START - 86400, DAY_START + 86400);
            clock.setEpochSeconds(DAY_START + 86400);
            assertSchedule(second, "FORECAST", true, DAY_START + 86400, hour(8) + 86400);
        } finally {
            clock.reset();
        }
    }

    /** 跨过自然日所有时段，复验独立阵容、双榜、冻结攻防、回执及双榜发奖。 */
    @Test
    void settlesChallengePlunderAndRankMailAcrossTheOriginalActivityDay() throws Exception {
        at(7, 59);
        prepareServers();
        var attacker = player("local-1", 150, 5, 9);
        var defender = player("local-2", 80, 1, 5);
        var outsider = player(OUTSIDE_SERVER, 90, 3, 5);
        String updatedDefenderHero = createHero(defender.id(), 155, 5, 10);
        String belowMinimumHero = createHero(defender.id(), 79, 1, 5);
        try (var attackPeer = new Peer(); var defensePeer = new Peer(); var outsidePeer = new Peer()) {
            attackPeer.authenticate(attacker);
            defensePeer.authenticate(defender);
            outsidePeer.authenticate(outsider);
            attackPeer.rejects("GUILD_NOT_MEMBER", INFO, GuildWorldBossSocketTest::empty);
            String attackGuild = createGuild(attackPeer);
            String defenseGuild = createGuild(defensePeer);
            String outsideGuild = createGuild(outsidePeer);
            assertOpeningGate(defensePeer);
            var forecast = info(attackPeer);
            assertStage(forecast, "FORECAST", DAY_START, hour(8));
            assertEquals(3, forecast.getMaxChallenges());
            assertEquals(3, forecast.getMaxPlunders());
            assertEquals(80, forecast.getMinHeroLevel());
            assertEquals(6, forecast.getGuildRewardsCount());
            assertEquals(9, forecast.getPersonalRewardsCount());
            assertEquals(0, forecast.getFormation().getSlotsCount());
            capture("forecast", attackPeer.success(INFO, GuildWorldBossSocketTest::empty));

            long attackFormation = save(attackPeer, forecast, attacker.heroId());
            var readyDefense = info(defensePeer);
            defensePeer.rejects("GUILD_WORLD_BOSS_HERO_LEVEL", SAVE, frame -> frame.setFormationSave(
                    formation(readyDefense.getFormation().getVersion(), belowMinimumHero)));
            long defenseFormation = save(defensePeer, readyDefense, defender.heroId());
            long outsideFormation = save(outsidePeer, info(outsidePeer), outsider.heroId());
            var firstAttack = command(forecast, attackFormation);
            attackPeer.rejects("GUILD_WORLD_BOSS_PHASE", CHALLENGE,
                    frame -> frame.setGuildWorldBossBattleCommand(firstAttack));

            at(8, 0);
            long beforeChallenge = clock.epochSeconds();
            var challengeFrame = attackPeer.success(CHALLENGE, frame -> frame.setGuildWorldBossBattleCommand(firstAttack));
            long afterChallenge = clock.epochSeconds();
            capture("challenge", challengeFrame);
            var first = challengeFrame.getGuildWorldBossReceipt();
            assertChallenge(first, attacker.id(), 1, 0, 0);
            assertStage(first.getState(), "CHALLENGE", DAY_START, hour(14));
            long challengeStarted = first.getState().getChallengeAvailableAtSeconds() - 121;
            assertTrue(challengeStarted >= beforeChallenge && challengeStarted <= afterChallenge);
            assertSameSettlement(first, hit(attackPeer, CHALLENGE, firstAttack));
            var cooldownCommand = command(first.getState(), attackFormation);
            attackPeer.rejects("GUILD_WORLD_BOSS_COOLDOWN", CHALLENGE,
                    frame -> frame.setGuildWorldBossBattleCommand(cooldownCommand));

            var defenseBattle = hit(defensePeer, CHALLENGE, command(info(defensePeer), defenseFormation));
            assertChallenge(defenseBattle, defender.id(), 1, 0, 0);
            var outsideBattle = hit(outsidePeer, CHALLENGE, command(info(outsidePeer), outsideFormation));
            assertChallenge(outsideBattle, outsider.id(), 1, 0, 0);
            assertGroupRanking(attackPeer, outsidePeer, attacker.id(), defender.id(), outsider.id(),
                    attackGuild, defenseGuild, outsideGuild);

            at(8, 3);
            var second = hit(attackPeer, CHALLENGE, cooldownCommand);
            assertChallenge(second, attacker.id(), 2, first.getState().getPoints(), first.getDamage());
            at(8, 6);
            var third = hit(attackPeer, CHALLENGE, command(second.getState(), attackFormation));
            assertChallenge(third, attacker.id(), 3, second.getState().getPoints(), second.getState().getTotalDamage());
            attackPeer.rejects("GUILD_WORLD_BOSS_ATTEMPTS", CHALLENGE,
                    frame -> frame.setGuildWorldBossBattleCommand(command(third.getState(), attackFormation)));
            assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM game_video_replay", Long.class));

            at(13, 59);
            attackPeer.rejects("GUILD_WORLD_BOSS_PHASE", OPPONENTS, GuildWorldBossSocketTest::empty);
            at(14, 0);
            var plunderState = info(attackPeer);
            assertStage(plunderState, "PLUNDER", DAY_START, hour(20));
            attackPeer.rejects("GUILD_WORLD_BOSS_PHASE", CHALLENGE,
                    frame -> frame.setGuildWorldBossBattleCommand(command(plunderState, attackFormation)));
            save(defensePeer, info(defensePeer), updatedDefenderHero);
            assertOpponentAndIsolation(attackPeer, outsidePeer, plunderState, defender.id(), outsider.id());

            var raid = command(plunderState, attackFormation).toBuilder().setTargetRoleId(defender.id()).build();
            var plunderFrame = attackPeer.success(PLUNDER, frame -> frame.setGuildWorldBossBattleCommand(raid));
            capture("plunder", plunderFrame);
            var plunder = plunderFrame.getGuildWorldBossReceipt();
            long stolen = (defenseBattle.getState().getPoints() + 3) / 4;
            assertTrue(stolen > 0);
            assertEquals("PLUNDER", plunder.getKind());
            assertEquals(stolen, plunder.getAddedPoints());
            assertEquals(plunderState.getPoints() + stolen, plunder.getState().getPoints());
            assertEquals(defenseBattle.getState().getPoints() - stolen, info(defensePeer).getPoints());
            assertEquals(1, plunder.getState().getUsedPlunders());
            assertEquals(plunderState.getTotalDamage(), plunder.getState().getTotalDamage());
            assertEquals(List.of(80), plunder.getReplay().getUnitsList().stream().filter(unit -> unit.getFaction() == 2)
                    .map(GameProtocol.BattleReplayUnit::getLevel).toList());
            assertSameSettlement(plunder, hit(attackPeer, PLUNDER, raid));
            assertHistoryAndReplay(attackPeer, defensePeer, outsidePeer, attacker.id(), defender.id(), plunder);
            assertVideoPlunder(attackPeer, defensePeer, attacker.id(), defender.id(), plunder);

            at(19, 59);
            assertEquals(0, rankMail(attackPeer).size());
            assertEquals(0, rankMail(defensePeer).size());
            assertEquals(0, rankMail(outsidePeer).size());
            at(20, 0);
            assertStage(info(attackPeer), "IDLE", DAY_START, DAY_START + 86400);
            attackPeer.rejects("GUILD_WORLD_BOSS_PHASE", OPPONENTS, GuildWorldBossSocketTest::empty);
            assertRankMail(attackPeer, attacker.id());
            assertRankMail(defensePeer, defender.id());
            assertRankMail(outsidePeer, outsider.id());
            attackPeer.close();
            assertReconnect(attacker, plunder);

            clock.setEpochSeconds(DAY_START + 86400);
            var nextDay = info(defensePeer);
            assertStage(nextDay, "FORECAST", DAY_START + 86400, hour(8) + 86400);
            assertEquals(0, nextDay.getPoints());
            assertEquals(0, nextDay.getUsedChallenges());
            assertEquals(0, nextDay.getUsedPlunders());
            assertEquals(2, nextDay.getFormation().getVersion());
            assertEquals(0, rank(defensePeer, "PERSONAL").getEntriesCount());
            assertFalse(defensePeer.success(LAST, GuildWorldBossSocketTest::empty).getGuildWorldBossLast().hasReceipt());
            assertEquals(2, rankMail(defensePeer).size());
        } finally {
            clock.reset();
        }
    }

    /** 两个同组异服角色只有攻方入馆，守方虽能读原私有记录，仍不能借录像馆跨服读取。 */
    private void assertVideoPlunder(Peer attacker, Peer defender, String first, String second,
                                    GuildWorldBossReceipt original) throws Exception {
        var query = GameProtocol.VideoHallRequest.newBuilder().setVideoType(2).build();
        var hall = attacker.success("video.hall", frame -> frame.setVideoHallRequest(query)).getVideoHallState();
        assertEquals(1, hall.getEntriesCount());
        var row = hall.getEntries(0);
        assertEquals(2, row.getVideoType());
        assertEquals(first, row.getAttacker().getRoleId());
        assertEquals(second, row.getDefender().getRoleId());
        var own = attacker.success("video.personal", frame -> frame.setVideoPersonalRequest(
                GameProtocol.VideoPersonalRequest.newBuilder().setKind(1))).getVideoPersonalState();
        assertEquals(1, own.getEntriesCount());
        assertEquals(row.getReplayId(), own.getEntries(0).getReplayId());
        var replay = GameProtocol.VideoReplayRequest.newBuilder().setEntryId(row.getEntryId()).build();
        assertEquals(original.getReplay(), attacker.success("video.replay", frame -> frame.setVideoReplayRequest(replay))
                .getVideoReplayState().getBattleReport());
        assertEquals(0, defender.success("video.hall", frame -> frame.setVideoHallRequest(query))
                .getVideoHallState().getEntriesCount());
        defender.rejects("VIDEO_ENTRY_NOT_FOUND", "video.replay", frame -> frame.setVideoReplayRequest(replay));

        // 同一对角色的掠夺不应用竞技场过滤。用同一秒的 30 条新入列覆盖首条，验证顺序和回收。
        var from = participant(row.getAttacker());
        var to = participant(row.getDefender());
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            for (int index = 0; index < 30; index++) {
                videos.plunder("local-1", from, to, original.getReplay(), row.getWon(), row.getCreatedAtSeconds());
            }
        });
        var full = attacker.success("video.hall", frame -> frame.setVideoHallRequest(query)).getVideoHallState();
        assertEquals(30, full.getEntriesCount());
        assertTrue(full.getEntriesList().stream().noneMatch(item -> row.getReplayId().equals(item.getReplayId())));
        assertEquals(30L, jdbc.queryForObject("SELECT COUNT(*) FROM game_video_replay", Long.class));
    }

    /** 从真实回包提取本场已冻结的角色资料。 */
    private static Participant participant(GameProtocol.VideoParticipant player) {
        return new Participant(player.getRoleId(), player.getName(), player.getLevel(), player.getAvatarId(),
                player.getBorderId(), player.hasPower() ? Math.toIntExact(player.getPower()) : null);
    }

    /** 两个开发区服和一个外组服使用各自的权威开服时间；二服先模拟待开放。 */
    private void prepareServers() {
        long matureOpening = DAY_START - 3 * 86400L + 5400;
        assertEquals(1, jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id='local-1'", matureOpening));
        assertEquals(1, jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id='local-2'", DAY_START - 86400));
        jdbc.update("""
                INSERT INTO game_server(id,region_id,region_name,server_name,enabled,opened_at_seconds)
                VALUES (?,?,?,?,TRUE,?)
                """, OUTSIDE_SERVER, "outside", "隔离外组", "外组一服", matureOpening);
    }

    /** 校验未来资格与未知开服时间均阻止出战，随后推进同一隔离区服的准备条件。 */
    private void assertOpeningGate(Peer peer) throws Exception {
        var notYet = info(peer);
        assertFalse(notYet.getEligible());
        assertEquals(DAY_START + 86400, notYet.getEligibleAtSeconds());
        peer.rejects("GUILD_WORLD_BOSS_LOCKED", CHALLENGE,
                frame -> frame.setGuildWorldBossBattleCommand(command(notYet, 0)));
        assertEquals(1, jdbc.update("UPDATE game_server SET opened_at_seconds=NULL WHERE id='local-2'"));
        assertEquals(0, info(peer).getEligibleAtSeconds());
        assertFalse(info(peer).getEligible());
        assertEquals(1, jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id='local-2'", DAY_START - 2 * 86400L + 5400));
        assertTrue(info(peer).getEligible());
        assertEquals(DAY_START, info(peer).getEligibleAtSeconds());
    }

    /** 两个同组逻辑区服同时上榜，外组只看到自身的角色与公会。 */
    private static void assertGroupRanking(Peer inside, Peer outside, String attackId, String defenseId, String outsideId,
                                           String attackGuild, String defenseGuild, String outsideGuild) throws Exception {
        var personalFrame = inside.success("guild.worldboss.ranking", frame -> frame.setGuildWorldBossRankQuery(
                GameProtocol.GuildWorldBossRankQuery.newBuilder().setKind("PERSONAL")));
        capture("personal-ranking", personalFrame);
        var personal = personalFrame.getGuildWorldBossRanking();
        assertEquals(attackId, personal.getPersonal().getId());
        assertTrue(personal.getPersonal().getRank() > 0);
        assertEquals(Set.of(attackId, defenseId), personal.getEntriesList().stream()
                .map(GameProtocol.GuildWorldBossRankEntry::getId).collect(Collectors.toSet()));
        var guildFrame = inside.success("guild.worldboss.ranking", frame -> frame.setGuildWorldBossRankQuery(
                GameProtocol.GuildWorldBossRankQuery.newBuilder().setKind("GUILD")));
        capture("guild-ranking", guildFrame);
        assertEquals(Set.of(attackGuild, defenseGuild), guildFrame.getGuildWorldBossRanking().getEntriesList().stream()
                .map(GameProtocol.GuildWorldBossRankEntry::getId).collect(Collectors.toSet()));
        assertEquals(List.of(outsideId), rank(outside, "PERSONAL").getEntriesList().stream()
                .map(GameProtocol.GuildWorldBossRankEntry::getId).toList());
        assertEquals(List.of(outsideGuild), rank(outside, "GUILD").getEntriesList().stream()
                .map(GameProtocol.GuildWorldBossRankEntry::getId).toList());
    }

    /** 对手只来自同组，防守阵容须保留挑战当时的真实英雄。 */
    private static void assertOpponentAndIsolation(Peer inside, Peer outside, GuildWorldBossState state,
                                                    String defender, String outsider) throws Exception {
        var opponents = inside.success(OPPONENTS, GuildWorldBossSocketTest::empty);
        capture("opponents", opponents);
        var entries = opponents.getGuildWorldBossOpponents().getEntriesList();
        assertEquals(List.of(defender), entries.stream().map(GameProtocol.GuildWorldBossOpponent::getRoleId).toList());
        assertEquals(80, entries.getFirst().getLineup(0).getLevel());
        assertEquals(0, outside.success(OPPONENTS, GuildWorldBossSocketTest::empty).getGuildWorldBossOpponents().getEntriesCount());
        var crossGroup = command(state, state.getFormation().getVersion()).toBuilder().setTargetRoleId(outsider).build();
        inside.rejects("GUILD_WORLD_BOSS_OPPONENT_CHANGED", PLUNDER, frame -> frame.setGuildWorldBossBattleCommand(crossGroup));
    }

    /** 双方查看同一场实战，确认攻守积分符号、新记录清理和外组读取限制。 */
    private static void assertHistoryAndReplay(Peer attacker, Peer defender, Peer outsider, String attackId,
                                               String defenseId, GuildWorldBossReceipt receipt) throws Exception {
        assertTrue(info(attacker).getHasNewRecord());
        assertTrue(info(defender).getHasNewRecord());
        var attackHistory = attacker.success(HISTORY, GuildWorldBossSocketTest::empty);
        var defenseHistory = defender.success(HISTORY, GuildWorldBossSocketTest::empty);
        capture("history", defenseHistory);
        var attackRow = attackHistory.getGuildWorldBossHistory().getEntriesList().getFirst();
        var defenseRow = defenseHistory.getGuildWorldBossHistory().getEntriesList().getFirst();
        assertEquals(receipt.getBattleId(), attackRow.getRecordId());
        assertEquals(receipt.getBattleId(), defenseRow.getRecordId());
        assertEquals(defenseId, attackRow.getOpponentRoleId());
        assertEquals(attackId, defenseRow.getOpponentRoleId());
        assertTrue(attackRow.getMadeAttack());
        assertTrue(attackRow.getWon());
        assertFalse(defenseRow.getMadeAttack());
        assertFalse(defenseRow.getWon());
        assertEquals(receipt.getAddedPoints(), attackRow.getPointsDelta());
        assertEquals(-receipt.getAddedPoints(), defenseRow.getPointsDelta());
        assertFalse(info(attacker).getHasNewRecord());
        assertFalse(info(defender).getHasNewRecord());
        Consumer<Frame.Builder> replay = frame -> frame.setGuildWorldBossReplayQuery(GameProtocol.GuildWorldBossReplayQuery
                .newBuilder().setRecordId(receipt.getBattleId()));
        var replayFrame = defender.success(REPLAY, replay);
        assertEquals(receipt.getReplay(), replayFrame.getArenaReplay());
        capture("replay", replayFrame);
        assertEquals(receipt.getReplay(), attacker.success(REPLAY, replay).getArenaReplay());
        outsider.rejects("GUILD_WORLD_BOSS_REPLAY_MISSING", REPLAY, replay);
    }

    /** 新连接从原存档恢复最后一次主动出战，不额外增加次数。 */
    private void assertReconnect(Player attacker, GuildWorldBossReceipt original) throws Exception {
        try (var resumed = new Peer()) {
            resumed.authenticate(attacker);
            var lastFrame = resumed.success(LAST, GuildWorldBossSocketTest::empty);
            assertSameSettlement(original, lastFrame.getGuildWorldBossLast().getReceipt());
            capture("last", lastFrame);
        }
    }

    /** 等待后台真实投递两份邮件，确认附件并从玩家邮箱提取奖励。 */
    private void assertRankMail(Peer peer, String roleId) throws Exception {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(12);
        var entries = rankMail(peer);
        while (entries.size() < 2 && System.nanoTime() < deadline) {
            Thread.sleep(45);
            entries = rankMail(peer);
        }
        assertEquals(2, entries.size());
        assertEquals(Set.of("世界首领公会排名奖励", "世界首领个人排名奖励"),
                entries.stream().map(MailEntry::getTitle).collect(Collectors.toSet()));
        for (var entry : entries) {
            assertTrue(entry.getHasAttachments());
            var detail = peer.success("mail.change", frame -> frame.setMailCommand(GameProtocol.MailCommand.newBuilder()
                    .setRequestId(id()).setAction("OPEN").setMailId(entry.getId()))).getMailboxReceipt().getDetail();
            assertFalse(detail.getAttachmentsList().isEmpty());
            if (entry.getTitle().contains("个人")) {
                assertTrue(detail.getAttachmentsList().stream().anyMatch(item -> item.getItemId() == CONTRIBUTION));
                assertTrue(detail.getAttachmentsList().stream().anyMatch(item -> item.getItemId() == PERSONAL_TITLE));
            }
        }
        long before = inventory(roleId, CONTRIBUTION);
        var claimed = peer.success("mail.change", frame -> frame.setMailCommand(GameProtocol.MailCommand.newBuilder()
                .setRequestId(id()).setAction("CLAIM_ALL"))).getMailboxReceipt();
        assertTrue(claimed.hasNotice());
        assertEquals(1000, inventory(roleId, CONTRIBUTION) - before);
        assertTrue(rankMail(peer).stream().allMatch(MailEntry::getClaimed));
        assertEquals(2L, jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_guild_world_boss_prize WHERE role_id=? AND start_at=? AND sent=TRUE
                """, Long.class, roleId, DAY_START));
    }

    /** 读取已经真实投递到玩家邮箱的世界首领奖励摘要。 */
    private static List<MailEntry> rankMail(Peer peer) throws Exception {
        return peer.success("mail.list", GuildWorldBossSocketTest::empty).getMailboxState().getEntriesList().stream()
                .filter(entry -> entry.getTitle().startsWith("世界首领")).toList();
    }

    /** 读取已提交的真实堆叠物品数量，零表示尚未到账。 */
    private long inventory(String roleId, int itemId) {
        return jdbc.queryForObject("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=?",
                Long.class, roleId, itemId);
    }

    /** 核对真实战斗伤害、向上折算积分和双守军的 64 位生命。 */
    private static void assertChallenge(GuildWorldBossReceipt receipt, String roleId, int attempts, long oldPoints,
                                        long oldDamage) {
        assertEquals("CHALLENGE", receipt.getKind());
        assertEquals(roleId, receipt.getRoleId());
        assertEquals(attempts, receipt.getState().getUsedChallenges());
        assertTrue(receipt.getDamage() > 0);
        assertEquals((receipt.getDamage() + 99) / 100, receipt.getAddedPoints());
        assertEquals(oldPoints + receipt.getAddedPoints(), receipt.getState().getPoints());
        assertEquals(oldDamage + receipt.getDamage(), receipt.getState().getTotalDamage());
        var defenders = receipt.getReplay().getUnitsList().stream().filter(unit -> unit.getFaction() == 2).toList();
        assertEquals(List.of(6, 7), defenders.stream().map(GameProtocol.BattleReplayUnit::getPosition).toList());
        assertTrue(defenders.stream().allMatch(unit -> unit.getMaxHp() > 999_999_999_999_999L));
    }

    /** 重试回执允许刷新状态，交易身份、增量、战报和次数应与原结果一致。 */
    private static void assertSameSettlement(GuildWorldBossReceipt expected, GuildWorldBossReceipt actual) {
        assertEquals(expected.getRequestId(), actual.getRequestId());
        assertEquals(expected.getBattleId(), actual.getBattleId());
        assertEquals(expected.getDamage(), actual.getDamage());
        assertEquals(expected.getAddedPoints(), actual.getAddedPoints());
        assertEquals(expected.getReplay(), actual.getReplay());
        assertEquals(expected.getState().getUsedChallenges(), actual.getState().getUsedChallenges());
        assertEquals(expected.getState().getUsedPlunders(), actual.getState().getUsedPlunders());
    }

    /** 确认服务器在边界切换活动阶段和下一阶段时间。 */
    private static void assertStage(GuildWorldBossState state, String stage, long start, long next) {
        assertTrue(state.getEligible());
        assertEquals(stage, state.getStage());
        assertEquals(start, state.getRoundStartSeconds());
        assertEquals(start + 86400, state.getRoundEndSeconds());
        assertEquals(next, state.getNextStageTime());
    }

    /** 校验轻量日程应答只取所在区服，区分阶段边界与首次开放时刻。 */
    private static void assertSchedule(Peer peer, String stage, boolean eligible, long eligibleAt, long next) throws Exception {
        var reply = peer.success(SCHEDULE, GuildWorldBossSocketTest::empty);
        assertTrue(reply.hasGuildWorldBossSchedule());
        var schedule = reply.getGuildWorldBossSchedule();
        assertEquals(stage, schedule.getStage());
        assertEquals(eligible, schedule.getEligible());
        assertEquals(eligibleAt, schedule.getEligibleAtSeconds());
        assertEquals(next, schedule.getNextStageTime());
    }

    /** 创建实际登录身份；隔离库只把角色等级与资金置于可参加范围。 */
    private Player player(String server, int heroLevel, int heroStage, int heroStar) {
        var identity = login.login("world_boss_" + id().substring(0, 8), server);
        String roleId = identity.role().id();
        jdbc.update("UPDATE game_role SET role_level=60,diamonds=1000 WHERE id=?", roleId);
        String heroId = createHero(roleId, heroLevel, heroStage, heroStar);
        return new Player(roleId, identity.session().accessToken(), heroId);
    }

    /** 为指定角色准备已接入技能和成长的原英雄实例，所有实际布阵仍走玩家协议。 */
    private String createHero(String roleId, int level, int stage, int star) {
        String heroId = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105008,?,?,?)",
                heroId, roleId, level, star, stage);
        return heroId;
    }

    /** 从正常公会创建回包读取持久公会 ID。 */
    private static String createGuild(Peer peer) throws Exception {
        return peer.success("guild.change", frame -> frame.setGuildChangeRequest(GameProtocol.GuildChangeRequest.newBuilder()
                .setRequestId(id()).setAction("CREATE").setName("首领联调" + id().substring(0, 8))))
                .getGuildState().getGuild().getId();
    }

    /** 保存一个真实英雄的世界首领阵容，并截取可用于客户端接包的成功帧。 */
    private static long save(Peer peer, GuildWorldBossState state, String heroId) throws Exception {
        var result = peer.success(SAVE, frame -> frame.setFormationSave(formation(state.getFormation().getVersion(), heroId)));
        if (state.getFormation().getVersion() == 0) {
            capture("formation", result);
        }
        var formation = result.getGuildWorldBossFormationSaved().getFormation();
        assertEquals(heroId, formation.getSlots(0).getHeroId());
        return formation.getVersion();
    }

    /** 将隔离角色的真实英雄置于阵型一可用阵位，使用当前阵容的持久版本。 */
    private static GameProtocol.FormationSave formation(long expectedVersion, String heroId) {
        return GameProtocol.FormationSave.newBuilder().setRequestId(id()).setExpectedVersion(expectedVersion)
                .setFormationId(1).addSlots(GameProtocol.FormationSlot.newBuilder().setPosition(2).setHeroId(heroId)).build();
    }

    /** 从服务端页面快照构造带唯一业务号的本次出战命令。 */
    private static GuildWorldBossBattleCommand command(GuildWorldBossState state, long formationVersion) {
        return GuildWorldBossBattleCommand.newBuilder().setRequestId(id()).setGuildId(state.getGuildId())
                .setFormationVersion(formationVersion).setRoundStartSeconds(state.getRoundStartSeconds()).build();
    }

    /** 发出真实挑战或掠夺请求，返回已经提交的结算回包。 */
    private static GuildWorldBossReceipt hit(Peer peer, String name, GuildWorldBossBattleCommand command) throws Exception {
        return peer.success(name, frame -> frame.setGuildWorldBossBattleCommand(command)).getGuildWorldBossReceipt();
    }

    /** 读取当前认证角色的活动资格与个人记录。 */
    private static GuildWorldBossState info(Peer peer) throws Exception {
        return peer.success(INFO, GuildWorldBossSocketTest::empty).getGuildWorldBossState();
    }

    /** 读取当前分组的个人榜或公会榜。 */
    private static GuildWorldBossRanking rank(Peer peer, String kind) throws Exception {
        return peer.success("guild.worldboss.ranking", frame -> frame.setGuildWorldBossRankQuery(
                GameProtocol.GuildWorldBossRankQuery.newBuilder().setKind(kind))).getGuildWorldBossRanking();
    }

    /** 把绝对游戏时间推进到指定的上海时分。 */
    private void at(int hour, int minute) {
        clock.setEpochSeconds(hour(hour) + minute * 60L);
    }

    /** 当前测试上海自然日的整点 Unix 秒。 */
    private static long hour(int hour) {
        return DAY_START + hour * 3600L;
    }

    /** 可选导出真实服务器二进制响应，方便 TypeScript 对同一组消息复验。 */
    private static void capture(String name, Frame frame) throws Exception {
        String directory = System.getProperty("mxzg.test.world-boss.fixture-directory");
        if (directory != null) {
            var path = Files.createDirectories(Path.of(directory)).resolve("world-boss-" + name + ".pb");
            Files.write(path, frame.toByteArray());
        }
    }

    /** 为没有参数的业务使用协议规定的 Empty 请求载荷。 */
    private static void empty(Frame.Builder frame) {
        frame.setEmpty(GameProtocol.Empty.getDefaultInstance());
    }

    /** 生成服务端认可的规范协议编号。 */
    private static String id() {
        return UUID.randomUUID().toString();
    }

    /** 使用 JDK WebSocket 和真实 Protobuf 信封的玩家测试连接。 */
    private final class Peer implements WebSocket.Listener, AutoCloseable {
        /** 测试连接独占并负责关闭的 JDK 客户端。 */
        private final HttpClient client = HttpClient.newHttpClient();
        /** 接收线程向断言线程交付解析后的信封。 */
        private final BlockingQueue<Frame> frames = new LinkedBlockingQueue<>();
        /** 只在接收回调使用，完整报文送入队列后清空。 */
        private final ByteArrayOutputStream fragments = new ByteArrayOutputStream();
        /** 已按实际游戏子协议完成握手的连接。 */
        private final WebSocket socket;
        /** 鉴权完成后由服务器签发，后续请求沿用实际值。 */
        private String connectionId;
        /** 最近一次发送的单调时间，单位纳秒；仅由断言线程更新。 */
        private long lastRequestAtNanos = System.nanoTime() - REQUEST_SPACING_NANOS;
        /** 已主动断开时跳过资源块再次关闭。 */
        private boolean closed;

        /** 连接 Spring 测试实例的本机随机端口。 */
        private Peer() {
            socket = client.newWebSocketBuilder().subprotocols(GameProtocolCodec.SUBPROTOCOL)
                    .connectTimeout(Duration.ofSeconds(5))
                    .buildAsync(URI.create("ws://127.0.0.1:" + port + "/api/v1/game/socket"), this).join();
        }

        /** 启动 JDK 接收窗口。 */
        @Override
        public void onOpen(WebSocket connection) {
            connection.request(1);
        }

        /** 合并二进制片段并解析为客户端实际接收的 Protobuf 信封。 */
        @Override
        public CompletionStage<?> onBinary(WebSocket connection, ByteBuffer part, boolean last) {
            byte[] data = new byte[part.remaining()];
            part.get(data);
            fragments.writeBytes(data);
            if (last) {
                try {
                    frames.add(Frame.parseFrom(fragments.toByteArray()));
                } catch (Exception failure) {
                    throw new AssertionError("世界首领二进制应答无法解码", failure);
                }
                fragments.reset();
            }
            connection.request(1);
            return null;
        }

        /** 持有效测试身份完成真实会话鉴权。 */
        private void authenticate(Player player) throws Exception {
            var accepted = success("session.authenticate", frame -> frame.setAuthenticate(GameProtocol.Authenticate
                    .newBuilder().setAccessToken(player.credential()).setClientInstanceId(id()))).getAccepted();
            assertEquals(player.id(), accepted.getRoleId());
            connectionId = accepted.getConnectionId();
        }

        /** 返回成功应答，同时把错误码带到失败断言。 */
        private Frame success(String name, Consumer<Frame.Builder> write) throws Exception {
            var response = request(name, write);
            assertTrue(response.getOk(), () -> name + " " + response.getError().getCode());
            return response;
        }

        /** 检查服务器实际拒绝的业务错误码。 */
        private void rejects(String error, String name, Consumer<Frame.Builder> write) throws Exception {
            var response = request(name, write);
            assertFalse(response.getOk());
            assertEquals(error, response.getError().getCode());
        }

        /** 按网关允许速率发送二进制请求并匹配传输号，跳过合法服务器事件。 */
        private Frame request(String name, Consumer<Frame.Builder> write) throws Exception {
            var frame = Frame.newBuilder().setVersion(1).setKind("request").setName(name).setId(id());
            if (connectionId != null) {
                frame.setConnectionId(connectionId);
            }
            write.accept(frame);
            long delay = REQUEST_SPACING_NANOS - (System.nanoTime() - lastRequestAtNanos);
            if (delay > 0) {
                TimeUnit.NANOSECONDS.sleep(delay);
            }
            lastRequestAtNanos = System.nanoTime();
            socket.sendBinary(frame.build().toByteString().asReadOnlyByteBuffer(), true).get(5, TimeUnit.SECONDS);
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
            Frame response;
            do {
                response = frames.poll(Math.max(0, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
                assertNotNull(response, "世界首领 WebSocket 回包超时：" + name);
            } while ("event".equals(response.getKind()));
            assertEquals("response", response.getKind());
            assertEquals(name, response.getName());
            assertEquals(frame.getId(), response.getId());
            if ("video.replay".equals(name) && response.getOk()) {
                VideoSocketFrames.sample("video.replay-plunder", frame.build().toByteArray(), response.toByteArray());
            }
            return response;
        }

        /** 干净关闭独立测试客户端和长连接。 */
        @Override
        public void close() {
            if (!closed) {
                closed = true;
                socket.abort();
                client.close();
            }
        }
    }
}
