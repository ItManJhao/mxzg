/**
 * 在隔离 H2 通过真实公会和捐献入口验证历史快照、会籍隔离、幂等、回滚及并发裁剪。
 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.guild.GuildDonationService;
import com.funsgamex.mxzg.guild.GuildHistoryService;
import com.funsgamex.mxzg.guild.GuildHistoryService.Entry;
import com.funsgamex.mxzg.guild.GuildService;
import com.funsgamex.mxzg.guild.GuildService.Action;
import com.funsgamex.mxzg.guild.GuildService.Command;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import java.util.stream.LongStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:guild_history;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class GuildHistoryTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private GuildService guilds;
    @Autowired private GuildDonationService donations;
    @Autowired private GuildHistoryService history;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private GameClock clock;
    @Autowired private PlatformTransactionManager transactions;

    /** 读取的是操作当时的昵称与职位，重放或换公会后不会重写历史。 */
    @Test
    void recordsMembershipSnapshotsAndOnlyShowsTheCurrentGuild() {
        String owner = player("local-1", "会长");
        String deputy = player("local-1", "副会长");
        String member = player("local-1", "星の騎士");
        String unrelated = player("local-1", "另一公会");
        String foreign = player("local-2", "外服角色");
        String guild = create(owner);
        String otherGuild = create(unrelated);
        assertTrue(history.list(owner).entries().isEmpty());
        reject("GUILD_NOT_MEMBER", () -> history.list(member));
        reject("GUILD_NOT_MEMBER", () -> history.list(foreign));

        long before = clock.epochSeconds();
        var approveDeputy = apply(guild, deputy);
        guilds.change(owner, approveDeputy);
        guilds.change(owner, approveDeputy);
        var promote = position(guild, deputy, Action.SET_DEPUTY);
        guilds.change(owner, promote);
        guilds.change(owner, promote);
        var approveMember = apply(guild, member);
        guilds.change(deputy, approveMember);
        guilds.change(deputy, approveMember);
        var donation = donation(guild, donations.info(deputy).resetAt(), 2);
        donations.donate(deputy, donation);
        donations.donate(deputy, donation);
        var demote = position(guild, deputy, Action.REMOVE_DEPUTY);
        guilds.change(owner, demote);
        guilds.change(owner, demote);
        guilds.change(owner, position(guild, deputy, Action.SET_DEPUTY));
        var leave = command(Action.LEAVE, guild, null, null);
        guilds.change(deputy, leave);
        guilds.change(deputy, leave);
        long after = clock.epochSeconds();

        jdbc.update("UPDATE game_role SET nickname=? WHERE id=?", "新昵称", deputy);
        jdbc.update("UPDATE game_role SET nickname=? WHERE id=?", "別の名前", member);
        var entries = history.list(owner).entries();
        assertEquals(entries, history.list(member).entries());
        assertEquals(List.of(7L, 6L, 5L, 4L, 3L, 2L, 1L), entries.stream().map(Entry::seq).toList());
        assertTrue(entries.stream().allMatch(entry -> entry.occurredAtSeconds() >= before && entry.occurredAtSeconds() <= after));
        assertEntry(entries.get(0), "LEAVE", "副会长", 1, null, null);
        assertEntry(entries.get(1), "PROMOTE_DEPUTY", "会长", 2, "副会长", null);
        assertEntry(entries.get(2), "DEMOTE_DEPUTY", "会长", 2, "副会长", null);
        assertEntry(entries.get(3), "DONATE", "副会长", 1, null, 2);
        assertEntry(entries.get(4), "APPROVE_JOIN", "副会长", 1, "星の騎士", null);
        assertEntry(entries.get(5), "PROMOTE_DEPUTY", "会长", 2, "副会长", null);
        assertEntry(entries.get(6), "APPROVE_JOIN", "会长", 2, "副会长", null);
        reject("GUILD_NOT_MEMBER", () -> history.list(deputy));
        assertTrue(history.list(unrelated).entries().isEmpty());

        jdbc.update("UPDATE game_guild_leave SET rejoin_at_seconds=0 WHERE role_id=?", deputy);
        guilds.change(unrelated, apply(otherGuild, deputy));
        var otherEntries = history.list(deputy).entries();
        assertEquals(otherEntries, history.list(unrelated).entries());
        assertEquals(1, otherEntries.size());
        assertEntry(otherEntries.getFirst(), "APPROVE_JOIN", "另一公会", 2, "新昵称", null);

        guilds.change(member, command(Action.LEAVE, guild, null, null));
        assertEntry(history.list(owner).entries().getFirst(), "LEAVE", "別の名前", 0, null, null);
        guilds.change(owner, command(Action.LEAVE, guild, null, null));
        reject("GUILD_NOT_MEMBER", () -> history.list(owner));
        assertEquals(0, storedCount(guild));
        assertEquals(1, storedCount(otherGuild));
    }

    /** 捐献及历史都随外部事务异常回滚，原请求重试才真实入账。 */
    @Test
    void rollsBackHistoryWithTheDonationReceipt() {
        String owner = player("local-1", "回滚角色");
        String guild = create(owner);
        var initial = donations.info(owner);
        var request = donation(guild, initial.resetAt(), 1);
        assertThrows(IllegalStateException.class, () -> new TransactionTemplate(transactions).executeWithoutResult(transaction -> {
            donations.donate(owner, request);
            assertEquals(1, storedCount(guild));
            throw new IllegalStateException("模拟外部操作失败");
        }));
        assertEquals(initial, donations.info(owner));
        assertEquals(100_000L, jdbc.queryForObject("SELECT gold FROM game_role WHERE id=?", Long.class, owner));
        assertTrue(history.list(owner).entries().isEmpty());

        var committed = donations.donate(owner, request);
        assertEquals(committed, donations.donate(owner, request));
        var entries = history.list(owner).entries();
        assertEquals(1, entries.size());
        assertEquals(1L, entries.getFirst().seq());
        assertEntry(entries.getFirst(), "DONATE", "回滚角色", 2, null, 1);
    }

    /** 多个真实成员争用同一公会锁，写入 35 次后持久库只保留连续的最后 30 条。 */
    @Test
    void keepsThirtyEntriesAcrossConcurrentDonations() throws Exception {
        String owner = player("local-1", "留存会长");
        String guild = create(owner);
        List<String> donors = IntStream.range(0, 4)
                .mapToObj(index -> player("local-1", "捐献成员" + index)).toList();
        for (String donor : donors) {
            guilds.change(owner, apply(guild, donor));
        }
        for (int index = 0; index < 27; index++) {
            var action = index % 2 == 0 ? Action.SET_DEPUTY : Action.REMOVE_DEPUTY;
            guilds.change(owner, position(guild, donors.getFirst(), action));
        }
        long resetAt = donations.info(owner).resetAt();
        var ready = new CountDownLatch(donors.size());
        var start = new CountDownLatch(1);
        try (var workers = Executors.newFixedThreadPool(donors.size())) {
            var futures = donors.stream().map(donor -> workers.submit(() -> {
                ready.countDown();
                assertTrue(start.await(10, TimeUnit.SECONDS));
                return donations.donate(donor, donation(guild, resetAt, 1));
            })).toList();
            try {
                assertTrue(ready.await(10, TimeUnit.SECONDS));
            } finally {
                start.countDown();
            }
            for (var future : futures) {
                assertEquals(1, future.get(30, TimeUnit.SECONDS).donatedTier());
            }
        }

        assertEquals(30, storedCount(guild));
        var entries = history.list(owner).entries();
        var expected = LongStream.iterate(35, seq -> seq - 1).limit(30).boxed().toList();
        assertEquals(expected, entries.stream().map(Entry::seq).toList());
        var recent = entries.subList(0, donors.size());
        assertEquals(List.of("捐献成员0", "捐献成员1", "捐献成员2", "捐献成员3"),
                recent.stream().map(Entry::actorName).sorted().toList());
        for (Entry entry : recent) {
            assertEntry(entry, "DONATE", entry.actorName(), entry.actorName().equals("捐献成员0") ? 1 : 0, null, 1);
        }
    }

    /** 测试角色使用真实登录建档，等级、余额与昵称仅写入该隔离库。 */
    private String player(String server, String nickname) {
        String role = login.login("history_" + id().substring(0, 16), server).role().id();
        jdbc.update("UPDATE game_role SET role_level=30,gold=100000,diamonds=1000,first_named=TRUE,nickname=? WHERE id=?",
                nickname, role);
        return role;
    }

    private String create(String owner) {
        return guilds.change(owner, command(Action.CREATE, null, null, "历史" + id().substring(0, 8))).guild().id();
    }

    /** 提交成员申请，返回可供批准及幂等回放的命令。 */
    private Command apply(String guild, String role) {
        guilds.change(role, command(Action.APPLY, guild, null, null));
        return command(Action.APPROVE, guild, role, null);
    }

    private static Command command(Action action, String guild, String applicant, String name) {
        return new Command(id(), action, guild, applicant, name, null);
    }

    private static Command position(String guild, String target, Action action) {
        return new Command(id(), action, guild, null, null, null, null, target);
    }

    private static GuildDonationService.Command donation(String guild, long resetAt, int optionId) {
        return new GuildDonationService.Command(id(), guild, resetAt, optionId);
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private int storedCount(String guild) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_guild_history WHERE guild_id=?", Integer.class, guild);
    }

    /** 比较用于多语言渲染的快照参数，序号与时间在各用例分别核对。 */
    private static void assertEntry(Entry entry, String eventKind, String actor, int position, String target, Integer reference) {
        assertEquals(new Entry(entry.seq(), eventKind, entry.occurredAtSeconds(), actor, position, target, reference), entry);
    }

    private static void reject(String code, Runnable action) {
        assertEquals(code, assertThrows(ResponseStatusException.class, action::run).getReason());
    }
}
