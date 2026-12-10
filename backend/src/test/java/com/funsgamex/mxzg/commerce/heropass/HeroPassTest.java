/** V107 权威赛季、同事务事实、幂等和资产变动的隔离 H2 回归。 */
package com.funsgamex.mxzg.commerce.heropass;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules.Kind;
import com.funsgamex.mxzg.commerce.heropass.HeroPassService.Track;
import com.funsgamex.mxzg.dungeon.DailyDungeonType;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:hero_pass_v107;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=9000",
        "spring.datasource.username=sa", "spring.datasource.password=",
        "mxzg.idle-activity-bootstrap.enabled=false"
})
@ActiveProfiles("local")
class HeroPassTest {
    private static final String SERVER = "local-1";
    private static final LocalDate FIRST = LocalDate.of(2032, 2, 1);

    @Autowired private HeroPassService pass;
    @Autowired private HeroPassRules rules;
    @Autowired private GameClock clock;
    @Autowired private RoleRepository roles;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private DevelopmentLoginService auth;
    @Autowired private ApplicationEventPublisher events;
    @Autowired private PlatformTransactionManager manager;

    @BeforeEach
    void opening() {
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", start(FIRST.minusDays(7)) / 1000, SERVER);
        at(FIRST);
    }

    @AfterEach
    void reset() { clock.reset(); }

    @Test
    void openingWindowLevelAndThirdSeasonUseOnlySecondTurnRules() {
        String role = player(9, 1_000);
        at(FIRST.minusDays(1));
        var waiting = pass.status(SERVER, role);
        assertFalse(waiting.active());
        assertFalse(waiting.unlocked());
        assertEquals(10, waiting.unlockLevel());
        assertEquals(start(FIRST), waiting.startsAtMs());
        assertEquals(0, waiting.seasonId());
        at(FIRST);
        assertTrue(pass.status(SERVER, role).active());
        reject("HERO_PASS_UNAVAILABLE", () -> pass.buyLevels(SERVER, role, 1, 1, id()));
        jdbc.update("UPDATE game_role SET role_level=10 WHERE id=?", role);
        assertEquals(1, pass.status(SERVER, role).turnIndex());
        assertEquals(40, pass.status(SERVER, role).tiers().size());
        var bought = pass.buyLevels(SERVER, role, 1, 1, id());
        assertEquals(1, bought.newLevel());
        at(FIRST.plusDays(30));
        var next = pass.status(SERVER, role);
        assertEquals(2, next.seasonId());
        assertEquals(2, next.turnIndex());
        assertEquals(0, next.xp());
        at(FIRST.plusDays(60));
        var third = pass.status(SERVER, role);
        assertEquals(3, third.seasonId());
        assertEquals(2, third.turnIndex());
        assertEquals(next.tiers(), third.tiers());
        assertFalse(third.premiumUnlocked());
        reject("ROLE_UNAVAILABLE", () -> pass.status("local-2", role));
        jdbc.update("UPDATE game_server SET opened_at_seconds=NULL WHERE id=?", SERVER);
        assertFalse(pass.status(SERVER, role).active());
    }

    @Test
    void handClaimIgnoresRollbackAndExpiresOldDayAndWeekButReplaysOriginalReceipt() {
        String role = player(10, 1_000);
        var start = pass.status(SERVER, role);
        var daily = start.dailyTasks().getFirst();
        var weekly = start.weeklyTasks().getFirst();
        fact(role, daily, true);
        assertEquals(0, task(role, daily.taskId()).progress());
        fact(role, daily, false);
        assertTrue(task(role, daily.taskId()).claimable());
        String request = id();
        var receipt = pass.claimTask(SERVER, role, 1, daily.taskId(), daily.periodKey(), request);
        assertEquals(daily.xp(), receipt.grantedXp());
        assertEquals(receipt, pass.claimTask(SERVER, role, 1, daily.taskId(), daily.periodKey(), request));
        reject("HERO_PASS_REQUEST_CONFLICT", () -> pass.buyLevels(SERVER, role, 1, 1, request));
        at(FIRST.plusDays(1));
        reject("HERO_PASS_TASK_UNAVAILABLE", () -> pass.claimTask(
                SERVER, role, 1, daily.taskId(), daily.periodKey(), id()));
        assertEquals(weekly.periodKey(), pass.status(SERVER, role).weeklyTasks().getFirst().periodKey());
        at(FIRST.plusDays(7));
        assertNotEquals(weekly.periodKey(), pass.status(SERVER, role).weeklyTasks().getFirst().periodKey());
        at(FIRST.plusDays(28));
        var shortWeek = pass.status(SERVER, role);
        assertEquals(start(FIRST.plusDays(30)), shortWeek.weeklyEndsAtMs());
        assertEquals(weekly.taskId(), shortWeek.weeklyTasks().getFirst().taskId());
        at(FIRST.plusDays(30));
        assertEquals(receipt, pass.claimTask(SERVER, role, 1, daily.taskId(), daily.periodKey(), request));
        assertEquals(0, pass.status(SERVER, role).xp());
    }

    @Test
    void buyUsesExactLegacyThresholdAndBulkClaimReplaysUnderConcurrency() throws Exception {
        String role = player(10, 2_400);
        var daily = pass.status(SERVER, role).dailyTasks().getFirst();
        fact(role, daily, false);
        pass.claimTask(SERVER, role, 1, daily.taskId(), daily.periodKey(), id());
        assertTrue(pass.status(SERVER, role).xp() % rules.xpPerLevel() > 0);
        long version = roles.revision(role);
        var buy = pass.buyLevels(SERVER, role, 1, 2, id());
        assertEquals(2_000, buy.status().xp());
        assertEquals(1_200, buy.diamondsSpent());
        assertEquals(1_200, roles.findById(role).orElseThrow().diamonds());
        assertEquals(version + 1, roles.revision(role));
        reject("HERO_PASS_DIAMONDS_INSUFFICIENT", () -> pass.buyLevels(SERVER, role, 1, 3, id()));
        reject("HERO_PASS_LEVEL_LIMIT", () -> pass.buyLevels(SERVER, role, 1, 39, id()));
        reject("HERO_PASS_REWARD_UNAVAILABLE", () -> pass.claimReward(SERVER, role, 1, false, 1, Track.PREMIUM, id()));
        var single = pass.claimReward(SERVER, role, 1, false, 1, Track.FREE, id());
        assertTrue(single.status().tiers().getFirst().freeClaimed());
        String request = id();
        var gate = new CyclicBarrier(2);
        long before = roles.revision(role);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> {
                gate.await(3, TimeUnit.SECONDS);
                return pass.claimReward(SERVER, role, 1, true, 0, null, request);
            });
            var second = executor.submit(() -> {
                gate.await(3, TimeUnit.SECONDS);
                return pass.claimReward(SERVER, role, 1, true, 0, null, request);
            });
            assertEquals(first.get(8, TimeUnit.SECONDS), second.get(8, TimeUnit.SECONDS));
        }
        assertEquals(before + 1, roles.revision(role));
        assertFalse(pass.status(SERVER, role).hasClaimableReward());
        reject("HERO_PASS_REWARD_UNAVAILABLE", () -> pass.claimReward(SERVER, role, 1, true, 0, null, id()));
    }

    @Test
    void delayedFactUsesItsOriginalDayInsteadOfTheDayItCommits() {
        String role = player(10, 0);
        var original = pass.status(SERVER, role).dailyTasks().stream().filter(task -> task.kind().equals("LOGIN"))
                .findFirst().orElseThrow();
        long sampledBeforeMidnight = start(FIRST.plusDays(1)) / 1000 - 1;
        at(FIRST.plusDays(1));
        new TransactionTemplate(manager).executeWithoutResult(tx ->
                events.publishEvent(new HeroPassFact(role, Kind.LOGIN, 0, 1, sampledBeforeMidnight)));
        var today = pass.status(SERVER, role).dailyTasks().stream().filter(task -> task.kind().equals("LOGIN"))
                .findFirst().orElseThrow();
        assertNotEquals(original.periodKey(), today.periodKey());
        assertEquals(0, today.progress());
        assertEquals(1L, jdbc.queryForObject("""
                SELECT progress FROM game_commerce_hero_pass_task WHERE role_id=? AND period_key=? AND task_id=?
                """, Long.class, role, original.periodKey(), original.taskId()));
        reject("HERO_PASS_TASK_UNAVAILABLE", () -> pass.claimTask(
                SERVER, role, 1, original.taskId(), original.periodKey(), id()));
    }

    @Test
    void historicalPaymentGrantsFrozenGoodsWithoutAdvancingNewSeasonDiamondTasks() {
        String role = player(10, 0);
        var transactions = new TransactionTemplate(manager);
        var quote = transactions.execute(tx -> pass.quoteCash(SERVER, role, 10, clock.millis()));
        var second = FIRST.plusDays(30);
        HeroPassService.Task diamondTask = null;
        for (int offset = 0; offset < 28 && diamondTask == null; offset += 7) {
            at(second.plusDays(offset));
            diamondTask = pass.status(SERVER, role).weeklyTasks().stream()
                    .filter(task -> task.kind().equals(Kind.GEM_GAIN.name())).findFirst().orElse(null);
        }
        assertTrue(diamondTask != null, "fixture must have a current diamond gain task");
        int taskId = diamondTask.taskId();
        long before = diamondTask.progress();
        long paid = quote.startsAtMs() + 1_000;
        var notice = transactions.execute(tx -> pass.fulfillCash(SERVER, role, id(), quote, paid, clock.millis()));
        assertTrue(notice.items().stream().anyMatch(item -> item.itemId() == 900002 && item.credited() == 3_960));
        assertEquals(3_960, roles.findById(role).orElseThrow().diamonds());
        var status = pass.status(SERVER, role);
        assertFalse(status.premiumUnlocked());
        assertEquals(0, status.xp());
        assertEquals(before, status.weeklyTasks().stream().filter(task -> task.taskId() == taskId)
                .findFirst().orElseThrow().progress());
    }

    @Test
    void shelterReplacementsKeepTaskIdsSlotsAndXpInBothTurns() {
        for (int turn = 1; turn <= 2; turn++) {
            int offset = (turn - 1) * 84;
            assertEquals(List.of(
                    new HeroPassRules.Task(55 + offset, Kind.TOWER_CHALLENGE, 0, 15, 700),
                    new HeroPassRules.Task(59 + offset, Kind.DUNGEON_CHALLENGE, DailyDungeonType.EXPERIENCE.legacyId(), 10, 350),
                    new HeroPassRules.Task(61 + offset, Kind.TOWER_CHALLENGE, 0, 15, 700),
                    new HeroPassRules.Task(63 + offset, Kind.DUNGEON_CHALLENGE, DailyDungeonType.GOLD.legacyId(), 10, 350),
                    new HeroPassRules.Task(67 + offset, Kind.ADVEN_LEVEL, 0, 10, 700),
                    new HeroPassRules.Task(73 + offset, Kind.TOWER_CHALLENGE, 0, 15, 700),
                    new HeroPassRules.Task(78 + offset, Kind.TOWER_CHALLENGE, 0, 200, 2_000)),
                    List.of(rules.weeklyTasks(turn, 1).get(4),
                            rules.weeklyTasks(turn, 2).get(2),
                            rules.weeklyTasks(turn, 2).get(4),
                            rules.weeklyTasks(turn, 3).get(0),
                            rules.weeklyTasks(turn, 3).get(4),
                            rules.weeklyTasks(turn, 4).get(4),
                            rules.seasonTasks(turn).get(3)));
        }
    }

    @Test
    void replacementTasksCountTowerAttemptsMatchingDungeonAndMaxTrialStage() {
        String role = player(30, 0);
        var transactions = new TransactionTemplate(manager);
        for (int attempt = 0; attempt < 15; attempt++) {
            transactions.executeWithoutResult(tx -> events.publishEvent(new HeroPassFact(role, Kind.TOWER_CHALLENGE, 1)));
        }
        var tower = pass.status(SERVER, role);
        var weeklyTower = tower.weeklyTasks().get(4);
        assertTrue(weeklyTower.claimable());
        assertEquals(15, tower.seasonTasks().get(3).progress());
        assertEquals(700, pass.claimTask(SERVER, role, 1, weeklyTower.taskId(), weeklyTower.periodKey(), id()).grantedXp());

        at(FIRST.plusDays(7));
        transactions.executeWithoutResult(tx -> {
            events.publishEvent(new HeroPassFact(role, Kind.DUNGEON_CHALLENGE, DailyDungeonType.GOLD.legacyId(), 10));
            events.publishEvent(new HeroPassFact(role, Kind.DUNGEON_CHALLENGE, DailyDungeonType.EXPERIENCE.legacyId(), 9));
        });
        var experience = pass.status(SERVER, role).weeklyTasks().get(2);
        assertEquals(9, experience.progress());
        assertFalse(experience.claimable());
        transactions.executeWithoutResult(tx ->
                events.publishEvent(new HeroPassFact(role, Kind.DUNGEON_CHALLENGE, DailyDungeonType.EXPERIENCE.legacyId(), 1)));
        assertEquals(350, pass.claimTask(SERVER, role, 1, experience.taskId(), experience.periodKey(), id()).grantedXp());

        at(FIRST.plusDays(14));
        transactions.executeWithoutResult(tx -> {
            events.publishEvent(new HeroPassFact(role, Kind.ADVEN_LEVEL, 7));
            events.publishEvent(new HeroPassFact(role, Kind.ADVEN_LEVEL, 4));
        });
        var weekly = pass.status(SERVER, role).weeklyTasks();
        assertEquals(0, weekly.getFirst().progress());
        var trial = weekly.get(4);
        assertEquals(7, trial.progress());
        assertFalse(trial.claimable());
        transactions.executeWithoutResult(tx -> events.publishEvent(new HeroPassFact(role, Kind.ADVEN_LEVEL, 10)));
        assertEquals(700, pass.claimTask(SERVER, role, 1, trial.taskId(), trial.periodKey(), id()).grantedXp());
    }

    private HeroPassService.Task task(String role, int id) {
        return pass.status(SERVER, role).dailyTasks().stream().filter(task -> task.taskId() == id)
                .findFirst().orElseThrow();
    }

    private void fact(String role, HeroPassService.Task task, boolean rollback) {
        new TransactionTemplate(manager).executeWithoutResult(transaction -> {
            events.publishEvent(new HeroPassFact(role, Kind.valueOf(task.kind()), task.target(), task.goal()));
            if (rollback) {
                transaction.setRollbackOnly();
            }
        });
    }

    private String player(int level, long diamonds) {
        String role = auth.login("hp_" + id().substring(0, 16), SERVER).role().id();
        jdbc.update("UPDATE game_role SET role_level=?, diamonds=? WHERE id=?", level, diamonds, role);
        return role;
    }

    private long start(LocalDate day) { return day.atStartOfDay(clock.zone()).toInstant().toEpochMilli(); }
    private void at(LocalDate day) { clock.setEpochSeconds(start(day) / 1000); }

    private static void reject(String code, Executable call) {
        assertEquals(code, assertThrows(ResponseStatusException.class, call).getReason());
    }

    private static String id() { return UUID.randomUUID().toString(); }
}
