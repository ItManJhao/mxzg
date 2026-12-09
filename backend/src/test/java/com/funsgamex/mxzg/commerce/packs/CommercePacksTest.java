/** 使用隔离 H2、完整迁移与真实支付/发奖事务验证 V105 的角色与自然日边界。 */
package com.funsgamex.mxzg.commerce.packs;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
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
import com.funsgamex.mxzg.commerce.packs.CommercePacksService.PackOffer;
import com.funsgamex.mxzg.commerce.packs.CommercePacksService.PackPeriod;
import com.funsgamex.mxzg.network.SocketRejection;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:commerce_packs;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=15000",
    "spring.datasource.username=sa", "spring.datasource.password=",
    "mxzg.commerce.sandbox.enabled=true", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class CommercePacksTest {
    private static final LocalDate OPENING = LocalDate.of(2026, 2, 17);
    private static final String SERVER = "local-1";

    @Autowired private CommercePacksService packs;
    @Autowired private CommerceOrders orders;
    @Autowired private MonthCardService monthCards;
    @Autowired private DevelopmentLoginService login;
    @Autowired private GameClock clock;
    @Autowired private JdbcTemplate jdbc;

    private record Proof(PaymentOutcome outcome, String reference, long paidAtMs) implements PaymentProof {}

    private record Assets(long diamonds, long totalRecharge, long revision) {}

    @BeforeEach
    void anchorToKnownOpening() {
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?",
                OPENING.atTime(10, 23).atZone(clock.zone()).toEpochSecond(), SERVER);
        moveTo(OPENING);
    }

    @AfterEach
    void restoreClock() {
        clock.reset();
    }

    /** 达标前付款继续入当日累计，升级后可逐档领取并重放原回执。 */
    @Test
    void recordsBeforeUnlockAndClaimsThreeTiersWithDurableReplay() {
        String role = player(1);
        String day = OPENING.toString();
        pay(role, "recharge_gem_1");
        pay(role, "recharge_gem_2");
        var locked = packs.dailyStatus(SERVER, role);
        assertFalse(locked.unlocked());
        assertFalse(locked.hasClaimable());
        assertEquals(10, locked.unlockLevel());
        assertEquals(2400, locked.accruedMinor());
        rejected("COMMERCE_DAILY_LOCKED", () -> packs.claimDaily(SERVER, role, 1, day, id()));

        level(role, 10);
        String firstRequest = id();
        var first = packs.claimDaily(SERVER, role, 1, day, firstRequest);
        assertEquals(List.of(1), first.status().tiers().stream().filter(CommercePacksService.DailyTier::claimed)
                .map(CommercePacksService.DailyTier::tierId).toList());
        assertTrue(first.notice().items().stream().anyMatch(item -> item.itemId() == 901502 && item.credited() == 1));
        rejected("COMMERCE_DAILY_NOT_QUALIFIED", () -> packs.claimDaily(SERVER, role, 2, day, id()));
        pay(role, "recharge_gem_1");
        assertEquals(3000, packs.dailyStatus(SERVER, role).accruedMinor());
        assertFalse(packs.claimDaily(SERVER, role, 2, day, id()).status().completed());
        pay(role, "recharge_gem_4");
        var completed = packs.claimDaily(SERVER, role, 3, day, id()).status();
        assertTrue(completed.completed());
        assertFalse(completed.hasClaimable());
        assertEquals(9800, completed.accruedMinor());
        assertEquals(first, packs.claimDaily(SERVER, role, 1, day, firstRequest));
        rejected("COMMERCE_DAILY_ALREADY_CLAIMED", () -> packs.claimDaily(SERVER, role, 1, day, id()));

        moveTo(OPENING.plusDays(1));
        assertEquals(first, packs.claimDaily(SERVER, role, 1, day, firstRequest));
        rejected("COMMERCE_CLAIM_REQUEST_CONFLICT",
                () -> packs.claimDaily(SERVER, role, 1, OPENING.plusDays(1).toString(), firstRequest));
        rejected("COMMERCE_CLAIM_PERIOD_STALE", () -> packs.claimDaily(SERVER, role, 2, day, id()));
        assertFalse(packs.dailyStatus(SERVER, role).completed());
        assertEquals(0, packs.dailyStatus(SERVER, role).accruedMinor());
    }

    /** 免费礼盒红点按天、按角色独立，且重复请求和跨请求竞争只发一次奖励。 */
    @Test
    void freeGiftIsIdempotentScopedAndDoesNotChangeRecharge() throws Exception {
        String owner = player(1);
        String other = player(1);
        String day = OPENING.toString();
        String request = id();
        assertTrue(period(owner, "DAILY").freeGift().available());
        var before = assets(owner);
        long coins = inventory(owner, 900701);
        CommercePacksService.FreeReceipt receipt;
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> {
                start.await(10, TimeUnit.SECONDS);
                return packs.claimFree(SERVER, owner, day, request);
            });
            var second = pool.submit(() -> {
                start.await(10, TimeUnit.SECONDS);
                return packs.claimFree(SERVER, owner, day, request);
            });
            receipt = first.get(30, TimeUnit.SECONDS);
            assertEquals(receipt, second.get(30, TimeUnit.SECONDS));
        }
        var free = receipt.status().periods().getFirst().freeGift();
        assertTrue(free.claimed());
        assertFalse(free.available());
        assertEquals(List.of(new Reward(900701, 1)), free.rewards());
        assertEquals(coins + 1, inventory(owner, 900701));
        assertEquals(new Assets(before.diamonds(), before.totalRecharge(), before.revision() + 1), assets(owner));
        assertEquals(0, packs.dailyStatus(SERVER, owner).accruedMinor());
        assertEquals(receipt, packs.claimFree(SERVER, owner, day, request));
        rejected("COMMERCE_PACK_FREE_ALREADY_CLAIMED", () -> packs.claimFree(SERVER, owner, day, id()));
        rejected("COMMERCE_CLAIM_REQUEST_CONFLICT", () -> packs.claimDaily(SERVER, owner, 1, day, request));
        rejected("COMMERCE_ROLE_UNAVAILABLE", () -> packs.packsStatus("local-2", owner, null));
        assertTrue(period(other, "DAILY").freeGift().available());
        assertNotEquals(receipt.receiptId(), packs.claimFree(SERVER, other, day, request).receiptId());

        moveTo(OPENING.plusDays(1));
        assertTrue(period(owner, "DAILY").freeGift().available());
        assertEquals(receipt, packs.claimFree(SERVER, owner, day, request));
        rejected("COMMERCE_CLAIM_REQUEST_CONFLICT",
                () -> packs.claimFree(SERVER, owner, OPENING.plusDays(1).toString(), request));
    }

    /** 开服当地日零点锚定各周期；封顶后只复用奖励主题，周期键和截止日期继续增长。 */
    @Test
    void rollingPeriodsUseLocalCalendarAndRepeatFinalTheme() {
        String role = player(100);
        var all = packs.packsStatus(SERVER, role, null).periods();
        assertEquals(List.of("DAILY", "WEEKLY", "MONTHLY"), all.stream().map(PackPeriod::periodType).toList());
        assertWindow(all.get(0), OPENING, 1, 1);
        assertWindow(all.get(1), OPENING, 1, 7);
        assertWindow(all.get(2), OPENING, 1, 30);

        moveTo(OPENING.plusDays(7));
        assertWindow(period(role, "DAILY"), OPENING.plusDays(7), 8, 1);
        assertWindow(period(role, "WEEKLY"), OPENING.plusDays(7), 2, 7);
        assertWindow(period(role, "MONTHLY"), OPENING, 1, 30);
        assertTrue(packs.dailyStatus(SERVER, role).tiers().getFirst().rewards()
                .contains(new Reward(901811, 1)));

        moveTo(OPENING.plusDays(30));
        assertWindow(period(role, "MONTHLY"), OPENING.plusDays(30), 2, 30);
        moveTo(OPENING.plusDays(89));
        var lastDaily = period(role, "DAILY").offers();
        var lastWeekly = period(role, "WEEKLY").offers();
        var lastMonthly = period(role, "MONTHLY").offers();
        moveTo(OPENING.plusDays(156));
        assertWindow(period(role, "DAILY"), OPENING.plusDays(156), 90, 1);
        assertWindow(period(role, "WEEKLY"), OPENING.plusDays(154), 5, 7);
        assertWindow(period(role, "MONTHLY"), OPENING.plusDays(150), 3, 30);
        assertEquals(lastDaily, period(role, "DAILY").offers());
        assertEquals(lastWeekly, period(role, "WEEKLY").offers());
        assertEquals(lastMonthly, period(role, "MONTHLY").offers());
        assertEquals(150, packs.dailyStatus(SERVER, role).turnIndex());
    }

    /** 日 14→15 的冻结钻石数量不同，跨午夜的已付款订单仍按旧主题并只累计历史日。 */
    @Test
    void settlesLateVerifiedPaymentAgainstFrozenOfferAndHistoricalDay() {
        String role = player(10);
        LocalDate orderDay = OPENING.plusDays(13);
        moveTo(orderDay);
        PackOffer old = offer(role, "DAILY", 32);
        long paidAt = midnight(orderDay.plusDays(1)) - 1;
        var pending = create(role, "limited_pack_32");
        assertEquals(0, offer(role, "DAILY", 32).remaining());
        var before = assets(role);

        moveTo(orderDay.plusDays(1));
        PackOffer renewed = offer(role, "DAILY", 32);
        long oldDiamonds = diamonds(old);
        assertNotEquals(oldDiamonds, diamonds(renewed));
        assertEquals(1, renewed.remaining());
        rejected("COMMERCE_PACK_PAYMENT_OUTSIDE_PERIOD", () -> confirm(role, pending,
                new Proof(PaymentOutcome.PAID, id(), paidAt + 1)));
        var proof = new Proof(PaymentOutcome.PAID, id(), paidAt);
        var fulfilled = confirm(role, pending, proof);
        assertEquals(OrderStatus.FULFILLED, fulfilled.status());
        assertEquals(0, fulfilled.receipt().actualBaseDiamonds());
        assertEquals(0, fulfilled.receipt().actualBonusDiamonds());
        assertEquals(new Assets(before.diamonds() + oldDiamonds, before.totalRecharge() + 600, before.revision() + 1),
                assets(role));
        assertEquals(fulfilled, confirm(role, pending, proof));
        assertEquals(fulfilled, orders.syncOrders(SERVER, role, pending.orderId(), 1, null).orders().getFirst());
        assertEquals(600L, accrued(role, orderDay));
        assertEquals(0, packs.dailyStatus(SERVER, role).accruedMinor());
        assertEquals(1, offer(role, "DAILY", 32).remaining());
        rejected("COMMERCE_CLAIM_PERIOD_STALE",
                () -> packs.claimDaily(SERVER, role, 1, orderDay.toString(), id()));
        assertEquals(0, scalar("SELECT COUNT(*) FROM game_commerce_daily_claim WHERE role_id=?", role));
    }

    /** 商品级等级、禁售列表和跨角色并发限购同时覆盖。 */
    @Test
    void gatesWeeklyProductsAndOnlyKeepsOnePendingQuotePerSku() throws Exception {
        moveTo(OPENING.plusDays(28));
        String role = player(1);
        for (int[] entry : List.of(new int[]{210, 60}, new int[]{208, 80}, new int[]{211, 100})) {
            int sku = entry[0];
            int levelGate = entry[1];
            level(role, levelGate - 1);
            PackOffer blocked = offer(role, "WEEKLY", sku);
            assertEquals(levelGate, blocked.appearLevel());
            assertFalse(blocked.unlocked());
            assertEquals(0, blocked.remaining());
            rejected("COMMERCE_PRODUCT_UNAVAILABLE", () -> create(role, "limited_pack_" + sku));
            level(role, levelGate);
            assertTrue(offer(role, "WEEKLY", sku).unlocked());
        }
        for (int blockedSku : List.of(206, 209, 216, 405, 408, 409)) {
            rejected("COMMERCE_PRODUCT_UNAVAILABLE", () -> create(role, "limited_pack_" + blockedSku));
        }

        String product = "limited_pack_201";
        int purchaseLimit = offer(role, "WEEKLY", 201).limit();
        assertTrue(purchaseLimit > 1);
        String other = player(100);
        CyclicBarrier barrier = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> createOrPending(role, product, barrier));
            var second = pool.submit(() -> createOrPending(role, product, barrier));
            var results = List.of(first.get(30, TimeUnit.SECONDS), second.get(30, TimeUnit.SECONDS));
            assertEquals(1, results.stream().filter(OrderData.class::isInstance).count());
            assertTrue(results.contains("COMMERCE_PACK_ORDER_PENDING"));
            var pending = (OrderData) results.stream().filter(OrderData.class::isInstance).findFirst().orElseThrow();
            assertEquals(purchaseLimit - 1, offer(role, "WEEKLY", 201).remaining());
            assertEquals(purchaseLimit, offer(other, "WEEKLY", 201).remaining());
            assertEquals(OrderStatus.CANCELLED, confirm(role, pending,
                    new Proof(PaymentOutcome.CANCELLED, null, 0)).status());
            assertEquals(purchaseLimit, offer(role, "WEEKLY", 201).remaining());
        }
        var failed = create(role, product);
        assertEquals(OrderStatus.FAILED, confirm(role, failed, new Proof(PaymentOutcome.FAILED, null, 0)).status());
        assertEquals(purchaseLimit, offer(role, "WEEKLY", 201).remaining());
        for (int i = 0; i < purchaseLimit; i++) {
            assertEquals(OrderStatus.FULFILLED, pay(role, product).status());
        }
        assertEquals(0, offer(role, "WEEKLY", 201).remaining());
        rejected("COMMERCE_PACK_LIMIT_REACHED", () -> create(role, product));
    }

    /** 每日账本写入失败使礼包、累计、超值首充及双月卡同事务回滚，PAID 可用统一补单恢复。 */
    @Test
    void rollsBackEntitlementsOnDailyLedgerFailureAndRepairsPaidOrder() {
        String role = player(10);
        var pending = create(role, "limited_pack_34");
        var before = assets(role);
        long boxes = inventory(role, 905211);
        jdbc.update("INSERT INTO game_commerce_daily_progress (server_id,role_id,paid_on,accrued_minor) VALUES (?,?,?,?)",
                SERVER, role, OPENING, 9_007_199_254_740_991L);
        rejected("COMMERCE_ASSET_OVERFLOW", () -> confirm(role, pending,
                new Proof(PaymentOutcome.PAID, id(), clock.millis())));
        assertEquals("PAID", jdbc.queryForObject("SELECT status FROM payment_order WHERE order_id=?", String.class,
                pending.orderId()));
        assertEquals(before, assets(role));
        assertEquals(boxes, inventory(role, 905211));
        assertEquals(0, scalar("SELECT COUNT(*) FROM first_recharge_tier_progress WHERE role_id=?", role));

        jdbc.update("DELETE FROM game_commerce_daily_progress WHERE server_id=? AND role_id=?", SERVER, role);
        var repaired = orders.syncOrders(SERVER, role, pending.orderId(), 1, null).orders().getFirst();
        assertEquals(OrderStatus.FULFILLED, repaired.status());
        assertEquals(before.revision() + 1, repaired.receipt().assetRevision());
        assertEquals(before.totalRecharge() + 3000, repaired.receipt().totalRecharge());
        assertEquals(boxes + 3, inventory(role, 905211));
        assertEquals(3000, packs.dailyStatus(SERVER, role).accruedMinor());
        assertEquals(1, scalar("SELECT COUNT(*) FROM first_recharge_tier_progress WHERE role_id=?", role));
        assertEquals(List.of(3000L, 3000L), monthCards.getStatus(SERVER, role).cards().stream()
                .map(MonthCardService.CardState::cycleCredit).toList());
    }

    /** 权威开服时间缺失时礼包与领取关闭，现金付款仍保留已验真自然日累计。 */
    @Test
    void doesNotInventOpeningForMissingServerConfiguration() {
        String role = player(10);
        jdbc.update("UPDATE game_server SET opened_at_seconds=NULL WHERE id=?", SERVER);
        rejected("COMMERCE_PERIOD_NOT_OPEN", () -> packs.packsStatus(SERVER, role, null));
        rejected("COMMERCE_PERIOD_NOT_OPEN", () -> packs.dailyStatus(SERVER, role));
        rejected("COMMERCE_PERIOD_NOT_OPEN", () -> create(role, "limited_pack_32"));
        assertEquals(OrderStatus.FULFILLED, pay(role, "recharge_gem_1").status());
        assertEquals(600, accrued(role, OPENING));
        assertNull(jdbc.queryForObject("SELECT opened_at_seconds FROM game_server WHERE id=?", Long.class,
                SERVER));
    }

    private long accrued(String role, LocalDate on) {
        return jdbc.queryForObject("SELECT accrued_minor FROM game_commerce_daily_progress WHERE role_id=? AND paid_on=?",
                Long.class, role, on);
    }

    private long inventory(String role, int itemId) {
        return jdbc.queryForObject("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=?",
                Long.class, role, itemId);
    }

    private long scalar(String sql, String role) {
        return jdbc.queryForObject(sql, Long.class, role);
    }

    private Assets assets(String role) {
        return jdbc.queryForObject("SELECT diamonds,total_recharge,state_revision FROM game_role WHERE id=?",
                (row, index) -> new Assets(row.getLong(1), row.getLong(2), row.getLong(3)), role);
    }

    private static long diamonds(PackOffer offer) {
        return offer.rewards().stream().filter(reward -> reward.itemId() == 900002).findFirst().orElseThrow().quantity();
    }

    private Object createOrPending(String role, String product, CyclicBarrier barrier) throws Exception {
        barrier.await(10, TimeUnit.SECONDS);
        try {
            return create(role, product);
        } catch (RuntimeException failure) {
            return assertInstanceOf(SocketRejection.class, failure).code();
        }
    }

    private void assertWindow(PackPeriod period, LocalDate start, int turn, int days) {
        assertEquals(start.toString(), period.periodKey());
        assertEquals(turn, period.turnIndex());
        assertEquals(midnight(start.plusDays(days)), period.periodEndsAtMs());
    }

    private PackPeriod period(String role, String type) {
        return packs.packsStatus(SERVER, role, type).periods().getFirst();
    }

    private PackOffer offer(String role, String type, int sku) {
        return period(role, type).offers().stream().filter(value -> value.skuId() == sku).findFirst().orElseThrow();
    }

    private String player(int level) {
        String role = login.login("pack_" + id().substring(0, 12), SERVER).role().id();
        level(role, level);
        return role;
    }

    private void level(String role, int level) {
        jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, role);
    }

    private void moveTo(LocalDate day) {
        clock.setEpochSeconds(day.atTime(12, 0).atZone(clock.zone()).toEpochSecond());
    }

    private long midnight(LocalDate day) {
        return day.atStartOfDay(clock.zone()).toInstant().toEpochMilli();
    }

    private OrderData create(String role, String product) {
        String version = orders.catalog(SERVER, role, true).catalogVersion();
        return orders.createOrder(SERVER, role, product, version, id(), true);
    }

    private OrderData pay(String role, String product) {
        var order = create(role, product);
        return confirm(role, order, new Proof(PaymentOutcome.PAID, id(), clock.millis()));
    }

    private OrderData confirm(String role, OrderData order, Proof proof) {
        return orders.applyVerifiedPayment(SERVER, role, order.orderId(), (expected, input) -> {
            var trusted = (Proof) input;
            return new VerifiedPayment(expected.orderId(), expected.channelScope(), expected.channelSku(),
                    expected.currency(), expected.priceMinor(), trusted.outcome(), trusted.reference(),
                    trusted.paidAtMs());
        }, proof);
    }

    private static void rejected(String code, Executable action) {
        var failure = assertThrows(RuntimeException.class, action);
        assertEquals(code, assertInstanceOf(SocketRejection.class, failure).code());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
