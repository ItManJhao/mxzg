/**
 * 在隔离 H2 上通过真实二进制 WebSocket 验证公会副本挑战、购买和榜单。
 * 用角色夹具和临界血量安排并发，战斗、发奖、任务、重连回执均使用生产入口。
 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplayUnit;
import com.funsgamex.mxzg.protocol.GameProtocol.FormationSave;
import com.funsgamex.mxzg.protocol.GameProtocol.FormationSlot;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import com.funsgamex.mxzg.protocol.GameProtocol.GuildDungeonChallenge;
import com.funsgamex.mxzg.protocol.GameProtocol.GuildDungeonPurchase;
import com.funsgamex.mxzg.protocol.GameProtocol.GuildDungeonReceipt;
import com.funsgamex.mxzg.protocol.GameProtocol.GuildDungeonState;
import com.funsgamex.mxzg.protocol.GameProtocol.GuildHistoryState;
import com.funsgamex.mxzg.protocol.GameProtocol.QuestTask;
import com.funsgamex.mxzg.protocol.GameProtocol.Snapshot;
import com.funsgamex.mxzg.time.GameClock;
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
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "spring.datasource.url=jdbc:h2:mem:guild_dungeon_socket;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false",
    "mxzg.rainbow-maintenance.enabled=false", "mxzg.arena-maintenance.enabled=false",
    "mxzg.idle-activity-maintenance.enabled=false", "mxzg.trial-maintenance.enabled=false",
    "mxzg.dreamland-maintenance.enabled=false", "mxzg.guild-dungeon-maintenance.interval-millis=250"
})
@ActiveProfiles("local")
class GuildDungeonSocketTest {
    /** 上海自然日晚十一点，给实际运行时钟保留足够的测试窗口。 */
    private static final long START = Instant.parse("2026-11-30T15:00:00Z").getEpochSecond();
    /** 上海当天的零点边界，测试显式将服务器时钟推进到此。 */
    private static final long NEXT_DAY = Instant.parse("2026-11-30T16:00:00Z").getEpochSecond();
    /** 首领战实际到账的公会贡献道具。 */
    private static final int MEDAL = 901301;
    /** 每日副本挑战任务的策划编号。 */
    private static final int DAILY_CHALLENGE = 7;
    /** 首个副本击杀成就的策划编号。 */
    private static final int ACHIEVEMENT_KILL = 113500;
    /** 首个击杀成就需先领取已实际完成的入会任务。 */
    private static final int ACHIEVEMENT_JOIN = 104100;
    /** 查询公会首领与角色挑战资格。 */
    private static final String INFO = "guild.dungeon.info";
    /** 保存独立阵容。 */
    private static final String SAVE = "guild.dungeon.formation.save";
    /** 通过权威首领和阵容版本发起挑战。 */
    private static final String CHALLENGE = "guild.dungeon.challenge";
    /** 读取当前角色在本公会的最近回执。 */
    private static final String LAST = "guild.dungeon.last";
    /** 读取本公会当前首领的完整伤害排行和本人榜项。 */
    private static final String RANKING = "guild.dungeon.ranking";
    /** 确认当前上海自然日和购买价后增加一次挑战。 */
    private static final String BUY = "guild.dungeon.buy";
    /** 查询大厅历史，区分击杀和普通挑战。 */
    private static final String HISTORY = "guild.history";

    /** 测试应用的随机握手端口。 */
    @LocalServerPort private int port;
    /** 为隔离角色建立有效鉴权身份。 */
    @Autowired private DevelopmentLoginService login;
    /** 准备独立库英雄和首领争抢的临界血量。 */
    @Autowired private JdbcTemplate jdbc;
    /** 测试推进上海自然日，结束时恢复时钟。 */
    @Autowired private GameClock clock;

    /** 私有凭证用于鉴权，单人阵容使用夹具预置的同一名自有英雄。 */
    private record Player(String roleId, String token, String heroId) {}

    /** 核对独立验证角色的金币、贡献和统一资产版本。 */
    private record Wallet(long gold, long medals, long revision) {}

    /** 匹配已经发出的请求和它的实际 WebSocket 应答。 */
    private record PendingReply(String name, String id, CompletableFuture<WebSocket> sent) {}

    /** 两名成员接续挑战共享残血，同次争抢仅一人结算并在重连后读取冻结战报。 */
    @Test
    void sharesBossHealthAndSettlesOneConcurrentKillAcrossReconnect() throws Exception {
        clock.setEpochSeconds(START);
        try (var leaderPeer = new Peer(); var memberPeer = new Peer()) {
            var leader = player();
            var member = player();
            var initialLeader = leaderPeer.authenticate(leader);
            memberPeer.authenticate(member);
            memberPeer.rejects("GUILD_NOT_MEMBER", INFO, GuildDungeonSocketTest::empty);
            memberPeer.rejects("GUILD_NOT_MEMBER", HISTORY, GuildDungeonSocketTest::empty);
            String guild = join(leaderPeer, memberPeer, member);
            var joined = history(memberPeer);
            assertEquals(1, joined.getEntriesCount());
            assertEquals("APPROVE_JOIN", joined.getEntries(0).getEventKind());
            assertEquals(2, joined.getEntries(0).getActorPosition());
            claimJoin(leaderPeer);
            claimJoin(memberPeer);
            var start = info(leaderPeer);
            assertEquals(guild, start.getGuildId());
            assertEquals(1, start.getBoss().getId());
            assertEquals(1_000_000, start.getBoss().getHp());
            assertEquals(start.getBoss().getMaxHp(), start.getBoss().getHp());
            assertEquals(2, start.getRemainingAttempts());
            assertEquals(NEXT_DAY, start.getResetAtSeconds());
            assertFalse(last(leaderPeer).hasReceipt());
            assertFalse(last(memberPeer).hasReceipt());
            var noFormation = challenge(start, start.getFormation().getVersion());
            leaderPeer.rejects("GUILD_DUNGEON_FORMATION_EMPTY", CHALLENGE,
                    frame -> frame.setGuildDungeonChallenge(noFormation));

            var leaderMainSlots = List.of(slot(3, leader));
            leaderPeer.success("formation.save", frame -> frame.setFormationSave(
                    formation(initialLeader.getMainFormation().getVersion(), leaderMainSlots)));
            long leaderLineup = save(leaderPeer, start, List.of(slot(2, leader)));
            long memberLineup = save(memberPeer, info(memberPeer), List.of(slot(2, member)));

            var firstCommand = challenge(info(leaderPeer), leaderLineup);
            var first = hit(leaderPeer, firstCommand);
            assertPartial(first, start.getBoss().getHp(), start.getBoss().getMaxHp());
            assertEquals(1, first.getState().getUsedAttempts());
            assertEquals(leaderMainSlots, leaderPeer.synchronize(first.getAssetRevision()).getMainFormation().getSlotsList());
            assertTrue(first.getReplay().getUnitsList().stream()
                    .anyMatch(unit -> unit.getFaction() == 1 && unit.getPosition() == 2));
            assertEquals(1, daily(leaderPeer));
            assertFalse(last(memberPeer).hasReceipt());
            var afterFirst = info(memberPeer);
            assertEquals(first.getState().getBoss(), afterFirst.getBoss());
            assertEquals(first.getState().getVersion(), afterFirst.getVersion());
            assertEquals(2, afterFirst.getRemainingAttempts());

            var second = hit(memberPeer, challenge(afterFirst, memberLineup));
            assertPartial(second, afterFirst.getBoss().getHp(), start.getBoss().getMaxHp());
            assertEquals(second.getState().getBoss(), info(leaderPeer).getBoss());
            assertEquals(1, daily(memberPeer));
            assertEquals(joined, history(leaderPeer));

            // 前两战由引擎打出真实残血。为稳定复现竞争，只把隔离库的当前首领设到最后一击。
            assertEquals(1, jdbc.update("UPDATE game_guild_dungeon_state SET hp=1 WHERE guild_id=? AND boss_id=1", guild));
            var critical = info(leaderPeer);
            var leaderWallet = wallet(leaderPeer.synchronize(first.getAssetRevision()));
            var memberWallet = wallet(memberPeer.synchronize(second.getAssetRevision()));
            int leaderMails = mails(leaderPeer);
            int memberMails = mails(memberPeer);
            var leaderCommand = challenge(critical, leaderLineup);
            var memberCommand = challenge(critical, memberLineup);
            long started = clock.epochSeconds();
            var leaderPending = leaderPeer.send(CHALLENGE, frame -> frame.setGuildDungeonChallenge(leaderCommand));
            var memberPending = memberPeer.send(CHALLENGE, frame -> frame.setGuildDungeonChallenge(memberCommand));
            CompletableFuture.allOf(leaderPending.sent(), memberPending.sent()).get(5, TimeUnit.SECONDS);
            var leaderReply = leaderPeer.receive(leaderPending);
            var memberReply = memberPeer.receive(memberPending);
            assertTrue(leaderReply.getOk() ^ memberReply.getOk());

            boolean leaderWon = leaderReply.getOk();
            var winningReply = leaderWon ? leaderReply : memberReply;
            var won = winningReply.getGuildDungeonReceipt();
            var rejected = leaderWon ? memberReply : leaderReply;
            assertEquals("GUILD_DUNGEON_CHANGED", rejected.getError().getCode());
            assertEquals(leaderWon ? leader.roleId() : member.roleId(), won.getRoleId());
            assertTrue(won.getKilled());
            assertEquals(1, boss(won).getInitialHp());
            assertEquals(0, boss(won).getFinalHp());
            assertEquals(2, won.getState().getBoss().getId());
            assertEquals(2_000_000, won.getState().getBoss().getHp());
            assertTrue(won.getState().getChallengeOpen());
            assertEquals(critical.getVersion() + 1, won.getState().getVersion());
            assertEquals(2, won.getState().getUsedAttempts());
            assertEquals(0, won.getState().getRemainingAttempts());
            assertParticipationReward(won);

            var winner = leaderWon ? leaderPeer : memberPeer;
            var loser = leaderWon ? memberPeer : leaderPeer;
            var killedHistory = history(loser);
            assertEquals(2, killedHistory.getEntriesCount());
            var kill = killedHistory.getEntries(0);
            assertEquals(2, kill.getSeq());
            assertEquals("DUNGEON_KILL", kill.getEventKind());
            assertEquals(won.getReplay().getAttackerName(), kill.getActorName());
            assertEquals(leaderWon ? 2 : 0, kill.getActorPosition());
            assertTrue(kill.hasReferenceId());
            assertEquals(start.getBoss().getTemplateId(), kill.getReferenceId());
            assertFalse(kill.hasTargetName());
            assertTrue(kill.getOccurredAtSeconds() >= started && kill.getOccurredAtSeconds() <= clock.epochSeconds());
            assertEquals(joined.getEntries(0), killedHistory.getEntries(1));
            var winnerWallet = leaderWon ? leaderWallet : memberWallet;
            var loserWallet = leaderWon ? memberWallet : leaderWallet;
            var repeated = leaderWon ? leaderCommand : memberCommand;
            var paid = new Wallet(winnerWallet.gold() + 20_000, winnerWallet.medals() + 10, winnerWallet.revision() + 1);
            assertEquals(paid, wallet(winner.synchronize(won.getAssetRevision())));
            assertEquals(paid, persistedWallet(leaderWon ? leader : member));
            assertEquals(loserWallet, persistedWallet(leaderWon ? member : leader));
            awaitMails(leaderPeer, leaderMails + (leaderWon ? 2 : 1));
            awaitMails(memberPeer, memberMails + (leaderWon ? 1 : 2));
            assertEquals(2, daily(winner));
            assertEquals(1, daily(loser));
            assertEquals(1, killAchievement(winner));
            assertEquals(0, killAchievement(loser));
            assertEquals(1, info(loser).getUsedAttempts());
            assertEquals(won.getState().getBoss(), info(loser).getBoss());
            var exhausted = challenge(won.getState(), won.getState().getFormation().getVersion());
            winner.rejects("GUILD_DUNGEON_ATTEMPTS", CHALLENGE, frame -> frame.setGuildDungeonChallenge(exhausted));

            winner.close();
            try (var restored = new Peer()) {
                var snapshot = restored.authenticate(leaderWon ? leader : member);
                if (leaderWon) {
                    assertEquals(leaderMainSlots, snapshot.getMainFormation().getSlotsList());
                }
                assertEquals(won.getAssetRevision(), snapshot.getRevision());
                var lastReply = restored.success(LAST, GuildDungeonSocketTest::empty);
                assertEquals(won, lastReply.getGuildDungeonLast().getReceipt());
                assertEquals(won, hit(restored, repeated));
                assertEquals(killedHistory, history(restored));
                var changed = repeated.toBuilder().setFormationVersion(repeated.getFormationVersion() + 1);
                restored.rejects("GUILD_DUNGEON_REQUEST_CONFLICT", CHALLENGE,
                        frame -> frame.setGuildDungeonChallenge(changed));
                assertEquals(wallet(snapshot), wallet(restored.synchronize(won.getAssetRevision())));
                assertEquals(leaderWon ? leaderMails + 2 : memberMails + 2, mails(restored));
                assertEquals(2, daily(restored));

                clock.setEpochSeconds(NEXT_DAY);
                var nextDay = info(restored);
                assertEquals(2, nextDay.getBoss().getId());
                assertEquals(0, nextDay.getUsedAttempts());
                assertEquals(2, nextDay.getRemainingAttempts());
                assertEquals(0, daily(restored));
                var recovered = last(restored).getReceipt();
                assertEquals(won.getBattleId(), recovered.getBattleId());
                assertEquals(won.getReplay(), recovered.getReplay());
                assertEquals(nextDay, recovered.getState());
                capture("win", winningReply);
                capture("last", lastReply);

                var nextCommand = challenge(nextDay, nextDay.getFormation().getVersion());
                var nextReply = restored.success(CHALLENGE, frame -> frame.setGuildDungeonChallenge(nextCommand));
                var nextFight = nextReply.getGuildDungeonReceipt();
                assertEquals(2, nextFight.getBossId());
                assertEquals(2_000_000, boss(nextFight).getInitialHp());
                assertEquals(nextDay.getVersion() + 1, nextFight.getState().getVersion());
                assertEquals(22_000, rewardQuantity(nextFight, 900001));
                assertEquals(12, rewardQuantity(nextFight, MEDAL));
                assertEquals(1, daily(restored));
            }
        } finally {
            clock.reset();
        }
    }

    /** 通过真实长连接读取关卡、排名和策划奖励，验证付费次数跨日及持久回执。 */
    @Test
    void displaysCurrentBossRankingAndBuysEachDailyAttemptOnce() throws Exception {
        clock.setEpochSeconds(START);
        try (var leaderPeer = new Peer(); var memberPeer = new Peer()) {
            var leader = player();
            var member = player();
            leaderPeer.authenticate(leader);
            memberPeer.authenticate(member);
            memberPeer.rejects("GUILD_NOT_MEMBER", RANKING, GuildDungeonSocketTest::empty);
            String guild = join(leaderPeer, memberPeer, member);
            var infoFrame = leaderPeer.success(INFO, GuildDungeonSocketTest::empty);
            var initial = infoFrame.getGuildDungeonState();
            capture("catalog", infoFrame);
            assertEquals(List.of(1, 2, 3, 4, 5, 6), initial.getStagesList().stream()
                    .map(GameProtocol.GuildDungeonStage::getId).toList());
            assertEquals("CURRENT", initial.getStages(0).getStatus());
            assertTrue(initial.getStagesList().subList(1, 6).stream().allMatch(row -> "LOCKED".equals(row.getStatus())));
            assertEquals(20_000, initial.getBattleRewardsList().stream().filter(item -> item.getItemId() == 900001)
                    .findFirst().orElseThrow().getQuantity());
            assertEquals(MEDAL, initial.getKillRewards(0).getItemId());
            assertEquals(200, initial.getKillRewards(0).getQuantity());
            assertEquals(7, initial.getRankRewardsCount());
            assertEquals(50, initial.getRankRewards(6).getLast());
            assertEquals(2, initial.getRemainingFreeAttempts());
            assertEquals(4, initial.getRemainingPurchases());
            assertEquals(20, initial.getNextPurchaseDiamonds());
            var empty = memberPeer.success(RANKING, GuildDungeonSocketTest::empty).getGuildDungeonDamageRanking();
            assertEquals(0, empty.getEntriesCount());
            assertEquals(0, empty.getPersonal().getRank());
            assertEquals(member.roleId(), empty.getPersonal().getRoleId());
            leaderPeer.rejects("GUILD_DUNGEON_ATTEMPTS_AVAILABLE", BUY,
                    frame -> frame.setGuildDungeonPurchase(purchase(initial, 20)));

            long lineup = save(leaderPeer, initial, List.of(slot(2, leader)));
            var first = hit(leaderPeer, challenge(info(leaderPeer), lineup));
            var second = hit(leaderPeer, challenge(first.getState(), lineup));
            long totalDamage = first.getDamage() + second.getDamage();
            var rankingFrame = memberPeer.success(RANKING, GuildDungeonSocketTest::empty);
            var ranking = rankingFrame.getGuildDungeonDamageRanking();
            capture("ranking", rankingFrame);
            assertEquals(guild, ranking.getGuildId());
            assertEquals(1, ranking.getEntriesCount());
            assertEquals(leader.roleId(), ranking.getEntries(0).getRoleId());
            assertEquals(totalDamage, ranking.getEntries(0).getDamage());
            assertEquals(ranking.getEntriesList(), info(memberPeer).getTopDamageList());
            assertEquals(0, ranking.getPersonal().getDamage());

            var available = second.getState();
            assertEquals(0, available.getRemainingFreeAttempts());
            long balance = leaderPeer.synchronize(second.getAssetRevision()).getRole().getDiamonds();
            var lowQuote = purchase(available, 19);
            leaderPeer.rejects("GUILD_DUNGEON_PURCHASE_CHANGED", BUY,
                    frame -> frame.setGuildDungeonPurchase(lowQuote));
            var firstPurchase = purchase(available, 20);
            for (int price : new int[] {20, 30, 40, 60}) {
                assertEquals(price, available.getNextPurchaseDiamonds());
                var command = price == 20 ? firstPurchase : purchase(available, price);
                var payment = leaderPeer.success(BUY, frame -> frame.setGuildDungeonPurchase(command));
                var bought = payment.getGuildDungeonPurchaseReceipt();
                if (price == 20) {
                    capture("purchase", payment);
                }
                balance -= price;
                assertEquals(price, bought.getChargedDiamonds());
                assertEquals(balance, leaderPeer.synchronize(bought.getAssetRevision()).getRole().getDiamonds());
                assertEquals(1, bought.getState().getRemainingAttempts());
                assertEquals(0, bought.getState().getRemainingFreeAttempts());
                assertEquals(available.getPurchasedAttempts() + 1, bought.getState().getPurchasedAttempts());
                assertEquals(bought, leaderPeer.success(BUY, frame -> frame.setGuildDungeonPurchase(command))
                        .getGuildDungeonPurchaseReceipt());
                available = hit(leaderPeer, challenge(bought.getState(), lineup)).getState();
                assertEquals(0, available.getRemainingAttempts());
            }
            var limit = purchase(available, 60);
            leaderPeer.rejects("GUILD_DUNGEON_PURCHASE_LIMIT", BUY, frame -> frame.setGuildDungeonPurchase(limit));
            var stale = purchase(available, 60);
            clock.setEpochSeconds(NEXT_DAY);
            var afterReset = info(leaderPeer);
            assertEquals(2, afterReset.getRemainingFreeAttempts());
            assertEquals(4, afterReset.getRemainingPurchases());
            assertEquals(20, afterReset.getNextPurchaseDiamonds());
            leaderPeer.rejects("GUILD_DUNGEON_PURCHASE_CHANGED", BUY, frame -> frame.setGuildDungeonPurchase(stale));
            var restored = leaderPeer.success(BUY, frame -> frame.setGuildDungeonPurchase(firstPurchase))
                    .getGuildDungeonPurchaseReceipt();
            assertEquals(20, restored.getChargedDiamonds());
            assertEquals(afterReset, restored.getState());
            assertEquals(balance, jdbc.queryForObject("SELECT diamonds FROM game_role WHERE id=?", Long.class,
                    leader.roleId()));
        } finally {
            clock.reset();
        }
    }

    /** 末关击杀后从满血重开，参与奖照常到账，同会或换会都不重复发首次奖励邮件。 */
    @Test
    void repeatsFinalBossWithoutRegrantingFirstKillOrRankMail() throws Exception {
        clock.setEpochSeconds(START);
        try (var leaderPeer = new Peer(); var memberPeer = new Peer()) {
            var leader = player();
            var member = player();
            jdbc.update("UPDATE game_hero SET template_id=10405009,hero_level=255,star=13 WHERE id=?", member.heroId());
            leaderPeer.authenticate(leader);
            var initial = memberPeer.authenticate(member);
            String guild = join(leaderPeer, memberPeer, member);
            int leaderMail = mails(leaderPeer);
            int initialMail = mails(memberPeer);

            // 只在隔离库定位到最后一关和最后一击，击杀及回执仍通过实际战斗处理。
            jdbc.update("INSERT INTO game_guild_dungeon_state(guild_id,boss_id,hp,version) VALUES (?,220,1,1)", guild);
            var ready = info(memberPeer);
            long maximum = ready.getBoss().getMaxHp();
            assertTrue(ready.getChallengeOpen());
            assertEquals(List.of(215, 216, 217, 218, 219, 220), ready.getStagesList().stream()
                    .map(GameProtocol.GuildDungeonStage::getId).toList());
            assertEquals("CURRENT", ready.getStages(5).getStatus());
            long lineup = save(memberPeer, ready, List.of(slot(2, member)));
            var firstCommand = challenge(ready, lineup);
            var first = hit(memberPeer, firstCommand);
            assertTrue(first.getKilled(), first::toString);
            assertEquals(220, first.getState().getBoss().getId());
            assertEquals(maximum, first.getState().getBoss().getHp());
            assertEquals(0, first.getState().getTopDamageCount());
            awaitMails(memberPeer, initialMail + 2);

            assertEquals(1, jdbc.update("UPDATE game_guild_dungeon_state SET hp=1 WHERE guild_id=? AND boss_id=220", guild));
            var secondCommand = challenge(info(memberPeer), lineup);
            var second = hit(memberPeer, secondCommand);
            assertTrue(second.getKilled(), second::toString);
            assertEquals(first.getState().getVersion() + 1, second.getState().getVersion());
            assertEquals(220, second.getState().getBoss().getId());
            assertEquals(maximum, second.getState().getBoss().getHp());
            assertEquals(2, second.getState().getUsedAttempts());
            assertEquals(0, second.getState().getTopDamageCount());
            assertEquals(first.getRewardsList(), second.getRewardsList());
            var credits = wallet(memberPeer.synchronize(second.getAssetRevision()));
            assertEquals(wallet(initial).gold() + 2 * rewardQuantity(second, 900001), credits.gold());
            assertEquals(wallet(initial).medals() + 2 * rewardQuantity(second, MEDAL), credits.medals());
            assertEquals(initialMail + 2, mails(memberPeer));
            assertEquals(leaderMail, mails(leaderPeer));
            assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM game_guild_dungeon_prize WHERE guild_id=?",
                    Integer.class, guild));
            assertEquals(0, memberPeer.success(RANKING, GuildDungeonSocketTest::empty)
                    .getGuildDungeonDamageRanking().getPersonal().getRank());
            assertEquals(second, hit(memberPeer, secondCommand));

            memberPeer.success("guild.change", frame -> frame.setGuildChangeRequest(GameProtocol.GuildChangeRequest
                    .newBuilder().setRequestId(id()).setAction("LEAVE").setGuildId(guild)));
            clock.setEpochSeconds(NEXT_DAY + Duration.ofDays(7).toSeconds());
            try (var otherLeaderPeer = new Peer()) {
                otherLeaderPeer.authenticate(player());
                String otherGuild = join(otherLeaderPeer, memberPeer, member);
                jdbc.update("INSERT INTO game_guild_dungeon_state(guild_id,boss_id,hp,version) VALUES (?,220,1,1)",
                        otherGuild);
                var third = hit(memberPeer, challenge(info(memberPeer), lineup));
                assertTrue(third.getKilled(), third::toString);
                assertEquals(first.getRewardsList(), third.getRewardsList());
                assertEquals(maximum, third.getState().getBoss().getHp());
                assertEquals(initialMail + 2, mails(memberPeer));
                assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_guild_dungeon_prize WHERE guild_id=?",
                        Integer.class, otherGuild));
            }
        } finally {
            clock.reset();
        }
    }

    /** 只在隔离库准备真实英雄、等级和建会余额，所有公会操作均走 WebSocket。 */
    private Player player() {
        var identity = login.login("guild_dungeon_" + id().substring(0, 8), "local-1");
        String role = identity.role().id();
        String hero = id();
        jdbc.update("UPDATE game_role SET role_level=40,diamonds=1000 WHERE id=?", role);
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105008,60,5,4)",
                hero, role);
        return new Player(role, identity.session().accessToken(), hero);
    }

    /** 通过真实建会、申请和审核让两名角色进入同一公会。 */
    private static String join(Peer leader, Peer member, Player applicant) throws Exception {
        var created = leader.success("guild.change", frame -> frame.setGuildChangeRequest(GameProtocol.GuildChangeRequest
                .newBuilder().setRequestId(id()).setAction("CREATE").setName("试炼" + id().substring(0, 8))));
        String guild = created.getGuildState().getGuild().getId();
        member.success("guild.change", frame -> frame.setGuildChangeRequest(GameProtocol.GuildChangeRequest.newBuilder()
                .setRequestId(id()).setAction("APPLY").setGuildId(guild)));
        var accepted = leader.success("guild.change", frame -> frame.setGuildChangeRequest(GameProtocol.GuildChangeRequest
                .newBuilder().setRequestId(id()).setAction("APPROVE").setApplicantId(applicant.roleId())));
        assertEquals(2, accepted.getGuildState().getMembersCount());
        return guild;
    }

    /** 领取真实入会成就，将后续的首领击杀任务显示在客户端任务快照。 */
    private static void claimJoin(Peer peer) throws Exception {
        var claim = GameProtocol.QuestClaimRequest.newBuilder().setRequestId(id())
                .setKind("ACHIEVEMENT").setId(ACHIEVEMENT_JOIN).setResetAt(0);
        var result = peer.success("quest.claim", frame -> frame.setQuestClaimRequest(claim));
        assertEquals(0, progress(result.getQuestClaimReceipt().getSnapshot().getAchievementsList(), ACHIEVEMENT_KILL));
    }

    /** 通过正式大厅协议读取当前登录公会的事件序列。 */
    private static GuildHistoryState history(Peer peer) throws Exception {
        return peer.success(HISTORY, GuildDungeonSocketTest::empty).getGuildHistoryState();
    }

    /** 从真实角色资料构造一个有效的阵容格位。 */
    private static FormationSlot slot(int position, Player player) {
        return FormationSlot.newBuilder().setPosition(position).setHeroId(player.heroId()).build();
    }

    /** 由当前已知版本和选中格位构造持久阵容命令。 */
    private static FormationSave formation(long version, List<FormationSlot> slots) {
        return FormationSave.newBuilder().setRequestId(id()).setExpectedVersion(version)
                .setFormationId(1).addAllSlots(slots).build();
    }

    /** 核对独立阵容版本递增、准确写入及相同命令重试。 */
    private static long save(Peer peer, GuildDungeonState state, List<FormationSlot> slots) throws Exception {
        var command = formation(state.getFormation().getVersion(), slots);
        var saved = peer.success(SAVE, frame -> frame.setFormationSave(command)).getGuildDungeonFormationSaved();
        assertEquals(saved, peer.success(SAVE, frame -> frame.setFormationSave(command)).getGuildDungeonFormationSaved());
        assertEquals(state.getFormation().getVersion() + 1, saved.getFormation().getVersion());
        assertEquals(slots, saved.getFormation().getSlotsList());
        return saved.getFormation().getVersion();
    }

    /** 挑战时带上玩家看到的公会和首领版本，重试复用这一次请求号。 */
    private static GuildDungeonChallenge challenge(GuildDungeonState state, long lineupVersion) {
        return GuildDungeonChallenge.newBuilder().setRequestId(id()).setGuildId(state.getGuildId())
                .setBossId(state.getBoss().getId()).setExpectedVersion(state.getVersion())
                .setFormationVersion(lineupVersion).build();
    }

    /** 提交玩家在确认窗口看到的自然日、已购次数和最高可接受钻石。 */
    private static GuildDungeonPurchase purchase(GuildDungeonState state, long maxDiamonds) {
        return GuildDungeonPurchase.newBuilder().setRequestId(id()).setGuildId(state.getGuildId())
                .setResetAtSeconds(state.getResetAtSeconds()).setExpectedPurchasedAttempts(state.getPurchasedAttempts())
                .setMaxDiamonds(maxDiamonds).build();
    }

    /** 真实公会副本挑战，成功时返回事务提交后的战报和奖励。 */
    private static GuildDungeonReceipt hit(Peer peer, GuildDungeonChallenge command) throws Exception {
        return peer.success(CHALLENGE, frame -> frame.setGuildDungeonChallenge(command)).getGuildDungeonReceipt();
    }

    /** 读取玩家当前可见的公会副本状态。 */
    private static GuildDungeonState info(Peer peer) throws Exception {
        return peer.success(INFO, GuildDungeonSocketTest::empty).getGuildDungeonState();
    }

    /** 读取玩家本公会最新已完成战斗的持续回执。 */
    private static GameProtocol.GuildDungeonLast last(Peer peer) throws Exception {
        return peer.success(LAST, GuildDungeonSocketTest::empty).getGuildDungeonLast();
    }

    /** 按战报阵营取实际首领，避免把相同格位的攻方当成守军。 */
    private static BattleReplayUnit boss(GuildDungeonReceipt receipt) {
        return receipt.getReplay().getUnitsList().stream().filter(unit -> unit.getFaction() == 2)
                .findFirst().orElseThrow();
    }

    /** 核对真实前后血量、回执伤害和共享状态一致。 */
    private static void assertPartial(GuildDungeonReceipt receipt, long initialHp, long maxHp) {
        var defender = boss(receipt);
        assertFalse(receipt.getKilled());
        assertEquals(initialHp, defender.getInitialHp());
        assertEquals(maxHp, defender.getMaxHp());
        assertTrue(defender.getFinalHp() > 0 && defender.getFinalHp() < initialHp, defender::toString);
        assertEquals(receipt.getReplay().getUnitsList().stream().filter(unit -> unit.getFaction() == 1)
                .mapToLong(BattleReplayUnit::getTotalDamage).sum(), receipt.getDamage());
        assertEquals(defender.getFinalHp(), receipt.getState().getBoss().getHp());
        assertParticipationReward(receipt);
    }

    /** 首个守军的参与奖从真实回执读取，包括未击杀的战斗。 */
    private static void assertParticipationReward(GuildDungeonReceipt receipt) {
        assertEquals(20_000, rewardQuantity(receipt, 900001));
        assertEquals(10, rewardQuantity(receipt, MEDAL));
    }

    /** 汇总同一真实回执中对应物品的到账量。 */
    private static long rewardQuantity(GuildDungeonReceipt receipt, int itemId) {
        return receipt.getRewardsList().stream().filter(row -> row.getItemId() == itemId)
                .mapToLong(GameProtocol.ChapterReward::getQuantity).sum();
    }

    /** 从统一快照读出真正入账的金币、贡献和持久版本。 */
    private static Wallet wallet(Snapshot snapshot) {
        return new Wallet(snapshot.getRole().getGold(), snapshot.getInventoryList().stream()
                .filter(item -> item.getItemId() == MEDAL).mapToLong(GameProtocol.Item::getQuantity).sum(),
                snapshot.getRevision());
    }

    /** 从隔离库核对实际钱包及全局版本，避免未到达的推送掩盖落败方被意外发奖。 */
    private Wallet persistedWallet(Player player) {
        return jdbc.queryForObject("""
                SELECT r.gold, COALESCE(i.quantity, 0), r.state_revision
                  FROM game_role r LEFT JOIN game_inventory i ON i.role_id=r.id AND i.item_id=?
                 WHERE r.id=?
                """, (row, index) -> new Wallet(row.getLong(1), row.getLong(2), row.getLong(3)), MEDAL, player.roleId());
    }

    /** 通过玩家信箱确认产生了对应收件者的奖励邮件。 */
    private static int mails(Peer peer) throws Exception {
        return peer.success("mail.list", GuildDungeonSocketTest::empty).getMailboxState().getEntriesCount();
    }

    /** 等待后台投递已提交的排名和击杀邮件，同时核对邮件总数。 */
    private static void awaitMails(Peer peer, int expected) throws Exception {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        int count = mails(peer);
        while (count < expected && System.nanoTime() < deadline) {
            Thread.sleep(40);
            count = mails(peer);
        }
        assertEquals(expected, count);
    }

    /** 通过每日任务入口读取本上海自然日的挑战计数。 */
    private static long daily(Peer peer) throws Exception {
        return progress(peer.success("quest.list", GuildDungeonSocketTest::empty).getQuestSnapshot().getDailyList(),
                DAILY_CHALLENGE);
    }

    /** 通过成就入口确认首个真实击杀计数。 */
    private static long killAchievement(Peer peer) throws Exception {
        return progress(peer.success("quest.list", GuildDungeonSocketTest::empty).getQuestSnapshot().getAchievementsList(),
                ACHIEVEMENT_KILL);
    }

    /** 从仍在任务快照展示的同编号记录中读取权威计数。 */
    private static long progress(List<QuestTask> tasks, int taskId) {
        return tasks.stream().filter(task -> task.getId() == taskId).findFirst().orElseThrow().getCurrent();
    }

    /** 按需把实际成功帧写到指定的隔离目录，供另一端检查编解码和字段。 */
    private static void capture(String name, Frame frame) throws Exception {
        String output = System.getProperty("mxzg.test.guild-dungeon.fixture-directory");
        if (output != null) {
            Files.write(Files.createDirectories(Path.of(output)).resolve("guild-dungeon-" + name + ".pb"),
                    frame.toByteArray());
        }
    }

    /** 使用实际游戏协议的空请求载荷。 */
    private static void empty(Frame.Builder frame) {
        frame.setEmpty(GameProtocol.Empty.getDefaultInstance());
    }

    /** 连接和持久请求使用服务端认可的规范 UUID。 */
    private static String id() {
        return UUID.randomUUID().toString();
    }

    /** 单个客户端使用真实鉴权和分帧，同时接纳途中收到的资产推送。 */
    private final class Peer implements WebSocket.Listener, AutoCloseable {
        /** 本测试连接持有并关闭的 HTTP 客户端。 */
        private final HttpClient client = HttpClient.newHttpClient();
        /** 收到完整二进制 Protobuf 后交给测试线程的信封。 */
        private final BlockingQueue<Frame> received = new LinkedBlockingQueue<>();
        /** 仅 WebSocket 回调读写，收到尾片时清空。 */
        private final ByteArrayOutputStream fragments = new ByteArrayOutputStream();
        /** 独立 H2 应用当前角色的长连接。 */
        private final WebSocket socket;
        /** 仅在实际鉴权成功后写入，发送请求时使用。 */
        private String connectionId;
        /** 已接纳的资产快照，随本会话的持久 revision 单调更新。 */
        private Snapshot latest;
        /** 显式断线后为 true，避免资源块退出时再次关闭同一客户端。 */
        private boolean closed;

        /** 使用本轮随机端口与正式游戏子协议打开连接。 */
        private Peer() {
            socket = client.newWebSocketBuilder().subprotocols(GameProtocolCodec.SUBPROTOCOL)
                    .connectTimeout(Duration.ofSeconds(5))
                    .buildAsync(URI.create("ws://127.0.0.1:" + port + "/api/v1/game/socket"), this).join();
        }

        /** 打开 JDK WebSocket 接收窗口。 */
        @Override
        public void onOpen(WebSocket connection) {
            connection.request(1);
        }

        /** 合并片段后解析实际服务端 Protobuf 应答。 */
        @Override
        public CompletionStage<?> onBinary(WebSocket connection, ByteBuffer fragment, boolean last) {
            byte[] bytes = new byte[fragment.remaining()];
            fragment.get(bytes);
            fragments.writeBytes(bytes);
            if (last) {
                try {
                    received.add(Frame.parseFrom(fragments.toByteArray()));
                } catch (Exception failure) {
                    throw new AssertionError("公会副本应答无法解码", failure);
                }
                fragments.reset();
            }
            connection.request(1);
            return null;
        }

        /** 以测试角色实际认证，建立当前连接 ID 与资产首包。 */
        private Snapshot authenticate(Player player) throws Exception {
            var accepted = success("session.authenticate", frame -> frame.setAuthenticate(GameProtocol.Authenticate
                    .newBuilder().setAccessToken(player.token()).setClientInstanceId(id()))).getAccepted();
            assertEquals(player.roleId(), accepted.getRoleId());
            connectionId = accepted.getConnectionId();
            latest = accepted.getInitial();
            return latest;
        }

        /** 验证请求获得的实际成功应答。 */
        private Frame success(String name, Consumer<Frame.Builder> body) throws Exception {
            var response = receive(send(name, body));
            assertTrue(response.getOk(), () -> name + " " + response.getError().getCode());
            return response;
        }

        /** 要求服务端返回指定业务拒绝。 */
        private void rejects(String code, String name, Consumer<Frame.Builder> body) throws Exception {
            var response = receive(send(name, body));
            assertFalse(response.getOk());
            assertEquals(code, response.getError().getCode());
        }

        /** 开始一次实际发送，两个独立连接可以先提交再分别等待。 */
        private PendingReply send(String name, Consumer<Frame.Builder> body) {
            var frame = Frame.newBuilder().setVersion(1).setKind("request").setName(name).setId(id());
            if (connectionId != null) {
                frame.setConnectionId(connectionId);
            }
            body.accept(frame);
            return new PendingReply(name, frame.getId(),
                    socket.sendBinary(frame.build().toByteString().asReadOnlyByteBuffer(), true));
        }

        /** 跳过合法推送并核对响应属于刚才发出的传输请求。 */
        private Frame receive(PendingReply pending) throws Exception {
            pending.sent().get(5, TimeUnit.SECONDS);
            var incoming = next();
            while (incoming.getKind().equals("event")) {
                acceptEvent(incoming);
                incoming = next();
            }
            assertEquals("response", incoming.getKind());
            assertEquals(pending.name(), incoming.getName());
            assertEquals(pending.id(), incoming.getId());
            return incoming;
        }

        /** 等待真实提交快照达到回执声明的资产版本。 */
        private Snapshot synchronize(long revision) throws InterruptedException {
            while (latest.getRevision() < revision) {
                acceptEvent(next());
            }
            return latest;
        }

        /** 只接纳本连接收到的较新资产快照。 */
        private void acceptEvent(Frame incoming) {
            assertEquals("event", incoming.getKind());
            if (incoming.getName().equals("state.changed") && incoming.getSnapshot().getRevision() > latest.getRevision()) {
                latest = incoming.getSnapshot();
            }
        }

        /** 为实际网络收包设置十秒上限，超时上报断言。 */
        private Frame next() throws InterruptedException {
            var incoming = received.poll(10, TimeUnit.SECONDS);
            assertNotNull(incoming, "公会副本 WebSocket 回包超时");
            return incoming;
        }

        /** 显式断开可验证重连时，从新连接获取持久状态。 */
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
