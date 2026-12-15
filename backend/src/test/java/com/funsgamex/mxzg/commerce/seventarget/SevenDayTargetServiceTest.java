/** H2 隔离验证 018 的真实登录、跨日、付款、扣钻、发奖和冻结回执。 */
package com.funsgamex.mxzg.commerce.seventarget;

import static com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetFixture.SERVER;
import static com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetFixture.id;
import static com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetService.Kind.TASK;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.spirit.SpiritInventoryService;
import com.funsgamex.mxzg.spirit.SpiritRules;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:target_v115;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=9000",
        "spring.datasource.username=sa", "spring.datasource.password=",
        "mxzg.server.timezone=Asia/Shanghai", "mxzg.idle-activity-bootstrap.enabled=false"
})
@ActiveProfiles("local")
class SevenDayTargetServiceTest {
    @Autowired private ApplicationContext app;
    private SevenDayTargetFixture f;

    @BeforeEach
    void open() {
        f = new SevenDayTargetFixture(app);
        f.open();
    }

    @AfterEach
    void reset() {
        f.clock.reset();
    }

    @Test
    void eightRoundsUseLocalMidnightAndNoEighthDayOrNinthRound() {
        var zone = ZoneId.of("America/New_York");
        LocalDate first = LocalDate.of(2031, 3, 7);
        long opening = first.atStartOfDay(zone).toEpochSecond();
        for (int round = 1; round <= 8; round++) {
            LocalDate day = first.plusDays((round - 1L) * 21);
            long start = day.atStartOfDay(zone).toEpochSecond();
            long end = day.plusDays(7).atStartOfDay(zone).toEpochSecond();
            var before = SevenDayTargetCalendar.at(opening, start - 1, zone, f.rules);
            assertFalse(before.active());
            assertEquals(start, before.next());
            var active = SevenDayTargetCalendar.at(opening, start, zone, f.rules);
            assertEquals(round, active.round());
            assertEquals(1, active.day());
            assertEquals(end, active.end());
            assertEquals(7, SevenDayTargetCalendar.at(opening, end - 1, zone, f.rules).day());
            var ended = SevenDayTargetCalendar.at(opening, end, zone, f.rules);
            assertFalse(ended.active());
            assertEquals(round == 8 ? 0 : day.plusDays(21).atStartOfDay(zone).toEpochSecond(), ended.next());
        }
        assertFalse(SevenDayTargetCalendar.at(opening, opening + 200 * 86400L, zone, f.rules).active());
        assertFalse(SevenDayTargetCalendar.at(null, opening, zone, f.rules).active());
        assertFalse(SevenDayTargetCalendar.at(-1L, opening, zone, f.rules).active());
        assertFalse(SevenDayTargetCalendar.at(Long.MAX_VALUE, opening, zone, f.rules).active());
    }

    @Test
    void missingOpeningAndRestNeverCreateProgressOrGiveGrace() {
        f.jdbc.update("UPDATE game_server SET opened_at_seconds=NULL WHERE id=?", SERVER);
        String role = f.player(20);
        assertFalse(f.status(role).visible());
        assertTrue(f.status(role).tasks().isEmpty());
        f.open();
        f.day(8);
        var rest = f.status(role);
        assertFalse(rest.active());
        assertEquals(f.start(22), rest.nextStartsAtSeconds());
        reject("INACTIVE", () -> f.task(role, 1, 0, id()));
        assertEquals(0, f.number("SELECT COUNT(*) FROM game_seven_target_round WHERE role_id=?", role));
    }

    @Test
    void lowLevelEarnsEarlyButFutureDayAndWrongServerCannotClaim() {
        String role = f.player(12);
        var state = f.status(role);
        assertTrue(state.active());
        assertFalse(state.visible());
        assertFalse(state.redDot());
        assertEquals(119, state.tasks().size());
        assertEquals(119, state.maxScore());
        assertTrue(state.tasks().stream().filter(t -> t.metric().equals("LOGIN")).allMatch(t -> t.progress() == 1));
        assertEquals(0, state.score());
        reject("LEVEL_REQUIRED", () -> f.task(role, 1, 0, id()));
        assertEquals("ROLE_UNAVAILABLE", error(() -> f.service.status("other", role)));
        f.jdbc.update("UPDATE game_role SET role_level=13 WHERE id=?", role);
        var unlocked = f.status(role);
        assertTrue(unlocked.visible());
        assertTrue(unlocked.tasks().stream().anyMatch(t -> t.metric().equals("ADVENTURE_LEVEL") && t.progress() == 13));
        assertEquals(List.of(true, false, false, false, false, false, false), unlocked.dayRedDots());
        assertEquals("LOCKED", unlocked.tasks().get(17).state());
        reject("DAY_LOCKED", () -> f.task(role, 18, 0, id()));
        f.task(role, 1, 0, id());
        assertTrue(f.status(role).redDot());
        var free = f.task(role, 15, 0, id());
        assertEquals("CLAIMABLE", free.status().tasks().get(16).state());
        assertFalse(free.status().redDot());
        f.day(2);
        assertEquals(3, f.task(role, 18, 0, id()).status().score());
    }

    @Test
    void originalQuoteAndBalanceGuardEveryDebitIncludingZeroPrice() {
        String role = f.player(13);
        reject("NOT_CLAIMABLE", () -> f.task(role, 16, 150, id()));
        reject("PRICE_CHANGED", () -> f.task(role, 1, 1, id()));
        reject("PRICE_CHANGED", () -> f.task(role, 17, 75, id()));
        reject("RULES_CHANGED", () -> f.service.claim(SERVER, role, 1, TASK, 17, 150, "old", id()));
        reject("ROUND_CHANGED", () -> f.task(role, 120, 0, id()));
        assertEquals("INVALID_MESSAGE", error(() -> f.service.claim(SERVER, role, 1, TASK, 120, 0, f.rules.version(), id())));
        f.jdbc.update("UPDATE game_role SET diamonds=149 WHERE id=?", role);
        reject("DIAMONDS_INSUFFICIENT", () -> f.task(role, 17, 150, id()));
        assertEquals(149, f.diamonds(role));
        assertEquals(0, f.status(role).score());
        assertEquals(0, f.number("SELECT COUNT(*) FROM game_seven_target_request WHERE role_id=?", role));
    }

    @Test
    void paidOrderCountsOnceAndDayFiveIssuesOneRealOrangeSpirit() {
        String role = f.player(20);
        var order = f.order(role, 3);
        f.pay(role, order);
        f.pay(role, order);
        assertEquals(3000, f.number("SELECT paid_minor FROM game_seven_target_round WHERE role_id=?", role));
        assertEquals(3000, f.status(role).tasks().get(83).progress());
        reject("DAY_LOCKED", () -> f.task(role, 84, 2500, id()));
        f.day(5);
        long diamonds = f.diamonds(role);
        long revision = f.revision(role);
        var result = f.task(role, 84, 2500, id());
        assertEquals(revision + 1, result.assetRevision());
        assertEquals(diamonds - 2500, f.diamonds(role));
        var spirit = result.actual().spirits().items().getFirst();
        assertEquals(2000004, spirit.itemId());
        app.getBean(SpiritRules.class).validate(new SpiritRules.Generation(
                spirit.itemId(), spirit.abilityId(), spirit.skills()));
        assertEquals(List.of(spirit), result.actual().spirits().items());
        var tx = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
        var stored = tx.execute(status -> app.getBean(SpiritInventoryService.class).current(role));
        assertEquals(result.actual().spirits(), stored);
        assertEquals(1, f.number("SELECT COUNT(*) FROM game_spirit WHERE role_id=? AND instance_id=? AND item_id=2000004",
                role, spirit.instanceId()));
        assertEquals(result, f.task(role, 84, 2500, result.requestId()));
        reject("ALREADY_CLAIMED", () -> f.task(role, 84, 2500, id()));
        assertEquals(1, f.number("SELECT COUNT(*) FROM game_spirit WHERE role_id=?", role));
        assertEquals(revision + 1, f.revision(role));
    }

    @Test
    void finalRoundDaySevenDeliversFiftyPiecesWithoutSpawningHeroes() {
        f.day(154);
        String role = f.player(20);
        f.pay(role, f.order(role, 6));
        long diamonds = f.diamonds(role);
        long heroes = f.number("SELECT COUNT(*) FROM game_hero WHERE role_id=?", role);
        var award = f.task(role, 951, 5000, id());
        assertEquals(20505009, award.actual().items().getFirst().itemId());
        assertEquals(50, f.inventory(role, 20505009));
        assertEquals(heroes, f.number("SELECT COUNT(*) FROM game_hero WHERE role_id=?", role));
        assertEquals(diamonds - 5000, f.diamonds(role));
        f.day(155);
        assertFalse(f.status(role).active());
        assertEquals(0, f.status(role).nextStartsAtSeconds());
        assertEquals(award, f.task(role, 951, 5000, award.requestId()));
        assertEquals(50, f.inventory(role, 20505009));
    }

    @Test
    void pointsAreUniqueAndBoxesCanBeTakenOutOfOrderWithoutHiding() {
        f.day(7);
        String role = f.player(20);
        int first = 1;
        for (int threshold : List.of(20, 50, 70, 100)) {
            f.received(role, first, threshold - 1);
            int box = f.status(role).boxes().stream()
                    .filter(b -> b.requiredScore() == threshold).findFirst().orElseThrow().boxId();
            reject("NOT_CLAIMABLE", () -> f.box(role, box, id()));
            f.received(role, threshold, threshold);
            assertEquals("CLAIMABLE", f.status(role).boxes().get(box - 1).state());
            first = threshold + 1;
        }
        f.received(role, 101, 119);
        assertTrue(f.status(role).redDot());
        assertFalse(f.status(role).dayRedDots().contains(true));
        for (int box : List.of(4, 1, 3, 2)) {
            var claim = f.box(role, box, id());
            assertEquals(119, claim.status().score());
            assertEquals(claim, f.box(role, box, claim.requestId()));
            reject("ALREADY_CLAIMED", () -> f.box(role, box, id()));
        }
        assertTrue(f.status(role).visible());
        assertFalse(f.status(role).redDot());
    }

    @Test
    void requestReplayPrecedesRoundLevelAndChecksDigest() {
        String role = f.player(20);
        var result = f.task(role, 1, 0, id());
        var request = result.requestId();
        long revision = f.revision(role);
        f.day(22);
        f.jdbc.update("UPDATE game_role SET role_level=12 WHERE id=?", role);
        assertEquals(result, f.task(role, 1, 0, request));
        assertEquals("IDEMPOTENCY_CONFLICT", error(() -> f.task(role, 1, 1, request)));
        assertEquals("IDEMPOTENCY_CONFLICT", error(() -> f.task(role, 120, 0, request)));
        assertEquals(1, f.number("SELECT COUNT(*) FROM game_seven_target_round WHERE role_id=?", role));
        var next = f.status(role);
        assertEquals(2, next.roundId());
        assertEquals(0, next.score());
        assertTrue(next.boxes().stream().allMatch(b -> "LOCKED".equals(b.state())));
        f.jdbc.update("UPDATE game_seven_target_request SET receipt_hash=? WHERE role_id=?", "0".repeat(64), role);
        assertThrows(IllegalStateException.class, () -> f.task(role, 1, 0, request));
        assertEquals(revision, f.revision(role));
    }

    @Test
    void rollbackUndoesChargeAwardProgressReceiptAndAssetVersion() {
        String role = f.player(20);
        long diamonds = f.diamonds(role);
        long revision = f.revision(role);
        var state = f.status(role);
        var tx = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
        String request = id();
        tx.executeWithoutResult(status -> {
            assertEquals(1, f.task(role, 17, 150, request).status().score());
            assertEquals(diamonds - 150, f.diamonds(role));
            assertEquals(30, f.inventory(role, 20104005));
            status.setRollbackOnly();
        });
        assertEquals(state, f.status(role));
        assertEquals(diamonds, f.diamonds(role));
        assertEquals(0, f.inventory(role, 20104005));
        assertEquals(revision, f.revision(role));
        assertEquals(0, f.number("SELECT COUNT(*) FROM game_seven_target_request WHERE role_id=?", role));
        assertEquals(1, f.task(role, 17, 150, request).status().score());
    }

    @Test
    void archivedVersionKeepsCountingAndChargingItsOwnPriceUntilNextRound() {
        String role = f.player(20);
        var payloads = app.getBean(com.funsgamex.mxzg.reward.RewardReceiptPayloads.class);
        var plan = f.rules.round(1);
        var tasks = new java.util.ArrayList<>(plan.tasks());
        var t = tasks.get(15);
        tasks.set(15, new SevenDayTargetRules.Task(t.id(), t.day(), t.tab(), t.tabTitleKey(), t.kind(),
                t.metric(), t.condition(), t.target(), t.descKey(), 180, t.rewards(), t.jumpType(), t.jumpArg()));
        var snapshot = payloads.freeze(new SevenDayTargetRules.Round(1, plan.icons(), tasks, plan.boxes()));
        String version = "v115-0000000000000000";
        f.jdbc.update("INSERT INTO game_seven_target_rules VALUES (?,1,?,?)", version, snapshot.json(), snapshot.hash());
        f.jdbc.update("UPDATE game_seven_target_round SET rules_version=? WHERE role_id=?", version, role);
        f.pay(role, f.order(role, 1));
        assertEquals(99, f.status(role).tasks().get(15).progress());
        assertEquals(version, f.status(role).rulesVersion());
        reject("RULES_CHANGED", () -> f.task(role, 16, 150, id()));
        long balance = f.diamonds(role);
        f.service.claim(SERVER, role, 1, TASK, 16, 180, version, id());
        assertEquals(balance - 180, f.diamonds(role));
        f.day(22);
        assertEquals(f.rules.version(), f.status(role).rulesVersion());
    }

    @Test
    void fullRosterRefusesFreeAndPaidCardsWithoutChangingWalletOrScore() {
        f.day(7);
        String role = f.player(20);
        int capacity = app.getBean(com.funsgamex.mxzg.hero.HeroCapacityService.class).current(role).capacity();
        for (int i = 0; i < capacity; i++) {
            f.jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105010,1,5,0)",
                    id(), role);
        }
        var before = f.status(role);
        long balance = f.diamonds(role);
        reject("CAPACITY_FULL", () -> f.task(role, 103, 0, id()));
        reject("CAPACITY_FULL", () -> f.task(role, 119, 2500, id()));
        assertEquals(before, f.status(role));
        assertEquals(balance, f.diamonds(role));
    }

    private static void reject(String code, Executable command) {
        assertEquals("SEVEN_DAY_TARGET_" + code, error(command));
    }

    private static String error(Executable command) {
        return assertThrows(ResponseStatusException.class, command).getReason();
    }
}
