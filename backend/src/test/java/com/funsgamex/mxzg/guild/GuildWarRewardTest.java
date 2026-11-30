/**
 * 公会战奖励集成测试。仅使用隔离 H2 角色与配对数据，验证真实信箱、抢箱并发和资产持久回执。
 */
package com.funsgamex.mxzg.guild;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.chat.ChatChannel;
import com.funsgamex.mxzg.chat.ChatService;
import com.funsgamex.mxzg.guild.GuildService.Action;
import com.funsgamex.mxzg.guild.GuildService.Command;
import com.funsgamex.mxzg.guild.GuildWarRepository.Entry;
import com.funsgamex.mxzg.guild.GuildWarRepository.Profile;
import com.funsgamex.mxzg.guild.GuildWarRepository.RoundKey;
import com.funsgamex.mxzg.guild.GuildWarRewardService.ChestReceipt;
import com.funsgamex.mxzg.guild.GuildWarRewardService.SettledSide;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:guild_war_rewards;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.guild-war-maintenance.enabled=false",
    "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class GuildWarRewardTest {
    /** 开发登录从隔离库建新角色。 */
    @Autowired private DevelopmentLoginService login;
    /** 通过真实玩家事务准备当前会籍与跨组无关角色。 */
    @Autowired private GuildService guilds;
    /** 建立已经匹配的测试轮次，比赛本身由独立的对抗回归覆盖。 */
    @Autowired private GuildWarRepository wars;
    /** 实际赛果监听、投递和开箱服务。 */
    @Autowired private GuildWarRewardService rewards;
    /** 从正式信箱读取生成的附件。 */
    @Autowired private MailService mail;
    /** 公会频道读取真实获胜公告。 */
    @Autowired private ChatService chat;
    /** 使用同一测试数据库准备门槛与核对库存。 */
    @Autowired private JdbcTemplate jdbc;
    /** 控制结果事务及明确回滚场景。 */
    @Autowired private PlatformTransactionManager transactions;
    /** 发出与真实战斗结算相同的 Spring 事件。 */
    @Autowired private ApplicationEventPublisher events;
    /** 验证下个上海自然日开始时不再发新宝箱。 */
    @Autowired private GameClock clock;

    /** 释放隔离时钟偏移，避免测试间互相影响。 */
    @AfterEach
    void resetClock() {
        clock.reset();
    }

    /** 全会邮件按结算时会籍冻结。宝箱资格和当前会籍是另外两步，获胜公告只发布一次。 */
    @Test
    void freezesActualMailRecipientsAndAnnouncesWinnerOnce() {
        long start = seconds("2026-11-24T00:00:00+08:00");
        clock.setEpochSeconds(start + 73_000);
        var winner = guild();
        var loser = guild();
        String winnerEnrolled = join(winner);
        String loserEnrolled = join(loser);
        var round = paired(start, winner, loser);
        var win = new SettledSide(round, winner.id(), loser.id(), true, start + 72_500, List.of(winnerEnrolled));
        var loss = new SettledSide(round, loser.id(), winner.id(), false, start + 72_500, List.of(loserEnrolled));
        var transaction = new TransactionTemplate(transactions);
        transaction.executeWithoutResult(status -> {
            events.publishEvent(win);
            status.setRollbackOnly();
        });
        assertEquals(0, rewards.chests(winner.owner(), null).outcome());
        assertFalse(rewards.pending(clock.epochSeconds(), 50).stream().anyMatch(key -> key.side().round().equals(round)));
        transaction.executeWithoutResult(status -> {
            events.publishEvent(win);
            events.publishEvent(loss);
            events.publishEvent(win);
        });

        String lateJoiner = join(winner);
        var winnerChests = rewards.chests(winnerEnrolled, winner.id());
        assertEquals(1, winnerChests.outcome());
        assertEquals(1, winnerChests.boxCount());
        assertEquals(start + 86_400, winnerChests.expiresAtSeconds());
        assertTrue(winnerChests.eligible());
        assertFalse(rewards.chests(winner.owner(), null).eligible());
        assertFalse(rewards.chests(lateJoiner, null).eligible());
        reject("GUILD_NOT_MEMBER", () -> rewards.chests(loser.owner(), winner.id()));
        reject("GUILD_WAR_CHEST_NOT_ELIGIBLE",
            () -> rewards.claim(winner.owner(), uuid(), winner.id(), start, 1));

        var pending = rewards.pending(clock.epochSeconds(), 50).stream()
            .filter(key -> key.side().round().equals(round)).toList();
        assertEquals(4, pending.size());
        for (var key : pending) {
            rewards.deliver(key, clock.epochSeconds());
            rewards.deliver(key, clock.epochSeconds());
        }
        var winItems = List.of(new Reward(901301, 666), new Reward(900001, 50_000));
        var lossItems = List.of(new Reward(901301, 400), new Reward(900001, 30_000));
        assertEquals(winItems, attachments(winner.owner()));
        assertEquals(winItems, attachments(winnerEnrolled));
        assertEquals(lossItems, attachments(loser.owner()));
        assertEquals(lossItems, attachments(loserEnrolled));
        assertTrue(mail.list(lateJoiner).entries().isEmpty());
        assertEquals(1, chat.history(winner.owner(), ChatChannel.GUILD, null, 0, 0).messages()
            .stream().filter(message -> message.noticeId() == 5).count());
        assertEquals(0, chat.history(loser.owner(), ChatChannel.GUILD, null, 0, 0).messages()
            .stream().filter(message -> message.noticeId() == 5).count());
    }

    /** 两人并抢同一号位只成功一次，失败可再选，新请求和过期重试不会重复到账。 */
    @Test
    void sharesPositionsAndReplaysActualReceiptAfterExpiry() throws Exception {
        long start = seconds("2026-11-26T00:00:00+08:00");
        clock.setEpochSeconds(start + 73_000);
        var home = guild();
        var opponent = guild();
        String first = join(home);
        String second = join(home);
        var round = paired(start, home, opponent);
        new TransactionTemplate(transactions).executeWithoutResult(status -> events.publishEvent(
            new SettledSide(round, home.id(), opponent.id(), false, start + 72_500, List.of(first, second))));
        long beforeFirst = medals(first);
        long beforeSecond = medals(second);
        String firstRequest = uuid();
        String secondRequest = uuid();
        try (var executor = Executors.newFixedThreadPool(2)) {
            var startTogether = new CountDownLatch(1);
            var a = executor.submit(() -> compete(startTogether, first, firstRequest, home.id(), start));
            var b = executor.submit(() -> compete(startTogether, second, secondRequest, home.id(), start));
            startTogether.countDown();
            var left = a.get(15, TimeUnit.SECONDS);
            var right = b.get(15, TimeUnit.SECONDS);
            assertTrue(left == null ^ right == null);
            boolean firstWon = left != null;
            ChestReceipt claimed = firstWon ? left : right;
            String winner = firstWon ? first : second;
            String other = firstWon ? second : first;
            String winnerRequest = firstWon ? firstRequest : secondRequest;
            String failedRequest = firstWon ? secondRequest : firstRequest;
            assertEquals(winner, claimed.roleId());
            assertEquals(901301, claimed.claim().itemId());
            assertEquals(200, claimed.claim().quantity());
            assertFalse(rewards.chests(other, home.id()).claimed());
            reject("GUILD_WAR_CHEST_ALREADY_CLAIMED", () -> rewards.claim(winner, uuid(), home.id(), start, 2));
            reject("GUILD_WAR_CHEST_REQUEST_CONFLICT", () -> rewards.claim(winner, winnerRequest, home.id(), start, 2));
            var otherClaim = rewards.claim(other, failedRequest, home.id(), start, 2);
            assertEquals(200, otherClaim.claim().quantity());
            assertEquals(2, otherClaim.state().claims().size());

            clock.setEpochSeconds(start + 86_400);
            var restored = rewards.claim(winner, winnerRequest, home.id(), start, 1);
            assertEquals(claimed.claim(), restored.claim());
            assertEquals(claimed.notice(), restored.notice());
            assertEquals(0, restored.state().roundStartSeconds());
            reject("GUILD_WAR_CHEST_EXPIRED", () -> rewards.claim(winner, uuid(), home.id(), start, 1));
        }
        assertEquals(beforeFirst + 200, medals(first));
        assertEquals(beforeSecond + 200, medals(second));
    }

    /** 返回真正占到首个位置的回执；另一并发请求只允许得到箱位已被占用。 */
    private ChestReceipt compete(CountDownLatch start, String role, String request, String guild, long round)
            throws InterruptedException {
        assertTrue(start.await(10, TimeUnit.SECONDS));
        try {
            return rewards.claim(role, request, guild, round, 1);
        } catch (ResponseStatusException failure) {
            assertEquals("GUILD_WAR_CHEST_OCCUPIED", failure.getReason());
            return null;
        }
    }

    /** 该公会真实的创建人、名称和公会身份。 */
    private record TestGuild(String id, String name, String owner) {}

    /** 使用真实玩家角色和创建命令，资金及等级只在隔离库设置。 */
    private TestGuild guild() {
        String owner = player();
        String name = "战果" + uuid().substring(0, 8);
        String id = guilds.change(owner, new Command(uuid(), Action.CREATE, null, null, name, null)).guild().id();
        return new TestGuild(id, name, owner);
    }

    /** 注册一名实际入会玩家，可分别安排已布阵或没有布阵的角色。 */
    private String join(TestGuild guild) {
        String role = player();
        guilds.change(role, new Command(uuid(), Action.APPLY, guild.id(), null, null, null));
        guilds.change(guild.owner(), new Command(uuid(), Action.APPROVE, guild.id(), role, null, null));
        return role;
    }

    /** 创建应用认可的当前区服和已具公会门槛的测试玩家。 */
    private String player() {
        String role = login.login("war_reward_" + uuid().substring(0, 12), "local-1").role().id();
        jdbc.update("UPDATE game_role SET role_level=18,diamonds=100 WHERE id=?", role);
        return role;
    }

    /** 用生产仓储持久化真实双方配对行；冻结果只由真实监听入口登记。 */
    private RoundKey paired(long start, TestGuild home, TestGuild away) {
        var round = new RoundKey("reward-tests", start);
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            assertTrue(wars.claimRound(round));
            wars.addEntry(round, new Entry(new Profile(home.id(), home.name(), "local-1", 0),
                100, 5, "MATCHED", away.id(), true), List.of());
            wars.addEntry(round, new Entry(new Profile(away.id(), away.name(), "local-1", 0),
                100, 5, "MATCHED", home.id(), false), List.of());
            wars.finishRound(round, start);
        });
        return round;
    }

    /** 验证信箱仅一封本轮邮件，并以正常动作读取其原正式奖励内容。 */
    private List<Reward> attachments(String role) {
        var entries = mail.list(role).entries();
        assertEquals(1, entries.size());
        var entry = entries.getFirst();
        assertEquals("公会战", entry.title());
        return mail.change(role, new MailService.Command(uuid(), MailService.Action.OPEN, entry.id()))
            .detail().attachments();
    }

    /** 读取本测试只发单种堆叠资产的失败宝箱实际余额。 */
    private long medals(String role) {
        return jdbc.queryForObject("""
            SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=901301
            """, Long.class, role);
    }

    /** 将带时区的准确边界转换为项目游戏时钟使用的 Unix 秒。 */
    private static long seconds(String text) {
        return Instant.parse(text).getEpochSecond();
    }

    /** 创建单个规范格式的请求、角色账号后缀或回执编号。 */
    private static String uuid() {
        return UUID.randomUUID().toString();
    }

    /** 核对真实服务拒绝原因，未借页面显示结果替代服务端权限断言。 */
    private static void reject(String code, Runnable action) {
        assertEquals(code, assertThrows(ResponseStatusException.class, action::run).getReason());
    }
}
