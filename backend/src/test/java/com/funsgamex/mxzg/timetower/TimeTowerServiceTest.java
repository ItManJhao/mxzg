/** 时空魔塔双库事务验收。使用真实主队、真实镶嵌和战斗结果，隔离角色不写入个人服。 */
package com.funsgamex.mxzg.timetower;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.doReturn;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.*;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:time_tower_service;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false",
    "mxzg.arena-maintenance.enabled=false", "mxzg.floating-maintenance.enabled=false",
    "mxzg.time-tower-maintenance.enabled=false"
})
@ActiveProfiles("local")
public class TimeTowerServiceTest {
    private static final String WEEK = "2026-12-28";
    @Autowired private ConfigurableApplicationContext app;
    @MockitoSpyBean private WorldLevelService worlds;

    @Test
    void shanghaiCutoffsAndWorldGate() {
        var rules = app.getBean(TimeTowerRules.class);
        var opening = at("2026-12-28T00:00", rules);
        assertEquals(WEEK, opening.week().toString());
        assertEquals(2, opening.stage());
        assertEquals(2, at("2027-01-03T23:29:59", rules).stage());
        assertEquals(seconds("2027-01-03T23:30"), opening.stageEnd());
        assertEquals(3, at("2027-01-03T23:30", rules).stage());
        assertEquals(opening.nextStart(), at("2027-01-03T23:59:59", rules).stageEnd());
        assertEquals(2, at("2027-01-04T00:00", rules).stage());
        assertEquals(seconds("2027-01-04T00:00"), opening.nextStart());
        var fixture = new Fixture(app);
        fixture.clock.setEpochSeconds(seconds(WEEK + "T12:00"));
        try {
            var p = fixture.player(95);
            doReturn(new WorldLevelService.Snapshot("local-1", 0, 0, 0, 1)).when(worlds).current("local-1");
            reject("TIME_TOWER_WORLD_LEVEL", () -> fixture.service.info(p.token()));
            reject("TIME_TOWER_WORLD_LEVEL", () -> fixture.service.challenge(p.token(), request(1)));
        } finally {
            fixture.clock.reset();
        }
    }

    @Test
    void realProgressAndReceipts() throws Exception {
        verifyTimeTower(app);
    }

    /** 供 MySqlIT 复用，时间偏移只在本用例有效。 */
    public static void verifyTimeTower(ConfigurableApplicationContext app) throws Exception {
        var fixture = new Fixture(app);
        try {
            fixture.clock.setEpochSeconds(seconds(WEEK + "T12:00"));
            fixture.enforceHeartsAndGems();
            fixture.leaderboard();
            fixture.jumpAndReplay();
        } finally {
            fixture.clock.reset();
        }
    }

    private record Player(String id, String token) {}

    private static final class Fixture {
        private final DevelopmentLoginService login;
        private final MainFormationCommandService formations;
        private final HeroMainPowerService power;
        private final RoleRepository roles;
        private final TimeTowerService service;
        private final TimeTowerRules rules;
        private final JdbcTemplate jdbc;
        private final GameClock clock;

        Fixture(ConfigurableApplicationContext app) {
            login = app.getBean(DevelopmentLoginService.class);
            formations = app.getBean(MainFormationCommandService.class);
            power = app.getBean(HeroMainPowerService.class);
            roles = app.getBean(RoleRepository.class);
            service = app.getBean(TimeTowerService.class);
            rules = app.getBean(TimeTowerRules.class);
            jdbc = app.getBean(JdbcTemplate.class);
            clock = app.getBean(GameClock.class);
        }

        private Player player(int level) {
            var signed = login.login("tt_" + id().substring(0, 15), "local-1");
            jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, signed.role().id());
            return new Player(signed.role().id(), "Bearer " + signed.session().accessToken());
        }

        /** 同一套实际镶嵌只给上阵英雄计星。第 722 关故意用单人弱队制造三场败战。 */
        void enforceHeartsAndGems() {
            var p = player(94);
            reject("TIME_TOWER_ROLE_LEVEL", () -> service.info(p.token()));
            reject("TIME_TOWER_ROLE_LEVEL", () -> service.challenge(p.token(), request(1)));
            level(p, 95);
            assertEquals(0, rank(p).getOwn().getRank());
            assertEquals(3, service.info(p.token()).getRemainingHearts());
            reject("TIME_TOWER_EMPTY_TEAM", () -> service.challenge(p.token(), request(1)));
            reject("TIME_TOWER_INVALID", () -> service.challenge(p.token(), request(1).toBuilder().setRequestId("x").build()));
            reject("TIME_TOWER_SEASON_CHANGED", () -> service.challenge(p.token(),
                    request(1).toBuilder().setExpectedSeasonWeek("2026-12-21").build()));
            var hero = team(p, false);
            seed(p.id(), 721, 55, 321);
            for (int i = 1; i <= 3; i++) {
                jdbc.update("INSERT INTO game_hero_jewel(id,role_id,hero_id,template_id,slot) VALUES (?,?,?,?,?)",
                        id(), p.id(), hero, 1001008 + i * 10000, i);
            }
            var before = service.info(p.token());
            assertEquals(24, before.getTeamJewelStars());
            assertEquals(25, before.getNextRequiredJewelStars());
            var request = request(722);
            reject("TIME_TOWER_JEWEL_STAR", () -> service.challenge(p.token(), request));
            assertEquals(before, service.info(p.token()));
            jdbc.update("UPDATE game_hero_jewel SET template_id=1011009 WHERE hero_id=? AND slot=1", hero);
            assertEquals(25, service.info(p.token()).getTeamJewelStars());
            var loss = service.challenge(p.token(), request);
            assertFalse(loss.getWon());
            assertEquals(0, loss.getRewardsCount() + loss.getJumpRewardsCount() + loss.getMark());
            assertEquals("timetower:722", loss.getBattleReport().getScenario());
            assertEquals(2, loss.getState().getRemainingHearts());
            assertEquals(1, service.challenge(p.token(), request(722)).getState().getRemainingHearts());
            var last = service.challenge(p.token(), request(722)).getState();
            assertEquals(0, last.getRemainingHearts());
            assertEquals(721, last.getCurrentLayer());
            assertEquals(before.getMarksList(), last.getMarksList());
            assertEquals(before.getAssetRevision() + 3, last.getAssetRevision());
            assertEquals(55, rank(p).getOwn().getReachedAt());
            assertEquals(321, rank(p).getOwn().getPower());
            reject("TIME_TOWER_HEARTS_EXHAUSTED", () -> service.challenge(p.token(), request(722)));
            assertEquals(loss, service.challenge(p.token(), request));
            clock.setEpochSeconds(seconds("2026-12-29T00:00"));
            assertEquals(3, service.info(p.token()).getRemainingHearts());
            assertEquals(2, service.challenge(p.token(), request(722)).getState().getRemainingHearts());
            jdbc.update("UPDATE game_time_tower_role SET current_layer=1000,max_layer=1000 WHERE role_id=?", p.id());
            assertEquals(0, service.info(p.token()).getNextRequiredJewelStars());
            reject("TIME_TOWER_FINISHED", () -> service.challenge(p.token(), request(1001)));
            System.out.println("[V139] 94/95, 24/25, 722 losses=3, midnight, 1000 cap OK");
        }

        /** 验证全服永久榜、时间优先、同秒高战在前、完全同分由角色号排序。 */
        void leaderboard() {
            var p = player(95);
            var first = roles.create("tt_" + id().substring(0, 13), "local-1").id();
            seed(first, 1000, 1, 100);
            var tied = new ArrayList<String>();
            for (int i = 0; i < 49; i++) {
                String owner = roles.create("tt_" + id().substring(0, 13), "local-1").id();
                seed(owner, 1000, 2, 101);
                tied.add(owner);
            }
            seed(p.id(), 1000, 2, 99);
            var result = rank(p);
            assertEquals(50, result.getEntriesCount());
            assertEquals(51, result.getOwn().getRank());
            assertEquals(p.id(), result.getOwn().getRoleId());
            assertEquals(first, result.getEntries(0).getRoleId());
            assertEquals(tied.stream().sorted().toList(), result.getEntriesList().subList(1, 50).stream()
                    .map(TimeTowerRankEntry::getRoleId).toList());
            System.out.println("[V139] deterministic top 50 + own 51 OK");
        }

        private void seed(String owner, int layer, long at, int score) {
            jdbc.update("""
                    INSERT INTO game_time_tower_role(server_id,role_id,current_layer,max_layer,reached_at,best_power,
                        fail_day,season_week,marks_json) VALUES ('local-1',?,?,?,?,?,?,?,'[2]')
                    """, owner, layer, layer, at, score, LocalDate.parse(WEEK), LocalDate.parse(WEEK));
        }

        private TimeTowerRankState rank(Player p) {
            return service.rank(p.token(), TimeTowerRankRequest.newBuilder().setSeasonWeek(WEEK).build());
        }

        private void level(Player p, int level) {
            jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, p.id());
        }

        /** 并发同单只写一次，跳关奖励真实入包。到展示期及次周、降级之后仍按字节重放。 */
        void jumpAndReplay() throws Exception {
            var p = player(95);
            team(p, true);
            var cmd = request(1);
            long revision = roles.revision(p.id());
            int score = power.readCurrentForRole(p.id());
            var result = race(() -> service.challenge(p.token(), cmd));
            assertTrue(result.getWon(), result.getBattleReport().getOutcome());
            assertTrue(result.getBattleReport().getRounds() <= 3);
            assertTrue(result.getSerializedSize() < GameProtocolCodec.FRAME_LIMIT - 512);
            assertEquals(1, result.getMark());
            assertEquals(6, result.getJumpedToMission());
            assertEquals(5, result.getJumpedCount());
            assertEquals(6, result.getState().getWeekPass());
            assertTrue(result.getState().getMarksList().isEmpty());
            assertEquals(3, result.getState().getRemainingHearts());
            assertEquals(revision + 1, result.getState().getAssetRevision());
            assertEquals(score, rank(p).getOwn().getPower());
            var expected = rules.advance(1, 1, List.of());
            assertEquals(expected.rewards().size(), result.getRewardsCount());
            assertEquals(expected.jumpRewards().size(), result.getJumpRewardsCount());
            for (var reward : expected.totalRewards()) {
                assertEquals(reward.quantity(), jdbc.queryForObject(
                        "SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=?",
                        Long.class, p.id(), reward.itemId()));
            }
            reject("IDEMPOTENCY_CONFLICT", () -> service.challenge(p.token(), cmd.toBuilder().setExpectedMission(7).build()));
            reject("TIME_TOWER_MISSION_CHANGED", () -> service.challenge(p.token(), request(1)));
            var boss = service.challenge(p.token(), request(7));
            assertTrue(boss.getWon());
            assertEquals(0, boss.getMark() + boss.getJumpedCount());
            assertEquals(7, boss.getState().getCurrentLayer());
            clock.setEpochSeconds(seconds("2027-01-03T23:30"));
            assertEquals(3, service.info(p.token()).getStage());
            assertEquals(7, rank(p).getOwn().getCurrentLayer());
            reject("TIME_TOWER_NOT_OPEN", () -> service.challenge(p.token(), request(8)));
            assertEquals(result, service.challenge(p.token(), cmd));
            clock.setEpochSeconds(seconds("2027-01-04T00:00"));
            var next = service.info(p.token());
            assertEquals(7, next.getCurrentLayer());
            assertEquals(7, next.getMaxLayer());
            assertEquals(0, next.getWeekPass());
            assertEquals("2027-01-04", next.getSeasonWeek());
            reject("TIME_TOWER_SEASON_CHANGED", () -> rank(p));
            reject("TIME_TOWER_SEASON_CHANGED", () -> service.challenge(p.token(), request(8)));
            level(p, 94);
            assertArrayEquals(result.toByteArray(), service.challenge(p.token(), cmd).toByteArray());
            assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM game_time_tower_request WHERE role_id=?",
                    Integer.class, p.id()));
            jdbc.update("UPDATE game_time_tower_request SET report_bytes=? WHERE role_id=? AND request_id=?",
                    new byte[]{1}, p.id(), cmd.getRequestId());
            assertThrows(IllegalStateException.class, () -> service.challenge(p.token(), cmd));
            System.out.printf("[V139] jump 1-6 boss 7 + single grant + replay across weeks, %d bytes%n",
                    result.getSerializedSize());
        }

        private String team(Player p, boolean strong) {
            var slots = new ArrayList<Lineup.Slot>();
            int[] positions = {2, 3, 5, 6, 7, 8};
            int[] templates = {10405008, 10505005, 10105010, 10105011, 10305010, 10205011};
            String first = id();
            for (int i = 0; i < (strong ? positions.length : 1); i++) {
                String hero = i == 0 ? first : id();
                jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,?,?,?)",
                        hero, p.id(), templates[i], strong ? 310 : 160, strong ? 12 : 9, strong ? 6 : 4);
                slots.add(new Lineup.Slot(positions[i], hero));
            }
            formations.save(p.token(), new MainFormationCommandService.Save(id(), 0L, 1, slots));
            return first;
        }
    }

    private static TimeTowerSchedule at(String text, TimeTowerRules rules) {
        return TimeTowerSchedule.at(LocalDateTime.parse(text).atZone(TimeTowerSchedule.SHANGHAI), rules);
    }

    private static long seconds(String text) {
        return LocalDateTime.parse(text).atZone(TimeTowerSchedule.SHANGHAI).toEpochSecond();
    }

    private static TimeTowerChallengeRequest request(int mission) {
        return TimeTowerChallengeRequest.newBuilder().setRequestId(id()).setExpectedSeasonWeek(WEEK)
                .setExpectedMission(mission).build();
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private static void reject(String reason, Runnable action) {
        assertEquals(reason, assertThrows(ResponseStatusException.class, action::run).getReason());
    }

    private static <T> T race(Supplier<T> operation) throws Exception {
        var start = new CyclicBarrier(2);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var tasks = IntStream.range(0, 2).mapToObj(i -> executor.submit(() -> {
                start.await(15, TimeUnit.SECONDS);
                return operation.get();
            })).toList();
            var first = tasks.getFirst().get(45, TimeUnit.SECONDS);
            assertEquals(first, tasks.getLast().get(45, TimeUnit.SECONDS));
            return first;
        }
    }
}
