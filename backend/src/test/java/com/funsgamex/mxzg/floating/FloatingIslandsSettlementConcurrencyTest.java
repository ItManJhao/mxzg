/**
 * 浮空岛双数据库压秒、结算与投递专测。两个应用共用一个独立库，手工调度只维护本夹具区服。
 * MySqlIT 共用 race 和 resume，在两段之间实际重启 MySQL；H2 重建整个应用及连接池。
 */
package com.funsgamex.mxzg.floating;

import com.funsgamex.mxzg.GameApplication;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.floating.FloatingIslandsSettlementRepository.Kind;
import com.funsgamex.mxzg.floating.FloatingIslandsSettlementRepository.PrizeKey;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.network.SessionSnapshotService;
import com.funsgamex.mxzg.protocol.GameProtocol.FloatingIslandsBuyCountRequest;
import com.funsgamex.mxzg.protocol.GameProtocol.FloatingIslandsChallengeRequest;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.server.ServerCatalog;
import com.funsgamex.mxzg.time.GameClock;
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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;

public class FloatingIslandsSettlementConcurrencyTest {
    private static final LocalDate DAY = LocalDate.of(2026, 12, 29);
    private static final long END = DAY.atTime(22, 0).atZone(FloatingIslandsSchedule.SHANGHAI).toEpochSecond();
    private static final String FIRST = "floating-a";
    private static final String SECOND = "floating-b";
    private static final long MINIMUM = 5_000_000_000L;
    private static final long MAXIMUM = 70_000_000_000L;

    private record Player(String id, String token) {}

    /** 持久化核验只跨应用传角色标识、待办摘要与到期秒，不复用旧连接。 */
    public record Checkpoint(String owner, String peerRole, List<String> hashes, long retryAt) {}

    @Test
    void simultaneousClosingAndMailDelivery() throws Exception {
        String url = "jdbc:h2:mem:floating_" + UUID.randomUUID()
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
                "--mxzg.floating-maintenance.enabled=false", "--spring.main.banner-mode=off", "--logging.level.root=WARN");
    }

    /** 两服分别恰好达最低和最高档，第一服在截止秒前后交错挑战、购次和结算。 */
    public static Checkpoint race(ConfigurableApplicationContext app, ConfigurableApplicationContext peer,
                                  boolean mysql) throws Exception {
        var jdbc = app.getBean(JdbcTemplate.class);
        var settlement = app.getBean(FloatingIslandsSettlementService.class);
        var clock = app.getBean(GameClock.class);
        var otherClock = peer.getBean(GameClock.class);
        clock.setEpochSeconds(END - 120);
        otherClock.setEpochSeconds(END - 120);
        try {
            for (var server : List.of(FIRST, SECOND)) {
                jdbc.update("""
                        INSERT INTO game_server(id,region_id,region_name,server_name,enabled,opened_at_seconds)
                        VALUES (?, 'local', '测试区', ?, TRUE, ?)
                        """, server, server, END - 86400);
                settlement.settleDue(server);
            }
            var owner = player(app, FIRST);
            var buyer = player(app, FIRST);
            var second = player(app, SECOND);
            prepareFormation(app, owner);
            seed(jdbc, FIRST, owner.id(), MINIMUM);
            seed(jdbc, SECOND, second.id(), MAXIMUM);
            closeAtBoundary(app, peer, mysql, owner, buyer);
            assertEquals(2, number(jdbc, "SELECT COUNT(*) FROM game_floating_prize WHERE role_id=?", owner.id()));
            assertEquals(0, number(jdbc, "SELECT COUNT(*) FROM game_floating_prize WHERE role_id=?", buyer.id()));
            assertEquals(2, number(jdbc, "SELECT COUNT(*) FROM game_floating_prize WHERE role_id=?", second.id()));
            competeForMail(app, peer, mysql, second.id());
            return deferBoth(app, owner.id(), second.id());
        } finally {
            clock.reset();
            otherClock.reset();
        }
    }

    /** 已开始的挑战和购次先停在场次锁上。两实例越过 22 点并发结算，真实库确认锁等待后再放行。 */
    private static void closeAtBoundary(ConfigurableApplicationContext app, ConfigurableApplicationContext peer,
                                        boolean mysql, Player owner, Player buyer) throws Exception {
        var jdbc = app.getBean(JdbcTemplate.class);
        long version = number(jdbc, "SELECT SUM(state_revision) FROM game_role WHERE server_id=?", FIRST);
        var challenge = FloatingIslandsChallengeRequest.newBuilder().setRequestId(uuid())
                .setExpectedSessionDay(DAY.toString()).build();
        var buy = FloatingIslandsBuyCountRequest.newBuilder().setRequestId(uuid()).setExpectedBoughtCount(0)
                .setExpectedSessionDay(DAY.toString()).setExpectedPrice(100).build();
        var service = app.getBean(FloatingIslandsService.class);
        var second = peer.getBean(FloatingIslandsService.class);
        var otherSettlement = peer.getBean(FloatingIslandsSettlementService.class);
        try (var pool = Executors.newFixedThreadPool(5);
             var blocker = jdbc.getDataSource().getConnection();
             var lock = blocker.prepareStatement("""
                     SELECT total_damage FROM game_floating_session WHERE server_id=? AND session_day=? FOR UPDATE
                     """)) {
            blocker.setAutoCommit(false);
            lock.setString(1, FIRST);
            lock.setObject(2, DAY);
            try (var row = lock.executeQuery()) {
                assertTrue(row.next());
            }
            var jobs = new ArrayList<Future<?>>();
            try {
                jobs.add(pool.submit(() -> expectClosed(() -> service.challenge(owner.token(), challenge))));
                jobs.add(pool.submit(() -> expectClosed(() -> second.buyCount(buyer.token(), buy))));
                blocked(jdbc, mysql, "game_floating_session", 2, jobs);
                app.getBean(GameClock.class).setEpochSeconds(END);
                peer.getBean(GameClock.class).setEpochSeconds(END);
                app.getBean(FloatingIslandsMaintenance.class).maintain();
                assertEquals(0, settled(jdbc, FIRST));
                jobs.add(pool.submit(() -> otherSettlement.settleDue(FIRST)));
                blocked(jdbc, mysql, "game_floating_session", 3, jobs);
                jobs.add(pool.submit(() -> service.info(owner.token())));
                blocked(jdbc, mysql, "game_server", 1, jobs);
                pool.submit(() -> otherSettlement.settleDue(SECOND)).get(10, TimeUnit.SECONDS);
                assertEquals(1, settled(jdbc, SECOND));
                assertEquals(0, settled(jdbc, FIRST));
            } finally {
                blocker.rollback();
            }
            for (var result : jobs) {
                result.get(20, TimeUnit.SECONDS);
            }
        }
        assertEquals(1, settled(jdbc, FIRST));
        assertEquals(MINIMUM, number(jdbc, "SELECT total_damage FROM game_floating_session WHERE server_id=?", FIRST));
        assertEquals(1, number(jdbc, "SELECT used_count FROM game_floating_role WHERE role_id=?", owner.id()));
        assertEquals(0, number(jdbc, "SELECT COUNT(*) FROM game_floating_role WHERE role_id=?", buyer.id()));
        assertEquals(1000, number(jdbc, "SELECT diamonds FROM game_role WHERE id=?", buyer.id()));
        assertEquals(0, number(jdbc, "SELECT COUNT(*) FROM game_floating_request WHERE role_id IN (?,?)",
                owner.id(), buyer.id()));
        assertEquals(version, number(jdbc, "SELECT SUM(state_revision) FROM game_role WHERE server_id=?", FIRST));
    }

    private static void expectClosed(Runnable job) {
        assertEquals("FLOATING_NOT_OPEN", assertThrows(ResponseStatusException.class, job::run).getReason());
    }

    /** 同一待办的锁由两个独立实例竞争，库存版本和邮件数不因重复调度翻倍。 */
    private static void competeForMail(ConfigurableApplicationContext app, ConfigurableApplicationContext peer,
                                       boolean mysql, String role) throws Exception {
        var jdbc = app.getBean(JdbcTemplate.class);
        var key = new PrizeKey(SECOND, DAY, role, Kind.RANK);
        try (var pool = Executors.newFixedThreadPool(2);
             var blocker = jdbc.getDataSource().getConnection();
             var lock = blocker.prepareStatement("""
                     SELECT mail_id FROM game_floating_prize WHERE role_id=? AND prize_kind='RANK' FOR UPDATE
                     """)) {
            blocker.setAutoCommit(false);
            lock.setString(1, role);
            try (var row = lock.executeQuery()) {
                assertTrue(row.next());
            }
            var jobs = List.of(app, peer).stream().map(context -> pool.submit(
                    () -> context.getBean(FloatingIslandsSettlementService.class).deliver(key))).toList();
            try {
                blocked(jdbc, mysql, "game_floating_prize", 2, jobs);
            } finally {
                blocker.rollback();
            }
            for (var result : jobs) {
                result.get(20, TimeUnit.SECONDS);
            }
        }
        assertEquals(1, number(jdbc, "SELECT COUNT(*) FROM game_mail WHERE role_id=?", role));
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
                System.out.println("[floating] " + (mysql ? "MySQL" : "H2") + " " + table + " blocked=" + waiting);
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

    /** 第一服塞满 256 封，两种奖励各自延期；第二服的伤害信仍能送达。 */
    private static Checkpoint deferBoth(ConfigurableApplicationContext app, String owner, String peerRole) {
        var jdbc = app.getBean(JdbcTemplate.class);
        jdbc.batchUpdate("""
                INSERT INTO game_mail(id,role_id,title,content,created_at_seconds,is_read,is_claimed,
                                      attachment_count,attachments_json)
                VALUES (?,?,'floating-fill','floating',?,FALSE,FALSE,0,'[]')
                """, IntStream.range(0, 256).mapToObj(i -> new Object[]{uuid(), owner, END}).toList());
        var clock = app.getBean(GameClock.class);
        long before = clock.epochSeconds();
        maintenance(app).maintain();
        var times = jdbc.queryForList("""
                SELECT retry_at FROM game_floating_prize WHERE role_id=? AND mail_id IS NULL ORDER BY retry_at
                """, Long.class, owner);
        assertEquals(2, times.size());
        assertTrue(times.getFirst() >= before + 60 && times.getLast() <= clock.epochSeconds() + 60);
        assertEquals(256, jdbc.update("DELETE FROM game_mail WHERE role_id=? AND title='floating-fill'", owner));
        for (var kind : Kind.values()) {
            app.getBean(FloatingIslandsSettlementService.class).deliver(new PrizeKey(FIRST, DAY, owner, kind));
        }
        assertEquals(0, number(jdbc, "SELECT COUNT(*) FROM game_mail WHERE role_id=?", owner));
        assertLetters(app, peerRole, MAXIMUM, 3500, 1_000_000);
        return new Checkpoint(owner, peerRole, hashes(jdbc, owner), times.getLast());
    }

    /** 进程重启后反复扫描，确认两种附件均按原值且各送达一封。 */
    public static void resume(ConfigurableApplicationContext app, Checkpoint saved) {
        var clock = app.getBean(GameClock.class);
        var jdbc = app.getBean(JdbcTemplate.class);
        clock.setEpochSeconds(saved.retryAt());
        try {
            assertEquals(saved.hashes(), hashes(jdbc, saved.owner()));
            assertEquals(0, number(jdbc, "SELECT COUNT(*) FROM game_mail WHERE role_id=?", saved.owner()));
            var job = maintenance(app);
            job.maintain();
            job.maintain();
            assertLetters(app, saved.owner(), MINIMUM, 200, 250_000);
            assertLetters(app, saved.peerRole(), MAXIMUM, 3500, 1_000_000);
            assertEquals(saved.hashes(), hashes(jdbc, saved.owner()));
            assertHistoricalRewards(app, saved.owner());
            System.out.println("[floating] restart, 256+60s, exactly two mails, threshold and rank limits OK");
        } finally {
            clock.reset();
        }
    }

    /** 验真实邮箱表中的模板参数、落库附件及持久标记，不仅验待办数量。 */
    private static void assertLetters(ConfigurableApplicationContext app, String role, long threshold,
                                      int currency, int gold) {
        var jdbc = app.getBean(JdbcTemplate.class);
        assertEquals(2, number(jdbc, "SELECT COUNT(*) FROM game_mail WHERE role_id=?", role));
        var payloads = app.getBean(RewardReceiptPayloads.class);
        for (var kind : Kind.values()) {
            boolean rank = kind == Kind.RANK;
            var rewards = rank ? List.of(new Reward(902034, 3600), new Reward(900002, 300))
                    : List.of(new Reward(902034, currency), new Reward(900001, gold));
            String argument = rank ? "1" : Long.toString(threshold);
            int titleKey = rank ? 990000571 : 990000561;
            assertEquals(1, number(jdbc, """
                    SELECT COUNT(*) FROM game_mail m JOIN game_floating_prize p ON m.id=p.mail_id AND m.role_id=p.role_id
                    WHERE p.role_id=? AND p.prize_kind=? AND p.session_day=? AND m.title_lang_id=? AND m.content_lang_id=?
                    AND m.template_params_json=? AND m.attachment_count=2 AND m.attachments_json=? AND m.content LIKE ?
                    """, role, kind.name(), DAY, titleKey, titleKey + 1, "[\"" + argument + "\"]",
                    payloads.freeze(rewards).json(), "%" + argument + "%"));
        }
    }

    /** 故意留两场未结跨周。499 名同分，末两人等伤但较大 ID 先达，0 伤角色只有购买记录。 */
    private static void assertHistoricalRewards(ConfigurableApplicationContext app, String owner) {
        var jdbc = app.getBean(JdbcTemplate.class);
        var older = DAY.minusWeeks(2);
        var newer = DAY.minusWeeks(1);
        jdbc.update("""
                INSERT INTO game_floating_session(server_id,session_day,total_damage) VALUES (?,?,?),(?,?,?)
                """, FIRST, older, 4_999_000_000L, FIRST, newer, MAXIMUM);
        jdbc.update("""
                INSERT INTO game_floating_role(server_id,session_day,role_id,total_damage,best_damage,last_damage_at,used_count)
                VALUES (?,?,?,4999000000,4999000000,?,1)
                """, FIRST, older, owner, END - 14 * 86400 - 1);
        var players = new ArrayList<Object[]>();
        var rows = new ArrayList<Object[]>();
        for (int i = 1; i <= 502; i++) {
            String id = participant(i);
            players.add(new Object[]{id, id, FIRST, id, id});
            long damage = i < 500 ? 140_000_000L : i == 502 ? 0L : 70_000_000L;
            rows.add(new Object[]{FIRST, newer, id, damage, damage,
                    END - 7 * 86400 - (i == 501 ? 2 : 1), i == 502 ? 0 : 1, i == 502 ? 1 : 0});
        }
        jdbc.batchUpdate("""
                INSERT INTO game_role(id,account_key,server_id,login_account,nickname,role_level,gold,diamonds)
                VALUES (?,?,?,?,?,85,0,0)
                """, players);
        jdbc.batchUpdate("""
                INSERT INTO game_floating_role(server_id,session_day,role_id,total_damage,best_damage,last_damage_at,
                                               used_count,bought_count) VALUES (?,?,?,?,?,?,?,?)
                """, rows);
        var settlement = app.getBean(FloatingIslandsSettlementService.class);
        settlement.settleDue(FIRST);
        settlement.settleDue(FIRST);
        assertEquals(3, settled(jdbc, FIRST));
        assertEquals(List.of("RANK"), jdbc.queryForList("""
                SELECT prize_kind FROM game_floating_prize WHERE server_id=? AND session_day=?
                """, String.class, FIRST, older));
        assertEquals(500, number(jdbc, """
                SELECT COUNT(*) FROM game_floating_prize WHERE server_id=? AND session_day=? AND prize_kind='RANK'
                """, FIRST, newer));
        assertEquals(501, number(jdbc, """
                SELECT COUNT(*) FROM game_floating_prize WHERE server_id=? AND session_day=?
                AND prize_kind='DAMAGE' AND template_param='70000000000'
                """, FIRST, newer));
        assertEquals(1, number(jdbc, """
                SELECT COUNT(*) FROM game_floating_prize WHERE role_id=? AND prize_kind='RANK' AND template_param='500'
                """, participant(501)));
        assertEquals(1, number(jdbc, "SELECT COUNT(*) FROM game_floating_prize WHERE role_id=?", participant(500)));
        assertEquals(0, number(jdbc, "SELECT COUNT(*) FROM game_floating_prize WHERE role_id=?", participant(502)));
    }

    /** 手工启动真实调度逻辑，区服列表限定在两个专用测试区。 */
    private static FloatingIslandsMaintenance maintenance(ConfigurableApplicationContext app) {
        var servers = new ServerCatalog(app.getBean(JdbcTemplate.class), Optional.empty(),
                app.getBean(PlatformTransactionManager.class)) {
            @Override
            public List<Server> list() {
                return super.list().stream().filter(row -> FIRST.equals(row.id()) || SECOND.equals(row.id())).toList();
            }
        };
        return new FloatingIslandsMaintenance(app.getBean(FloatingIslandsSettlementService.class), servers, true);
    }

    private static String participant(int index) {
        return String.format(Locale.ROOT, "fa000000-0000-0000-0000-%012d", index);
    }

    private static String uuid() {
        return UUID.randomUUID().toString();
    }

    private static List<String> hashes(JdbcTemplate jdbc, String owner) {
        return jdbc.queryForList("""
                SELECT awards_hash FROM game_floating_prize WHERE role_id=? ORDER BY prize_kind
                """, String.class, owner);
    }

    private static long settled(JdbcTemplate jdbc, String server) {
        return number(jdbc, "SELECT COUNT(*) FROM game_floating_session WHERE server_id=? AND settled_at IS NOT NULL",
                server);
    }

    private static long number(JdbcTemplate jdbc, String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }

    private static Player player(ConfigurableApplicationContext app, String server) {
        var result = app.getBean(DevelopmentLoginService.class).login("fi_" + uuid().substring(0, 10), server);
        app.getBean(JdbcTemplate.class).update("UPDATE game_role SET role_level=85,diamonds=1000 WHERE id=?",
                result.role().id());
        return new Player(result.role().id(), "Bearer " + result.session().accessToken());
    }

    private static void prepareFormation(ConfigurableApplicationContext app, Player owner) {
        String hero = uuid();
        app.getBean(JdbcTemplate.class).update("""
                INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10104004,1,4,0)
                """, hero, owner.id());
        long version = app.getBean(SessionSnapshotService.class).snapshot(owner.token()).mainFormation().version();
        app.getBean(MainFormationCommandService.class).save(owner.token(), new MainFormationCommandService.Save(
                uuid(), version, 1, List.of(new Lineup.Slot(2, hero))));
    }

    private static void seed(JdbcTemplate jdbc, String server, String role, long damage) {
        assertEquals(1, jdbc.update("UPDATE game_floating_session SET total_damage=? WHERE server_id=? AND session_day=?",
                damage, server, DAY));
        jdbc.update("""
                INSERT INTO game_floating_role(server_id,session_day,role_id,total_damage,best_damage,last_damage_at,used_count)
                VALUES (?,?,?,?,?,?,1)
                """, server, DAY, role, damage, damage, END - 300);
    }
}
