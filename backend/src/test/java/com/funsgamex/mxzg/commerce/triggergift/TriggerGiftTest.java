/** 通过实际角色、订单与资产事务验证限时礼包和发奖回执，测试库与本机开发服隔离。 */
package com.funsgamex.mxzg.commerce.triggergift;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.CommerceOrders;
import com.funsgamex.mxzg.commerce.CommerceOrders.OrderData;
import com.funsgamex.mxzg.commerce.CommerceOrders.OrderStatus;
import com.funsgamex.mxzg.commerce.PaymentVerifier.PaymentOutcome;
import com.funsgamex.mxzg.commerce.PaymentVerifier.PaymentProof;
import com.funsgamex.mxzg.commerce.PaymentVerifier.VerifiedPayment;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardService;
import com.funsgamex.mxzg.commerce.packs.CommercePacksService;
import com.funsgamex.mxzg.hero.HeroGrantService;
import com.funsgamex.mxzg.role.GameplayTriggerFact;
import com.funsgamex.mxzg.role.GameplayTriggerFact.Source;
import com.funsgamex.mxzg.role.RoleExperienceService;
import com.funsgamex.mxzg.role.RoleRules;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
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

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:trigger_gift_v106;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=9000",
    "spring.datasource.username=sa", "spring.datasource.password=",
    "mxzg.commerce.sandbox.enabled=true", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class TriggerGiftTest {
    private static final String SERVER = "local-1";
    private static final LocalDate OPENED = LocalDate.of(2030, 6, 11);

    @Autowired private DevelopmentLoginService login;
    @Autowired private GameClock clock;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private CommerceOrders orders;
    @Autowired private TriggerGiftService gifts;
    @Autowired private TriggerGiftRules rules;
    @Autowired private CommercePacksService packs;
    @Autowired private MonthCardService monthCards;
    @Autowired private HeroGrantService heroGrant;
    @Autowired private RoleExperienceService experience;
    @Autowired private RoleRules experienceRules;
    @Autowired private ApplicationEventPublisher events;
    @Autowired private PlatformTransactionManager manager;

    private record Proof() implements PaymentProof {}

    @BeforeEach
    void setOpening() {
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?",
                OPENED.atStartOfDay(clock.zone()).toEpochSecond(), SERVER);
        clock.setEpochSeconds(OPENED.atTime(10, 0).atZone(clock.zone()).toEpochSecond());
    }

    @AfterEach
    void resetClock() {
        clock.reset();
    }

    /** 权威 5 星获得按实际实例逐个入帐；未解锁、重复事实及事务回滚都不建货架。 */
    @Test
    void heroAcquisitionGateQuantityAndRollback() {
        String role = player(4);
        new TransactionTemplate(manager).executeWithoutResult(tx -> heroGrant.grant(role, 10205020, 1));
        assertFalse(gifts.status(SERVER, role).unlocked());
        assertEquals(5, gifts.status(SERVER, role).unlockLevel());
        assertTrue(gifts.status(SERVER, role).offers().isEmpty());
        level(role, 5);
        var ids = new TransactionTemplate(manager).execute(tx -> heroGrant.grant(role, 10205020, 2));
        assertNotNull(ids);
        assertEquals(Set.of(101, 102, 103), skus(role));
        assertTrue(gifts.status(SERVER, role).offers().stream().allMatch(offer -> offer.remaining() == 2));
        assertEquals(6L, number("SELECT COUNT(*) FROM game_commerce_trigger_fact WHERE role_id=?", role));

        var replay = new GameplayTriggerFact(role, Source.HERO_ACQUIRED, ids.getFirst().instanceId(), 0, 5);
        fact(replay);
        assertEquals(2, offer(role, 101).remaining());
        new TransactionTemplate(manager).executeWithoutResult(tx -> {
            events.publishEvent(new GameplayTriggerFact(role, Source.HERO_ACQUIRED, "rollback", 0, 5));
            tx.setRollbackOnly();
        });
        assertEquals(2, offer(role, 101).remaining());
        assertEquals(6L, number("SELECT COUNT(*) FROM game_commerce_trigger_fact WHERE role_id=?", role));
    }

    /** 连升、升星和主线命中不互相借用计数；历史等级和重复关卡不能补触发。 */
    @Test
    void realMultiLevelProgressAndExactStarChapterThresholds() {
        String role = player(17);
        assertTrue(gifts.status(SERVER, role).offers().isEmpty());
        long amount = IntStream.range(17, 139).mapToLong(experienceRules::threshold).sum();
        var gain = new TransactionTemplate(manager).execute(tx -> experience.credit(role, amount));
        assertNotNull(gain);
        assertTrue(gain.level() >= 138);
        assertEquals(Set.of(701, 702, 703, 704, 705, 706, 707, 708, 709, 711), skus(role));
        assertEquals(19800, offer(role, 711).priceMinor());
        var first = offer(role, 711);
        fact(new GameplayTriggerFact(role, Source.ROLE_LEVEL_UP, "different-level-ledger", 64, 65));
        assertEquals(first, offer(role, 711));

        for (int star = 6; star <= 13; star++) {
            fact(new GameplayTriggerFact(role, Source.HERO_STAR_UP, "hero:" + star, star - 1, star));
        }
        fact(new GameplayTriggerFact(role, Source.HERO_STAR_UP, "hero:14", 13, 14));
        fact(new GameplayTriggerFact(role, Source.MAIN_FIRST_WIN, "74", 0, 74));
        for (int mission = 75; mission <= 525; mission += 50) {
            fact(new GameplayTriggerFact(role, Source.MAIN_FIRST_WIN, String.valueOf(mission), 0, mission));
        }
        var chapter = offer(role, 801);
        fact(new GameplayTriggerFact(role, Source.MAIN_FIRST_WIN, "other-battle-75", 0, 75));
        assertEquals(chapter, offer(role, 801));
        assertEquals(28, skus(role).size());
        assertEquals(31, rules.rules().size());
        assertEquals(3_600_000L * 4, offer(role, 111).expiresAtMs() - offer(role, 111).triggeredAtMs());
        assertTrue(IntStream.rangeClosed(901, 918).allMatch(sku -> rules.find(sku) == null));
        for (int sku = 901; sku <= 918; sku++) {
            String product = "trigger_gift_" + sku;
            rejected("COMMERCE_PRODUCT_UNAVAILABLE", () -> orders.createOrder(
                    SERVER, role, product, version(role), id(), true, id()));
        }
    }

    /** 当日严格额度与展示上限分别约束库存，封顶后的活动窗口仍按确认规则续期。 */
    @Test
    void cappedShelfRefreshAndDailyReservations() {
        String role = player(10);
        for (int n = 0; n < 10; n++) {
            heroFact(role, "initial:" + n);
        }
        assertEquals(5, offer(role, 101).remaining());
        assertEquals(3, offer(role, 102).remaining());
        assertEquals(3, offer(role, 103).remaining());
        var original = offer(role, 101);
        clock.setEpochSeconds(original.triggeredAtMs() / 1000 + 120);
        heroFact(role, "refresh");
        assertEquals(original.offerId(), offer(role, 101).offerId());
        assertTrue(offer(role, 101).expiresAtMs() > original.expiresAtMs());

        for (int n = 0; n < 3; n++) {
            var offer = offer(role, 102);
            pay(role, create(role, offer, id()), clock.millis(), PaymentOutcome.PAID);
            heroFact(role, "after:" + n);
        }
        assertFalse(skus(role).contains(102));
        rejected("COMMERCE_TRIGGER_GIFT_LIMIT", () -> orders.createOrder(SERVER, role, "trigger_gift_102",
                version(role), id(), true, ordersOfferId(role, "trigger_gift_102")));
        assertEquals(3, number("SELECT daily_purchased_count FROM game_commerce_trigger_offer WHERE role_id=? "
                + "AND product_id='trigger_gift_102'", role));
    }

    /** 跨日预留不能超过下一日较低日限；迟到终态不改变新世代库存。 */
    @Test
    void overlapAcrossLocalMidnightAndLatePayment() {
        String role = player(10);
        long midnight = OPENED.plusDays(1).atStartOfDay(clock.zone()).toEpochSecond();
        clock.setEpochSeconds(midnight - 960);
        for (int n = 0; n < 8; n++) {
            heroFact(role, "late:" + n);
        }
        assertEquals(2, offer(role, 102).remaining());
        var start = offer(role, 102);
        long paidAt = clock.millis();
        var old = create(role, start, id());
        paidAt = Math.max(paidAt, old.createdAt());
        var pending = create(role, offer(role, 102), id());
        assertFalse(skus(role).contains(102));
        clock.setEpochSeconds(start.expiresAtMs() / 1000 + 10);
        heroFact(role, "expired");
        assertFalse(skus(role).contains(102), "两个未经渠道清算的旧预约都覆盖当前自然日");
        rejected("COMMERCE_TRIGGER_GIFT_PAYMENT_OUTSIDE_WINDOW",
                () -> pay(role, pending, start.expiresAtMs(), PaymentOutcome.PAID));
        assertEquals(OrderStatus.CANCELLED, pay(role, pending, 0, PaymentOutcome.CANCELLED).status());
        heroFact(role, "after-cancel");
        var current = offer(role, 102);
        assertNotEquals(start.offerId(), current.offerId());

        var received = pay(role, old, paidAt, PaymentOutcome.PAID);
        assertEquals(OrderStatus.FULFILLED, received.status());
        assertEquals(current, offer(role, 102));
        assertEquals(3000, received.receipt().rechargeCredit());
        assertEquals(0, packs.dailyStatus(SERVER, role).accruedMinor());
        assertEquals(3000, number("SELECT accrued_minor FROM game_commerce_daily_progress WHERE role_id=? "
                + "AND paid_on=?", role, OPENED));
    }

    /** 最后一份有且仅有一单可预留；取消恢复同一世代，交易与归属均具幂等保护。 */
    @Test
    void lastSlotRaceCancelAndCashLinks() throws Exception {
        String role = player(10);
        String other = player(10);
        heroFact(role, "hero");
        var quote = offer(role, 102);
        var gate = new CyclicBarrier(2);
        OrderData winner;
        try (var pool = Executors.newFixedThreadPool(2)) {
            var one = pool.submit(() -> reserveRacing(role, quote, gate));
            var two = pool.submit(() -> reserveRacing(role, quote, gate));
            var first = one.get(10, TimeUnit.SECONDS);
            var second = two.get(10, TimeUnit.SECONDS);
            assertTrue((first == null) != (second == null));
            winner = first == null ? second : first;
        }
        rejected("COMMERCE_TRIGGER_GIFT_STALE", () -> create(other, quote, id()));
        rejected("COMMERCE_ORDER_NOT_FOUND", () -> orders.syncOrders(SERVER, other, winner.orderId(), 1, null));
        assertEquals(OrderStatus.CANCELLED, pay(role, winner, 0, PaymentOutcome.CANCELLED).status());
        assertEquals(quote, offer(role, 102));
        String request = id();
        var first = create(role, quote, request);
        assertEquals(first, create(role, quote, request));
        rejected("COMMERCE_REQUEST_CONFLICT", () -> orders.createOrder(
                SERVER, role, quote.productId(), version(role), request, true, id()));
        long revision = number("SELECT state_revision FROM game_role WHERE id=?", role);
        var paid = pay(role, first, clock.millis(), PaymentOutcome.PAID);
        assertEquals(0, paid.receipt().actualBaseDiamonds());
        assertEquals(0, paid.receipt().actualBonusDiamonds());
        assertEquals(revision + 1, paid.receipt().assetRevision());
        assertTrue(paid.receipt().notice().items().stream().anyMatch(item -> item.itemId() == 905303));
        assertEquals(paid.receipt(), orders.syncOrders(SERVER, role, first.orderId(), 1, null).receipts().getFirst());
        assertEquals(3000, orders.catalog(SERVER, role, true).totalRecharge());
        assertEquals(3000, packs.dailyStatus(SERVER, role).accruedMinor());
        assertEquals(1L, number("SELECT COUNT(*) FROM first_recharge_tier_progress WHERE role_id=? AND qualified_order_id=?", role, first.orderId()));
        assertEquals(2, monthCards.getStatus(SERVER, role).cards().stream().filter(card -> card.cycleCredit() == 3000).count());
    }

    /** 发货回滚后付款日和冻结槽仍在，断线补单只履约一次。 */
    @Test
    void paidOrderRecoversAfterRewardTransactionRollsBack() {
        String role = player(10);
        heroFact(role, "recovery");
        var order = create(role, offer(role, 102), id());
        long before = number("SELECT diamonds FROM game_role WHERE id=?", role);
        jdbc.update("UPDATE game_role SET diamonds=? WHERE id=?", 9_007_199_254_740_991L, role);
        rejected("COMMERCE_ASSET_OVERFLOW", () -> pay(role, order, clock.millis(), PaymentOutcome.PAID));

        assertEquals("PAID", jdbc.queryForObject("SELECT status FROM payment_order WHERE order_id=?",
                String.class, order.orderId()));
        assertEquals(OPENED, jdbc.queryForObject("SELECT paid_on FROM game_commerce_trigger_reservation WHERE order_id=?",
                (row, index) -> row.getObject(1, LocalDate.class), order.orderId()));
        assertEquals(1, number("SELECT COUNT(*) FROM game_commerce_trigger_reservation "
                + "WHERE order_id=? AND active_slot=TRUE AND fulfilled_at_ms IS NULL", order.orderId()));
        assertEquals(0, packs.dailyStatus(SERVER, role).accruedMinor());

        jdbc.update("UPDATE game_role SET diamonds=? WHERE id=?", before, role);
        var recovered = orders.syncOrders(SERVER, role, order.orderId(), 1, null);
        assertEquals(OrderStatus.FULFILLED, recovered.orders().getFirst().status());
        assertEquals(3000, recovered.totalRecharge());
        assertEquals(3000, packs.dailyStatus(SERVER, role).accruedMinor());
        assertEquals(before + 300, number("SELECT diamonds FROM game_role WHERE id=?", role));
        assertEquals(recovered, orders.syncOrders(SERVER, role, order.orderId(), 1, null));
        assertEquals(before + 300, number("SELECT diamonds FROM game_role WHERE id=?", role));
    }

    private OrderData reserveRacing(String role, TriggerGiftService.Offer offer, CyclicBarrier gate) throws Exception {
        gate.await(5, TimeUnit.SECONDS);
        try {
            return create(role, offer, id());
        } catch (CommerceOrders.Rejected expected) {
            assertEquals("COMMERCE_TRIGGER_GIFT_LIMIT", expected.code());
            return null;
        }
    }

    private String player(int level) {
        String role = login.login("tg_" + id().substring(0, 16), SERVER).role().id();
        level(role, level);
        return role;
    }

    private void level(String role, int value) {
        jdbc.update("UPDATE game_role SET role_level=?,role_experience=0 WHERE id=?", value, role);
    }

    private void heroFact(String role, String source) {
        fact(new GameplayTriggerFact(role, Source.HERO_ACQUIRED, source, 0, 5));
    }

    private void fact(GameplayTriggerFact fact) {
        new TransactionTemplate(manager).executeWithoutResult(tx -> events.publishEvent(fact));
    }

    private TriggerGiftService.Offer offer(String role, int sku) {
        return gifts.status(SERVER, role).offers().stream().filter(offer -> offer.skuId() == sku).findFirst().orElseThrow();
    }

    private Set<Integer> skus(String role) {
        return gifts.status(SERVER, role).offers().stream().map(TriggerGiftService.Offer::skuId).collect(Collectors.toSet());
    }

    private String ordersOfferId(String role, String product) {
        return jdbc.queryForObject("SELECT offer_id FROM game_commerce_trigger_offer WHERE role_id=? AND product_id=?",
                String.class, role, product);
    }

    private String version(String role) {
        return orders.catalog(SERVER, role, true).catalogVersion();
    }

    private OrderData create(String role, TriggerGiftService.Offer offer, String request) {
        return orders.createOrder(SERVER, role, offer.productId(), version(role), request, true, offer.offerId());
    }

    private OrderData pay(String role, OrderData order, long timestamp, PaymentOutcome outcome) {
        return orders.applyVerifiedPayment(SERVER, role, order.orderId(), (quote, proof) -> new VerifiedPayment(
                quote.orderId(), quote.channelScope(), quote.channelSku(), quote.currency(), quote.priceMinor(),
                outcome, outcome == PaymentOutcome.PAID ? "tg:" + quote.orderId() : null, timestamp), new Proof());
    }

    private long number(String sql, Object... values) {
        return jdbc.queryForObject(sql, Long.class, values);
    }

    private static void rejected(String code, Executable command) {
        assertEquals(code, assertThrows(CommerceOrders.Rejected.class, command).code());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
