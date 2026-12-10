/** 隔离 H2 覆盖 029 的真实支付入口、任务批次、到账资产及到期补信。 */
package com.funsgamex.mxzg.commerce.adventurediary;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.CommerceOrders;
import com.funsgamex.mxzg.commerce.PaymentVerifier;
import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryService.Kind;
import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:diary_v108;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=9000",
        "spring.datasource.username=sa", "spring.datasource.password=",
        "mxzg.idle-activity-bootstrap.enabled=false"
})
@ActiveProfiles("local")
class AdventureDiaryTest {
    private static final String SERVER = "local-1";
    private static final LocalDate FIRST = LocalDate.of(2033, 4, 1);

    @Autowired private AdventureDiaryService diary;
    @Autowired private AdventureDiaryRules rules;
    @Autowired private CommerceOrders orders;
    @Autowired private DevelopmentLoginService login;
    @Autowired private ApplicationEventPublisher events;
    @Autowired private PlatformTransactionManager manager;
    @Autowired private GameClock clock;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;

    private record Proof() implements PaymentVerifier.PaymentProof {}

    @BeforeEach
    void openServer() {
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", ms(FIRST.minusDays(7)) / 1_000, SERVER);
        at(FIRST);
    }

    @AfterEach
    void reset() { clock.reset(); }

    @Test
    void validatesAllTasksAndRewardsAcrossEightNaturalDayRounds() {
        String role = player(13);
        at(FIRST.minusDays(1));
        var waiting = diary.status(SERVER, role);
        assertFalse(waiting.active());
        assertEquals(ms(FIRST), waiting.nextStartsAtMs());
        int taskCount = 0;
        for (int round = 1; round <= 8; round++) {
            var first = FIRST.plusDays((round - 1) * 21L);
            int xp = 0;
            for (int day = 1; day <= 7; day++) {
                at(first.plusDays(day - 1L));
                var status = diary.status(SERVER, role);
                assertTrue(status.active());
                assertEquals(13, status.unlockLevel());
                assertEquals(round, status.roundId());
                assertEquals(day, status.dayIndex());
                assertEquals(7, status.tasks().size());
                assertEquals(7, status.tasks().stream().map(AdventureDiaryService.Task::taskId).distinct().count());
                assertEquals(List.of(30, 80, 140, 205, 275, 350, 430, 515),
                        status.levelTiers().stream().map(AdventureDiaryService.LevelTier::requiredXp).toList());
                assertEquals(List.of(1500L, 3000L, 7800L, 15000L, 30000L, 45000L, 100000L),
                        status.rechargeTiers().stream().map(AdventureDiaryService.RechargeTier::requiredMinor).toList());
                new TransactionTemplate(manager).executeWithoutResult(tx -> completeFacts(role, status.tasks()));
                assertTrue(diary.status(SERVER, role).tasks().stream().allMatch(AdventureDiaryService.Task::claimable),
                        "缺少任务来源：第 " + round + " 轮第 " + day + " 日");
                taskCount += status.tasks().size();
                xp += status.tasks().stream().mapToInt(AdventureDiaryService.Task::xp).sum();
            }
            assertTrue(xp >= 515);
            at(first.plusDays(7));
            var rest = diary.status(SERVER, role);
            assertFalse(rest.active());
            if (round < 8) {
                assertEquals(ms(first.plusDays(21)), rest.nextStartsAtMs());
            }
        }
        assertEquals(392, taskCount);
        at(FIRST.plusDays(365));
        assertFalse(diary.status(SERVER, role).active());
        jdbc.update("UPDATE game_server SET opened_at_seconds=NULL WHERE id=?", SERVER);
        assertFalse(diary.status(SERVER, role).active());
        reject("ROLE_UNAVAILABLE", () -> diary.status("local-2", role));
    }

    @Test
    void recordsOnlyTrustedCurrentTasksAndReplaysWithoutLateXp() {
        String role = player(13);
        var day = diary.status(SERVER, role);
        var all = new TransactionTemplate(manager);
        all.executeWithoutResult(tx -> {
            completeFacts(role, day.tasks());
            tx.setRollbackOnly();
        });
        assertEquals(0, diary.status(SERVER, role).tasks().stream().mapToLong(AdventureDiaryService.Task::progress).sum());
        all.executeWithoutResult(tx -> completeFacts(role, day.tasks()));
        assertTrue(diary.status(SERVER, role).hasClaimableTask());
        assertTrue(diary.status(SERVER, role).tasks().stream().allMatch(AdventureDiaryService.Task::claimable));
        var first = day.tasks().getFirst();
        String request = id();
        var receipt = diary.claim(SERVER, role, 1, Kind.TASK, first.taskId(), first.periodKey(), request);
        assertEquals(first.xp(), receipt.grantedXp());
        var other = day.tasks().getLast();
        reject("ADVENTURE_DIARY_REQUEST_CONFLICT",
                () -> diary.claim(SERVER, role, 1, Kind.TASK, other.taskId(), other.periodKey(), request));
        at(FIRST.plusDays(1));
        assertEquals(receipt, diary.claim(SERVER, role, 1, Kind.TASK, first.taskId(), first.periodKey(), request));
        reject("ADVENTURE_DIARY_TASK_UNAVAILABLE",
                () -> diary.claim(SERVER, role, 1, Kind.TASK, other.taskId(), other.periodKey(), id()));
        assertEquals(first.xp(), diary.status(SERVER, role).xp());
    }

    @Test
    void creditsLowLevelAcrossVerifiedPaymentsAndMailsOnlyUnclaimedRemainder() {
        String role = player(12);
        var current = create(role, "recharge_gem_2");
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, pay(role, current, current.createdAt()).status());
        assertFalse(diary.status(SERVER, role).unlocked());
        assertEquals(1800, diary.status(SERVER, role).accruedMinor());
        reject("ADVENTURE_DIARY_UNAVAILABLE", () -> diary.claim(SERVER, role, 1, Kind.RECHARGE, 1, null, id()));
        jdbc.update("UPDATE game_role SET role_level=13 WHERE id=?", role);
        var day = diary.status(SERVER, role);
        assertTrue(day.hasClaimableRecharge());
        String rechargeRequest = id();
        var cashReceipt = diary.claim(SERVER, role, 1, Kind.RECHARGE, 1, null, rechargeRequest);
        assertFalse(cashReceipt.notice().items().isEmpty());
        reject("ADVENTURE_DIARY_REWARD_UNAVAILABLE", () -> diary.claim(SERVER, role, 1, Kind.RECHARGE, 1, null, id()));
        for (int d = 0; d < 2; d++) {
            at(FIRST.plusDays(d));
            var tasks = diary.status(SERVER, role).tasks();
            new TransactionTemplate(manager).executeWithoutResult(tx -> completeFacts(role, tasks));
            tasks.forEach(task -> diary.claim(SERVER, role, 1, Kind.TASK, task.taskId(), task.periodKey(), id()));
        }
        assertTrue(diary.status(SERVER, role).xp() >= 140);
        var levelReceipt = diary.claim(SERVER, role, 1, Kind.LEVEL, 1, null, id());
        assertFalse(levelReceipt.notice().items().isEmpty());
        var late = create(role, "recharge_gem_3");
        at(FIRST.plusDays(7));
        assertFalse(diary.status(SERVER, role).active());
        assertEquals(1, mails(role, 990000161));
        assertEquals(0, mails(role, 990000171));
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, pay(role, late, late.createdAt()).status());
        assertEquals(1, mails(role, 990000171));
        assertEquals(expected(rules.rechargeTiers(1), 1, 4800), attachments(role, 990000171));
        assertEquals(expected(rules.levelTiers(1), 1, number(
                "SELECT xp FROM game_commerce_diary_round WHERE role_id=? AND round_id=1", role)),
                attachments(role, 990000161));
        assertEquals(cashReceipt, diary.claim(SERVER, role, 1, Kind.RECHARGE, 1, null, rechargeRequest));
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, pay(role, late, late.createdAt()).status());
        var rest = create(role, "recharge_gem_5");
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, pay(role, rest, rest.createdAt()).status());
        assertEquals(4800, number("SELECT accrued_minor FROM game_commerce_diary_round WHERE role_id=? AND round_id=1", role));
        assertEquals(2, number("SELECT COUNT(*) FROM game_mail WHERE role_id=? AND title_lang_id IN (990000161,990000171)", role));
        at(FIRST.plusDays(21));
        assertEquals(0, diary.status(SERVER, role).accruedMinor());
    }

    @Test
    void fullMailboxKeepsPaidOrderAndRetriesEachRailInItsOwnTransaction() {
        String role = player(13);
        jdbc.update("""
                INSERT INTO game_commerce_diary_round(server_id,role_id,round_id,xp,accrued_minor,pending_settlement)
                VALUES (?,?,1,30,0,FALSE)
                """, SERVER, role);
        var paid = create(role, "recharge_gem_2");
        var placeholders = new ArrayList<Object[]>();
        for (int i = 0; i < 256; i++) {
            placeholders.add(new Object[] {id(), role, clock.epochSeconds()});
        }
        jdbc.batchUpdate("""
                INSERT INTO game_mail(id,role_id,title,content,created_at_seconds,is_read,is_claimed,attachment_count,
                attachments_json) VALUES (?,?,'满箱夹具','',?,TRUE,TRUE,0,'[]')
                """, placeholders);
        at(FIRST.plusDays(7));
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, pay(role, paid, paid.createdAt()).status());
        assertEquals(0, number("SELECT COUNT(*) FROM game_commerce_diary_claim WHERE role_id=?", role));
        assertEquals(1, number("SELECT COUNT(*) FROM game_commerce_diary_round WHERE role_id=? AND pending_settlement", role));
        for (int i = 0; i < 2; i++) {
            jdbc.update("DELETE FROM game_mail WHERE id=?", placeholders.get(i)[0]);
            diary.status(SERVER, role);
            assertEquals(1, mails(role, 990000161));
            assertEquals(i, mails(role, 990000171));
        }
        diary.retrySettlement(SERVER, role);
        assertEquals(2, number("SELECT COUNT(*) FROM game_commerce_diary_claim WHERE role_id=? AND mail_id IS NOT NULL", role));
        assertEquals(1, number("SELECT COUNT(*) FROM game_commerce_diary_round WHERE role_id=? AND NOT pending_settlement AND settled_at_ms IS NOT NULL", role));
    }

    private void completeFacts(String role, List<AdventureDiaryService.Task> tasks) {
        long now = clock.epochSeconds();
        for (var task : tasks) {
            switch (task.kind()) {
                case "PASS_ADVEN" -> events.publishEvent(new QuestProgressEvent(role, QuestMetric.PASS_ADVEN, 0, task.goal(), now));
                case "ARENA_CHALLENGE" -> {
                    for (int i = 0; i < task.goal(); i++) {
                        events.publishEvent(new QuestProgressEvent(role, QuestMetric.ARENA_CHALLENGE, 0, 0, now));
                    }
                }
                case "ACCEPT_TAVERN_TASK_STAR_HIGH" -> events.publishEvent(
                        new HeroPassFact(role, HeroPassRules.Kind.ACCEPT_TAVERN_TASK, task.target(), task.goal(), now));
                default -> events.publishEvent(
                        new HeroPassFact(role, HeroPassRules.Kind.valueOf(task.kind()), task.target(), task.goal(), now));
            }
        }
    }

    private static Map<Integer, Long> expected(List<AdventureDiaryRules.Tier> tiers, int claimed, long accrued) {
        var sum = new HashMap<Integer, Long>();
        tiers.stream().filter(tier -> tier.id() != claimed && tier.threshold() <= accrued)
                .forEach(tier -> tier.rewards().forEach(item -> sum.merge(item.itemId(), item.quantity(), Long::sum)));
        return sum;
    }

    private Map<Integer, Long> attachments(String role, int title) {
        String data = jdbc.queryForObject("SELECT attachments_json FROM game_mail WHERE role_id=? AND title_lang_id=?",
                String.class, role, title);
        var items = new HashMap<Integer, Long>();
        mapper.readTree(data).forEach(item -> items.put(item.path("itemId").asInt(), item.path("quantity").asLong()));
        return items;
    }

    private long mails(String role, int title) {
        return number("SELECT COUNT(*) FROM game_mail WHERE role_id=? AND title_lang_id=?", role, title);
    }

    private long number(String sql, Object... parameters) { return jdbc.queryForObject(sql, Long.class, parameters); }

    private String player(int level) {
        String role = login.login("diary_" + id().substring(0, 12), SERVER).role().id();
        jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, role);
        return role;
    }

    private CommerceOrders.OrderData create(String role, String product) {
        return orders.createOrder(SERVER, role, product, orders.catalog(SERVER, role, true).catalogVersion(), id(), true);
    }

    private CommerceOrders.OrderData pay(String role, CommerceOrders.OrderData order, long paidAt) {
        return orders.applyVerifiedPayment(SERVER, role, order.orderId(), (quote, proof) ->
                new PaymentVerifier.VerifiedPayment(quote.orderId(), quote.channelScope(), quote.channelSku(),
                        quote.currency(), quote.priceMinor(), PaymentVerifier.PaymentOutcome.PAID,
                        "diary-test:" + order.orderId(), paidAt), new Proof());
    }

    private static String id() { return UUID.randomUUID().toString(); }

    private void at(LocalDate day) { clock.setEpochSeconds(ms(day) / 1_000); }

    private long ms(LocalDate day) { return day.atStartOfDay(clock.zone()).toInstant().toEpochMilli(); }

    private static void reject(String code, Executable action) {
        assertEquals(code, assertThrows(ResponseStatusException.class, action).getReason());
    }
}
