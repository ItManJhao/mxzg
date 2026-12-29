/**
 * 普通竞技场结算与投递的双实例并发专测。H2 与 MySqlIT 共用夹具和生产事务代理。
 * 两个临时区服独占开服锚点，测试线程显式推进时点，跨应用重启只携带持久结果的校验值。
 */
package com.funsgamex.mxzg.arena;

import com.funsgamex.mxzg.GameApplication;
import com.funsgamex.mxzg.arena.ArenaSeasonRepository.PrizeKey;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.network.SessionSnapshotService;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.server.ServerCatalog;
import com.funsgamex.mxzg.time.GameClock;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.PayloadApplicationEvent;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import static org.junit.jupiter.api.Assertions.*;

public class ArenaSeasonConcurrencyTest {
    private static final long END = OffsetDateTime.parse("2026-11-30T00:00:00+08:00").toEpochSecond();
    private static final long WEEK = 7 * 86400L;
    private static final String FIRST = "v138-a";
    private static final String SECOND = "v138-b";
    private static final int SCORE = 2800;
    private static final int REDUCED = 1862; // 2800 × (1 - 33.48%)

    private record Player(String id, String token) {}

    /** 重启前已投递日奖的邮件号、未投递季奖的冻结摘要和下次投递秒。 */
    public record Checkpoint(String role, String dailyMail, String seasonHash, long retryAt) {}

    /** 两个真实连接池竞争同一个 H2 库，关闭全部应用后重新建立服务验证恢复。 */
    @Test
    void settlesAndRetriesAcrossInstances() throws Exception {
        String url = "jdbc:h2:mem:arena_" + UUID.randomUUID()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=30000";
        Checkpoint saved;
        try (var app = h2(url); var peer = h2(url)) {
            saved = race(app, peer, false);
        }
        try (var restarted = h2(url)) {
            resume(restarted, saved);
        }
    }

    /** 用独立内存库替换本机数据源，排除终端中的连接和 Flyway 覆盖项。 */
    private static ConfigurableApplicationContext h2(String url) {
        var spring = new SpringApplication(GameApplication.class);
        spring.setWebApplicationType(WebApplicationType.NONE);
        spring.setAdditionalProfiles("local");
        var environment = new StandardEnvironment();
        environment.getPropertySources().remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
        environment.getPropertySources().remove(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME);
        spring.setEnvironment(environment);
        return spring.run("--spring.config.location=classpath:/", "--spring.datasource.url=" + url,
                "--spring.datasource.username=sa", "--spring.datasource.password=",
                "--mxzg.arena-maintenance.enabled=false", "--mxzg.idle-activity-maintenance.enabled=false",
                "--spring.main.banner-mode=off", "--logging.level.root=WARN");
    }

    /** 建立同刻到期的两个区服，强制两笔维护和一次真实挑战在同一服行锁上相遇。 */
    public static Checkpoint race(ConfigurableApplicationContext app, ConfigurableApplicationContext peer,
                                  boolean mysql) throws Exception {
        var jdbc = app.getBean(JdbcTemplate.class);
        var seasons = app.getBean(ArenaSeasonService.class);
        var second = peer.getBean(ArenaSeasonService.class);
        var clock = app.getBean(GameClock.class);
        var peerClock = peer.getBean(GameClock.class);
        clock.setEpochSeconds(END - 3600);
        peerClock.setEpochSeconds(END - 3600);
        try {
            for (var server : List.of(FIRST, SECOND)) {
                jdbc.update("""
                        INSERT INTO game_server(id,region_id,region_name,server_name,enabled,opened_at_seconds)
                        VALUES (?, 'local', '测试区', ?, TRUE, ?)
                        """, server, server, END - WEEK);
                seasons.maintain(server);
                assertSchedule(jdbc, server, END, END);
            }
            var owner = player(app, FIRST, SCORE);
            var other = player(app, SECOND, SCORE);
            var challenger = player(app, FIRST, 1000);
            int opponent = prepareChallenge(app, challenger);
            clock.setEpochSeconds(END);
            peerClock.setEpochSeconds(END);
            assertRollback(app, owner);
            var firstEvents = new AtomicInteger();
            var secondEvents = new AtomicInteger();
            for (var instance : List.of(app, peer)) {
                observeRanks(instance, owner, firstEvents);
                observeRanks(instance, other, secondEvents);
            }
            var arena = app.getBean(ArenaService.class);
            String request = UUID.randomUUID().toString();
            contend(jdbc, mysql, "game_server", "SELECT id FROM game_server WHERE id=? FOR UPDATE", FIRST,
                    List.of(() -> seasons.maintain(FIRST), () -> second.maintain(FIRST),
                            () -> arena.challenge(challenger.token(), request, opponent)),
                    () -> {
                        second.maintain(SECOND);
                        assertSettled(jdbc, other.id());
                        assertSchedule(jdbc, FIRST, END, END);
                    });
            assertEquals(1, number(jdbc, "SELECT COUNT(*) FROM game_arena_challenge WHERE role_id=?", challenger.id()));
            assertSettled(jdbc, owner.id());
            assertSchedule(jdbc, FIRST, END + 86400, END + WEEK);
            assertSchedule(jdbc, SECOND, END + 86400, END + WEEK);
            assertDisabledAnchorChange(app, jdbc);
            var daily = new PrizeKey(owner.id(), "daily", END);
            contend(jdbc, mysql, "game_arena_rank_prize", """
                    SELECT role_id FROM game_arena_rank_prize WHERE role_id=? AND prize_kind='daily'
                    AND period_end=""" + END + " FOR UPDATE", owner.id(),
                    List.of(() -> seasons.deliver(daily, END), () -> second.deliver(daily, END)), () -> {});
            var saved = deferSeason(app, owner.id());
            assertEquals(1, firstEvents.get());
            assertEquals(1, secondEvents.get());
            System.out.println("[V138] arena rollback, independent realms, daily + season, single rank event, full mailbox OK");
            return saved;
        } finally {
            clock.reset();
            peerClock.reset();
        }
    }

    /** 只观察各服榜首的成就信号，排除挑战者正常产生的独立排名事件。 */
    private static void observeRanks(ConfigurableApplicationContext app, Player player, AtomicInteger count) {
        app.addApplicationListener(event -> {
            if (event instanceof PayloadApplicationEvent<?> payload
                    && payload.getPayload() instanceof QuestProgressEvent progress
                    && progress.metric() == QuestMetric.ARENA_MAX_RANK && player.id().equals(progress.roleId())) {
                assertEquals(1, progress.amount());
                count.incrementAndGet();
            }
        });
    }

    /** 显式持有目标行，数据库确认每个独立连接都已进入等待后才允许放行。 */
    private static void contend(JdbcTemplate jdbc, boolean mysql, String table, String lockSql, String key,
                                List<Runnable> jobs, Runnable independent) throws Exception {
        try (var pool = Executors.newFixedThreadPool(jobs.size() + 1);
             var blocker = jdbc.getDataSource().getConnection();
             var lock = blocker.prepareStatement(lockSql)) {
            blocker.setAutoCommit(false);
            lock.setString(1, key);
            try (var row = lock.executeQuery()) {
                assertTrue(row.next());
            }
            var results = jobs.stream().map(pool::submit).toList();
            try {
                String probe = mysql ? """
                        SELECT COUNT(DISTINCT ID) FROM information_schema.PROCESSLIST
                        WHERE DB=DATABASE() AND ID<>CONNECTION_ID() AND TIME>=1 AND LOWER(INFO) LIKE ?
                        """ : """
                        SELECT COUNT(*) FROM INFORMATION_SCHEMA.SESSIONS
                        WHERE BLOCKER_ID IS NOT NULL AND LOWER(EXECUTING_STATEMENT) LIKE ?
                        """;
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(12);
                long waiting;
                do {
                    waiting = number(jdbc, probe, "%" + table + "%for update%");
                    if (waiting == jobs.size()) {
                        break;
                    }
                    for (var result : results) {
                        if (result.isDone()) {
                            result.get();
                            fail("持锁期间操作提前结束 " + table);
                        }
                    }
                    Thread.sleep(25);
                } while (System.nanoTime() < deadline);
                assertEquals(jobs.size(), waiting, table);
                pool.submit(independent).get(10, TimeUnit.SECONDS);
                System.out.println("[V138] arena " + (mysql ? "MySQL" : "H2") + " " + table + " blocked=" + waiting);
            } finally {
                blocker.rollback();
            }
            for (var result : results) {
                result.get(20, TimeUnit.SECONDS);
            }
        }
    }

    /** 在所有写入生效后主动抛错，检查奖励、游标、降分和任务事实均回滚，随后并发重试。 */
    private static void assertRollback(ConfigurableApplicationContext app, Player owner) {
        var tx = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
        tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        var jdbc = app.getBean(JdbcTemplate.class);
        var failure = new IllegalStateException("V138 rollback");
        assertSame(failure, assertThrows(IllegalStateException.class, () -> tx.executeWithoutResult(status -> {
            app.getBean(ArenaSeasonService.class).maintain(FIRST);
            assertSettled(jdbc, owner.id());
            assertSchedule(jdbc, FIRST, END + 86400, END + WEEK);
            throw failure;
        })));
        assertSchedule(jdbc, FIRST, END, END);
        assertEquals(0, number(jdbc, "SELECT COUNT(*) FROM game_arena_rank_prize WHERE role_id=?", owner.id()));
        assertEquals(SCORE, number(jdbc, "SELECT cup FROM game_role WHERE id=?", owner.id()));
        assertEquals(0, bestRank(jdbc, owner.id()));
    }

    /** 共享测试可暂改锚点并回拨时钟，此时若后台推进会让旧期次再次到期。只验证调度隔离。 */
    private static void assertDisabledAnchorChange(ConfigurableApplicationContext app, JdbcTemplate jdbc) {
        var clock = app.getBean(GameClock.class);
        try {
            clock.setEpochSeconds(END - 3600);
            jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", END - WEEK - 86400, FIRST);
            app.getBean(ArenaSeasonMaintenance.class).maintain();
            assertSchedule(jdbc, FIRST, END + 86400, END + WEEK);
        } finally {
            jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", END - WEEK, FIRST);
            clock.setEpochSeconds(END);
        }
    }

    /** 日奖已送达，其余 255 个位置用夹具填满，验证真实维护入口把未发季奖延期一分钟。 */
    private static Checkpoint deferSeason(ConfigurableApplicationContext app, String role) {
        var jdbc = app.getBean(JdbcTemplate.class);
        assertEquals(1, number(jdbc, "SELECT COUNT(*) FROM game_mail WHERE role_id=?", role));
        String dailyId = mailId(jdbc, role, "daily");
        assertNotNull(dailyId);
        var season = new PrizeKey(role, "season", END);
        String hash = seasonHash(jdbc, role);
        jdbc.batchUpdate("""
                INSERT INTO game_mail(id,role_id,title,content,created_at_seconds,is_read,is_claimed,
                                      attachment_count,attachments_json)
                VALUES (?,?, 'v138-fill', 'v138', ?, FALSE, FALSE, 0, '[]')
                """, java.util.stream.IntStream.range(0, 255)
                .mapToObj(i -> new Object[]{UUID.randomUUID().toString(), role, END}).toList());
        var clock = app.getBean(GameClock.class);
        long before = clock.epochSeconds();
        maintenance(app).maintain();
        long retry = number(jdbc, """
                SELECT retry_at FROM game_arena_rank_prize WHERE role_id=? AND prize_kind='season'
                """, role);
        assertTrue(retry >= before + 60 && retry <= clock.epochSeconds() + 60);
        assertEquals(255, jdbc.update("DELETE FROM game_mail WHERE role_id=? AND title='v138-fill'", role));
        app.getBean(ArenaSeasonService.class).deliver(season, retry - 1);
        assertNull(mailId(jdbc, role, "season"));
        assertEquals(1, number(jdbc, "SELECT COUNT(*) FROM game_mail WHERE role_id=?", role));
        return new Checkpoint(role, dailyId, hash, retry);
    }

    /** 重新装配真实代理，确认延期和已投递标记跨重启保留，重复维护不会触发多封邮件。 */
    public static void resume(ConfigurableApplicationContext app, Checkpoint saved) {
        var jdbc = app.getBean(JdbcTemplate.class);
        var clock = app.getBean(GameClock.class);
        var seasons = app.getBean(ArenaSeasonService.class);
        var key = new PrizeKey(saved.role(), "season", END);
        clock.setEpochSeconds(saved.retryAt());
        try {
            assertEquals(saved.dailyMail(), mailId(jdbc, saved.role(), "daily"));
            assertNull(mailId(jdbc, saved.role(), "season"));
            assertFalse(seasons.pending(saved.retryAt() - 1, 50).contains(key));
            assertTrue(seasons.pending(saved.retryAt(), 50).contains(key));
            var task = maintenance(app);
            task.maintain();
            task.maintain();
            seasons.deliver(key, clock.epochSeconds());
            assertSettled(jdbc, saved.role());
            assertEquals(saved.seasonHash(), seasonHash(jdbc, saved.role()));
            assertEquals(saved.dailyMail(), mailId(jdbc, saved.role(), "daily"));
            assertEquals(2, number(jdbc, """
                    SELECT COUNT(DISTINCT m.id) FROM game_mail m JOIN game_arena_rank_prize p
                    ON p.role_id=m.role_id AND p.mail_id=m.id WHERE m.role_id=?
                    """, saved.role()));
            assertEquals(2, number(jdbc, "SELECT COUNT(*) FROM game_mail WHERE role_id=?", saved.role()));
            System.out.println("[V138] arena restart OK, unchanged frozen rewards, distinct mails=2");
        } finally {
            clock.reset();
        }
    }

    /** 手工调度仅遍历专测区服，禁止在固定时钟下推进其他测试区服的日结游标。 */
    private static ArenaSeasonMaintenance maintenance(ConfigurableApplicationContext app) {
        var servers = new ServerCatalog(app.getBean(JdbcTemplate.class), Optional.empty(),
                app.getBean(PlatformTransactionManager.class)) {
            @Override
            public List<Server> list() {
                return super.list().stream().filter(row -> FIRST.equals(row.id()) || SECOND.equals(row.id())).toList();
            }
        };
        return new ArenaSeasonMaintenance(app.getBean(ArenaSeasonService.class), servers,
                app.getBean(GameClock.class), true);
    }

    private static String mailId(JdbcTemplate jdbc, String role, String kind) {
        return jdbc.queryForObject("""
                SELECT mail_id FROM game_arena_rank_prize WHERE role_id=? AND prize_kind=? AND period_end=?
                """, String.class, role, kind, END);
    }

    private static String seasonHash(JdbcTemplate jdbc, String role) {
        return jdbc.queryForObject("""
                SELECT awards_hash FROM game_arena_rank_prize WHERE role_id=? AND prize_kind='season' AND period_end=?
                """, String.class, role, END);
    }

    private static void assertSettled(JdbcTemplate jdbc, String role) {
        assertEquals(List.of("daily", "season"), jdbc.queryForList("""
                SELECT prize_kind FROM game_arena_rank_prize WHERE role_id=? AND period_end=? ORDER BY prize_kind
                """, String.class, role, END));
        assertEquals(REDUCED, number(jdbc, "SELECT cup FROM game_role WHERE id=?", role));
        assertEquals(1, bestRank(jdbc, role));
    }

    private static void assertSchedule(JdbcTemplate jdbc, String server, long day, long season) {
        assertEquals(1, jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_arena_schedule WHERE server_id=? AND opened_at_seconds=?
                AND next_daily_end=? AND next_season_end=?
                """, Integer.class, server, END - WEEK, day, season));
    }

    private static long bestRank(JdbcTemplate jdbc, String role) {
        return number(jdbc, """
                SELECT COALESCE(MAX(amount),0) FROM game_quest_counter WHERE role_id=?
                    AND metric='ARENA_MAX_RANK' AND period_end_seconds=0 AND condition_value=0
                """, role);
    }

    private static long number(JdbcTemplate jdbc, String sql, String key) {
        return jdbc.queryForObject(sql, Long.class, key);
    }

    private static Player player(ConfigurableApplicationContext app, String server, int score) {
        var result = app.getBean(DevelopmentLoginService.class)
                .login("arena_v_" + UUID.randomUUID().toString().substring(0, 10), server);
        app.getBean(JdbcTemplate.class).update("""
                UPDATE game_role SET role_level=100, cup=?, current_main_power=5000 WHERE id=?
                """, score, result.role().id());
        return new Player(result.role().id(), "Bearer " + result.session().accessToken());
    }

    /** 为挑战者设置合法主阵容，从真实对手列表中取一名机器人，榜首不参与本次战斗。 */
    private static int prepareChallenge(ConfigurableApplicationContext app, Player player) {
        String hero = UUID.randomUUID().toString();
        app.getBean(JdbcTemplate.class).update("""
                INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10104004,100,4)
                """, hero, player.id());
        long version = app.getBean(SessionSnapshotService.class).snapshot(player.token()).mainFormation().version();
        app.getBean(MainFormationCommandService.class).save(player.token(), new MainFormationCommandService.Save(
                UUID.randomUUID().toString(), version, 1, List.of(new Lineup.Slot(2, hero))));
        return app.getBean(ArenaService.class).current(player.token()).opponents().getFirst().id();
    }
}
