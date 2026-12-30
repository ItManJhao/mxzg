/**
 * 时空魔塔周榜双实例回归。用真实锁等待控制封榜与投递的交错次序，H2 重建应用，MySqlIT 另重启数据库。
 * 开关关闭公共后台，只显式驱动专测区服；测试时钟、角色和奖单不连接个人服。
 */
package com.funsgamex.mxzg.timetower;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.GameApplication;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.server.ServerCatalog;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.timetower.TimeTowerSettlementRepository.PrizeKey;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

public class TimeTowerSettlementConcurrencyTest {
    private static final LocalDate WEEK = LocalDate.of(2026, 12, 28);
    private static final long END = WEEK.plusDays(6).atTime(23, 30).atZone(TimeTowerSchedule.SHANGHAI).toEpochSecond();
    private static final String FIRST = "tower-close";
    private static final String SECOND = "tower-past";
    private static final String OWNER = participant(3001);
    private static final String OTHER = participant(3002);

    /** 重启前只带出邮件标识、未投递的附件摘要和到期时间。 */
    public record Checkpoint(String delivered, String hash, long retryAt) {}

    @Test
    void racingWeeklySettlementAndDelivery() throws Exception {
        String url = "jdbc:h2:mem:time_tower_" + UUID.randomUUID()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=30000";
        Checkpoint saved;
        try (var app = h2(url); var peer = h2(url)) {
            saved = race(app, peer, false);
        }
        try (var restarted = h2(url)) {
            resume(restarted, saved);
        }
    }

    /** 本机连接和个人服时钟均不得进入此用例。 */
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
                "--mxzg.floating-maintenance.enabled=false", "--mxzg.time-tower-maintenance.enabled=false",
                "--spring.main.banner-mode=off", "--logging.level.root=WARN");
    }

    /** 同服双实例先争封榜，再争同一封信；另一封因邮箱满留到重启后。 */
    public static Checkpoint race(ConfigurableApplicationContext app, ConfigurableApplicationContext peer,
                                  boolean mysql) throws Exception {
        var jdbc = app.getBean(JdbcTemplate.class);
        var clock = app.getBean(GameClock.class);
        var otherClock = peer.getBean(GameClock.class);
        var settlement = app.getBean(TimeTowerSettlementService.class);
        clock.setEpochSeconds(END - 120);
        otherClock.setEpochSeconds(END - 120);
        try {
            for (String server : List.of(FIRST, SECOND)) {
                jdbc.update("""
                        INSERT INTO game_server(id,region_id,region_name,server_name,enabled,opened_at_seconds)
                        VALUES (?, 'local', '测试区', ?, TRUE, ?)
                        """, server, server, END - 30 * 86400);
                settlement.settleDue(server);
            }
            for (String role : List.of(OWNER, OTHER)) {
                jdbc.update("""
                        INSERT INTO game_role(id,account_key,server_id,login_account,nickname,role_level,gold,diamonds)
                        VALUES (?,?,?,?,?,95,0,0)
                        """, role, role, FIRST, role, role);
                jdbc.update("""
                        INSERT INTO game_time_tower_role(server_id,role_id,current_layer,max_layer,reached_at,
                                best_power,fail_count,fail_day,season_week,week_pass,marks_json)
                        VALUES (?,?,1,1,?,100,0,?,?,1,'[]')
                        """, FIRST, role, END - 300, WEEK, WEEK);
            }
            competeForSeason(app, peer, mysql);
            assertEquals(2, number(jdbc, "SELECT COUNT(*) FROM game_time_tower_prize WHERE server_id=?", FIRST));
            competeForMail(app, peer, mysql);
            return defer(app);
        } finally {
            clock.reset();
            otherClock.reset();
        }
    }

    /** 挑战已进入事务等待赛季锁，切到周日 23:30。两份封榜请求必须串行，正在等锁的旧挑战也不能越界。 */
    private static void competeForSeason(ConfigurableApplicationContext app, ConfigurableApplicationContext peer,
                                         boolean mysql) throws Exception {
        var jdbc = app.getBean(JdbcTemplate.class);
        var settlement = app.getBean(TimeTowerSettlementService.class);
        var tx = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
        try (var pool = Executors.newFixedThreadPool(3);
             var blocker = jdbc.getDataSource().getConnection();
             var lock = blocker.prepareStatement("""
                     SELECT settled_at FROM game_time_tower_season WHERE server_id=? AND season_week=? FOR UPDATE
                     """)) {
            blocker.setAutoCommit(false);
            lock.setString(1, FIRST);
            lock.setObject(2, WEEK);
            try (var row = lock.executeQuery()) {
                assertTrue(row.next());
            }
            var jobs = new ArrayList<Future<?>>();
            try {
                jobs.add(pool.submit(() -> {
                    var failure = assertThrows(ResponseStatusException.class,
                            () -> tx.executeWithoutResult(ignored -> settlement.lockSeason(FIRST, WEEK)));
                    assertEquals("TIME_TOWER_NOT_OPEN", failure.getReason());
                }));
                blocked(jdbc, mysql, "game_time_tower_season", 1, jobs);
                app.getBean(GameClock.class).setEpochSeconds(END);
                peer.getBean(GameClock.class).setEpochSeconds(END);
                app.getBean(TimeTowerMaintenance.class).maintain();
                assertEquals(0, number(jdbc, "SELECT COUNT(*) FROM game_time_tower_prize WHERE server_id=?", FIRST));
                jobs.add(pool.submit(() -> settlement.settleDue(FIRST)));
                blocked(jdbc, mysql, "game_time_tower_season", 2, jobs);
                jobs.add(pool.submit(() -> peer.getBean(TimeTowerSettlementService.class).settleDue(FIRST)));
                blocked(jdbc, mysql, "game_server", 1, jobs);
            } finally {
                blocker.rollback();
            }
            for (var result : jobs) {
                result.get(20, TimeUnit.SECONDS);
            }
        }
        assertEquals(1, number(jdbc, """
                SELECT COUNT(*) FROM game_time_tower_season WHERE server_id=? AND settled_at IS NOT NULL
                """, FIRST));
    }

    /** 固定待办锁，确保两个独立应用都实际进入投递事务。 */
    private static void competeForMail(ConfigurableApplicationContext app, ConfigurableApplicationContext peer,
                                       boolean mysql) throws Exception {
        var jdbc = app.getBean(JdbcTemplate.class);
        var key = new PrizeKey(FIRST, WEEK, OTHER);
        try (var pool = Executors.newFixedThreadPool(2);
             var blocker = jdbc.getDataSource().getConnection();
             var lock = blocker.prepareStatement("""
                     SELECT mail_id FROM game_time_tower_prize WHERE server_id=? AND season_week=? AND role_id=? FOR UPDATE
                     """)) {
            blocker.setAutoCommit(false);
            lock.setString(1, FIRST);
            lock.setObject(2, WEEK);
            lock.setString(3, OTHER);
            try (var row = lock.executeQuery()) {
                assertTrue(row.next());
            }
            var jobs = List.of(app, peer).stream().map(context -> pool.submit(
                    () -> context.getBean(TimeTowerSettlementService.class).deliver(key))).toList();
            try {
                blocked(jdbc, mysql, "game_time_tower_prize", 2, jobs);
            } finally {
                blocker.rollback();
            }
            for (var result : jobs) {
                result.get(20, TimeUnit.SECONDS);
            }
        }
        assertLetter(app, OTHER, 2, 1500);
    }

    /** 不用固定睡眠猜测谁先跑到锁上，以两种数据库的实际等待状态作屏障。 */
    private static void blocked(JdbcTemplate jdbc, boolean mysql, String table, int count,
                                List<? extends Future<?>> jobs) throws Exception {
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
            if (waiting == count) {
                System.out.println("[time-tower] " + (mysql ? "MySQL" : "H2") + " " + table + " blocked=" + waiting);
                return;
            }
            for (var result : jobs) {
                if (result.isDone()) {
                    result.get();
                    fail("阻塞解除前操作提前返回 " + table);
                }
            }
            Thread.sleep(25);
        } while (System.nanoTime() < deadline);
        assertEquals(count, waiting, table);
    }

    /** 满箱失败回滚，本封单独延期 60 秒，立即清空测试信件仍须等到期。 */
    private static Checkpoint defer(ConfigurableApplicationContext app) {
        var jdbc = app.getBean(JdbcTemplate.class);
        jdbc.batchUpdate("""
                INSERT INTO game_mail(id,role_id,title,content,created_at_seconds,is_read,is_claimed,
                                      attachment_count,attachments_json)
                VALUES (?,?,'tower-fill','tower',?,FALSE,FALSE,0,'[]')
                """, IntStream.range(0, 256).mapToObj(i -> new Object[]{UUID.randomUUID().toString(), OWNER, END}).toList());
        var clock = app.getBean(GameClock.class);
        long before = clock.epochSeconds();
        maintenance(app).maintain();
        long retry = number(jdbc, "SELECT retry_at FROM game_time_tower_prize WHERE role_id=? AND mail_id IS NULL", OWNER);
        assertTrue(retry >= before + 60 && retry <= clock.epochSeconds() + 60);
        assertEquals(256, jdbc.update("DELETE FROM game_mail WHERE role_id=? AND title='tower-fill'", OWNER));
        app.getBean(TimeTowerSettlementService.class).deliver(new PrizeKey(FIRST, WEEK, OWNER));
        assertEquals(0, number(jdbc, "SELECT COUNT(*) FROM game_mail WHERE role_id=?", OWNER));
        return new Checkpoint(jdbc.queryForObject("SELECT mail_id FROM game_time_tower_prize WHERE role_id=?",
                String.class, OTHER), hash(jdbc), retry);
    }

    /** 重启后两次扫描，已投的 ID 不变，原待办按冻结附件发送，不会改档。 */
    public static void resume(ConfigurableApplicationContext app, Checkpoint saved) {
        var clock = app.getBean(GameClock.class);
        var jdbc = app.getBean(JdbcTemplate.class);
        clock.setEpochSeconds(saved.retryAt());
        try {
            var job = maintenance(app);
            job.maintain();
            job.maintain();
            assertLetter(app, OWNER, 1, 2000);
            assertLetter(app, OTHER, 2, 1500);
            assertEquals(saved.delivered(), jdbc.queryForObject("SELECT mail_id FROM game_time_tower_prize WHERE role_id=?",
                    String.class, OTHER));
            assertEquals(saved.hash(), hash(jdbc));
            verifyMissedWeeks(app);
            System.out.println("[time-tower] restart, 256+60s, rank/join cutoffs, rollback and idle weeks OK");
        } finally {
            clock.reset();
        }
    }

    private static String hash(JdbcTemplate jdbc) {
        return jdbc.queryForObject("SELECT awards_hash FROM game_time_tower_prize WHERE role_id=?", String.class, OWNER);
    }

    /** 核对归属、模板、空参数及通天塔币与两种宝箱的实际附件。 */
    private static void assertLetter(ConfigurableApplicationContext app, String role, int rank, int currency) {
        var jdbc = app.getBean(JdbcTemplate.class);
        assertEquals(1, number(jdbc, "SELECT COUNT(*) FROM game_mail WHERE role_id=?", role));
        var rewards = List.of(new Reward(902035, currency), new Reward(1011003, 1), new Reward(1021003, 1));
        assertEquals(1, number(jdbc, """
                SELECT COUNT(*) FROM game_mail m JOIN game_time_tower_prize p ON m.id=p.mail_id AND m.role_id=p.role_id
                WHERE p.role_id=? AND p.rank_value=? AND p.prize_kind='RANK' AND p.season_week=?
                AND m.title_lang_id=990000621 AND m.content_lang_id=990000622 AND m.template_params_json='[]'
                AND m.attachment_count=3 AND m.attachments_json=? AND p.awards_json=m.attachments_json
                """, role, rank, WEEK, app.getBean(RewardReceiptPayloads.class).freeze(rewards).json()));
    }

    /** 第二服从上次建季起无人请求。排名取永久进度，参与奖只认原周通关与截止前 14 天内真实登录。 */
    private static void verifyMissedWeeks(ConfigurableApplicationContext app) {
        var jdbc = app.getBean(JdbcTemplate.class);
        var players = new ArrayList<Object[]>();
        var scores = new ArrayList<Object[]>();
        for (int i = 1; i <= 1008; i++) {
            String id = participant(i);
            long cutoff = END - 14 * 86400;
            long login = switch (i) {
                case 1001 -> cutoff;
                case 1002 -> cutoff - 1;
                case 1003, 1004 -> END + 1;
                default -> END - 1;
            };
            players.add(new Object[]{id, id, SECOND, id, id, login});
            int layer = i <= 1000 ? 10 : i <= 1005 ? 2 : i == 1008 ? 0 : 1;
            int wins = i == 1005 || layer == 0 ? 0 : 1;
            var week = i == 1006 ? WEEK.minusWeeks(1) : WEEK;
            long reached = switch (i) {
                case 3 -> END - 600;
                case 1006 -> END - 8 * 86400;
                case 1008 -> 0;
                default -> END - 300;
            };
            scores.add(new Object[]{SECOND, id, layer, layer, reached, i == 2 ? 200 : 100, week, week, wins,
                    i == 1004 ? END - 305 : 0L});
        }
        jdbc.batchUpdate("""
                INSERT INTO game_role(id,account_key,server_id,login_account,nickname,role_level,gold,diamonds,
                        last_login_at_seconds) VALUES (?,?,?,?,?,95,0,0,?)
                """, players);
        jdbc.batchUpdate("""
                INSERT INTO game_time_tower_role(server_id,role_id,current_layer,max_layer,reached_at,best_power,
                        fail_count,fail_day,season_week,week_pass,marks_json,last_win_login_at)
                VALUES (?,?,?,?,?,?,0,?,?,?,'[]',?)
                """, scores);
        var settlement = app.getBean(TimeTowerSettlementService.class);
        app.getBean(GameClock.class).setEpochSeconds(END + 7 * 86400 + 1800);
        // 在第四个批次制造主键冲突，验证前面三批和赛季状态一并回滚。
        jdbc.update("""
                INSERT INTO game_time_tower_prize(server_id,season_week,role_id,prize_kind,rank_value,
                    title,body,awards_json,awards_hash) VALUES (?,?,?,'RANK',1000,'test','test','[]',?)
                """, SECOND, WEEK, participant(1000), "0".repeat(64));
        assertThrows(DataIntegrityViolationException.class, () -> settlement.settleDue(SECOND));
        assertEquals(1, jdbc.update("DELETE FROM game_time_tower_prize WHERE server_id=?", SECOND));
        assertEquals(0, number(jdbc, """
                SELECT COUNT(*) FROM game_time_tower_season WHERE server_id=? AND settled_at IS NOT NULL
                """, SECOND));
        settlement.settleDue(SECOND);
        settlement.settleDue(SECOND);
        assertEquals(2, number(jdbc, """
                SELECT COUNT(*) FROM game_time_tower_season WHERE server_id=? AND settled_at IS NOT NULL
                """, SECOND));
        assertEquals(1000, number(jdbc, """
                SELECT COUNT(*) FROM game_time_tower_prize WHERE server_id=? AND season_week=? AND prize_kind='RANK'
                """, SECOND, WEEK));
        assertEquals(1000, number(jdbc, """
                SELECT COUNT(*) FROM game_time_tower_prize WHERE server_id=? AND season_week=?
                """, SECOND, WEEK.plusWeeks(1)));
        assertEquals(List.of(participant(3), participant(2), participant(1), participant(4)), jdbc.queryForList("""
                SELECT role_id FROM game_time_tower_prize WHERE server_id=? AND season_week=? ORDER BY rank_value LIMIT 4
                """, String.class, SECOND, WEEK));
        assertEquals(List.of(participant(1001), participant(1004), participant(1007)), jdbc.queryForList("""
                SELECT role_id FROM game_time_tower_prize WHERE server_id=? AND prize_kind='JOIN' ORDER BY rank_value
                """, String.class, SECOND));
        var payloads = app.getBean(RewardReceiptPayloads.class);
        int[] ranks = {1, 2, 3, 4, 10, 11, 20, 21, 50, 51, 100, 101, 300, 301, 1000, 1001};
        int[] coins = {2000, 1500, 1000, 1000, 1000, 800, 800, 700, 700, 600, 600, 500, 500, 400, 400, 300};
        for (int i = 0; i < ranks.length; i++) {
            int rank = ranks[i];
            var items = List.of(new Reward(902035, coins[i]), new Reward(rank <= 3 ? 1011003 : 1011002, 1),
                    new Reward(rank <= 3 ? 1021003 : 1021002, 1));
            assertEquals(payloads.freeze(items).json(), jdbc.queryForObject("""
                    SELECT awards_json FROM game_time_tower_prize WHERE server_id=? AND season_week=? AND rank_value=?
                    """, String.class, SECOND, WEEK, rank));
        }
        // 漏结的参与奖可按冻结的附件独立投递，重试不叠加。
        var join = new PrizeKey(SECOND, WEEK, participant(1001));
        settlement.deliver(join);
        settlement.deliver(join);
        assertEquals(1, number(jdbc, """
                SELECT COUNT(*) FROM game_mail m JOIN game_time_tower_prize p ON m.id=p.mail_id AND m.role_id=p.role_id
                WHERE p.role_id=? AND p.prize_kind='JOIN' AND m.attachment_count=3 AND m.attachments_json=p.awards_json
                """, join.role()));
    }

    /** 手工驱动第一个区服，第二服模拟离线漏结。 */
    private static TimeTowerMaintenance maintenance(ConfigurableApplicationContext app) {
        var servers = new ServerCatalog(app.getBean(JdbcTemplate.class), Optional.empty(),
                app.getBean(PlatformTransactionManager.class)) {
            @Override
            public List<Server> list() {
                return super.list().stream().filter(row -> FIRST.equals(row.id())).toList();
            }
        };
        return new TimeTowerMaintenance(app.getBean(TimeTowerSettlementService.class), servers, true);
    }

    private static String participant(int index) {
        return String.format(Locale.ROOT, "fb000000-0000-0000-0000-%012d", index);
    }

    private static long number(JdbcTemplate jdbc, String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }
}
