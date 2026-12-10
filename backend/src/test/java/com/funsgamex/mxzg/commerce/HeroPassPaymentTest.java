/** 使用独立 H2 与真实商业化服务验证英雄战令报价、验单、现金联动和跨季补单。 */
package com.funsgamex.mxzg.commerce;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.CommerceOrders.OrderData;
import com.funsgamex.mxzg.commerce.CommerceOrders.OrderStatus;
import com.funsgamex.mxzg.commerce.CommerceOrders.Rejected;
import com.funsgamex.mxzg.commerce.PaymentVerifier.PaymentOutcome;
import com.funsgamex.mxzg.commerce.PaymentVerifier.PaymentProof;
import com.funsgamex.mxzg.commerce.PaymentVerifier.VerifiedPayment;
import com.funsgamex.mxzg.commerce.heropass.HeroPassService;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardService;
import com.funsgamex.mxzg.commerce.packs.CommercePacksService;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:hero_pass_payment_v107;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=9000",
    "spring.datasource.username=sa", "spring.datasource.password=",
    "mxzg.commerce.sandbox.enabled=true", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class HeroPassPaymentTest {
    private static final String SERVER = "local-1";
    private static final String PRODUCT = "hero_pass_premium";
    private static final LocalDate OPENING = LocalDate.of(2030, 6, 11);
    private static final LocalDate FIRST_DAY = OPENING.plusDays(7);
    private static final LocalDate SECOND_SEASON = FIRST_DAY.plusDays(30);

    @Autowired private CommerceOrders orders;
    @Autowired private DevelopmentLoginService login;
    @Autowired private GameClock clock;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private HeroPassService heroPass;
    @Autowired private CommercePacksService packs;
    @Autowired private MonthCardService cards;

    private record Proof() implements PaymentProof {}

    @BeforeEach
    void opensFirstSeason() {
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", dayStart(OPENING) / 1000, SERVER);
        clock.setEpochSeconds(dayStart(FIRST_DAY) / 1000 + 3600);
    }

    @AfterEach
    void resetClock() {
        clock.reset();
    }

    /** 并行购买只能冻结一单，失败和取消都归还本季槽位，请求重放返回原订单。 */
    @Test
    void concurrentOrdersHoldOneSeasonSlotUntilVerifiedFailureOrCancellation() throws Exception {
        String role = player(10);
        String catalogVersion = version(role);
        var ready = new CyclicBarrier(2);
        OrderData winner;
        try (var pool = Executors.newFixedThreadPool(2)) {
            var one = pool.submit(() -> concurrentCreate(role, catalogVersion, ready));
            var two = pool.submit(() -> concurrentCreate(role, catalogVersion, ready));
            var first = one.get(10, TimeUnit.SECONDS);
            var second = two.get(10, TimeUnit.SECONDS);
            assertTrue((first == null) != (second == null));
            winner = first == null ? second : first;
        }
        assertEquals(1, number("SELECT COUNT(*) FROM payment_order WHERE role_id=? AND product_id=?", role, PRODUCT));
        assertEquals(1, number("SELECT active_season_id FROM game_commerce_hero_pass_purchase WHERE order_id=?",
                winner.orderId()));
        assertEquals(OrderStatus.FAILED, verify(role, winner, PaymentOutcome.FAILED, 0, "").status());
        String request = id();
        var second = create(role, catalogVersion, request);
        assertEquals(second, create(role, catalogVersion, request));
        assertNotEquals(winner.orderId(), second.orderId());
        assertEquals(OrderStatus.CANCELLED, verify(role, second, PaymentOutcome.CANCELLED, 0, "").status());
        assertEquals(OrderStatus.CANCELLED, create(role, catalogVersion, request).status());
        assertEquals(0, number("SELECT COUNT(*) FROM game_commerce_hero_pass_purchase WHERE role_id=? "
                + "AND active_season_id IS NOT NULL", role));
        assertEquals(OrderStatus.PENDING, create(role, catalogVersion, id()).status());
    }

    /** 进阶奖品、战令经验与所有现金充值联动同一次到账，复验与补单返回同一回执。 */
    @Test
    void paidPremiumGrantsRewardsAndCashLinksOnce() {
        String role = player(9);
        rejects("COMMERCE_PRODUCT_UNAVAILABLE", () -> create(role));
        jdbc.update("UPDATE game_role SET role_level=10 WHERE id=?", role);
        var pending = create(role);
        assertEquals("HERO_PASS", pending.category());
        assertEquals("2005", pending.channelSku());
        assertEquals("CNY", pending.currency());
        assertEquals(19800, pending.priceMinor());
        assertEquals(19800, pending.rechargeCredit());
        long beforeDiamonds = number("SELECT diamonds FROM game_role WHERE id=?", role);
        long beforeRevision = number("SELECT state_revision FROM game_role WHERE id=?", role);
        long beforeFragments = fragmentCount(role);
        String reference = id();

        var fulfilled = verify(role, pending, PaymentOutcome.PAID, pending.createdAt(), reference);
        assertEquals(OrderStatus.FULFILLED, fulfilled.status());
        var receipt = fulfilled.receipt();
        assertNotNull(receipt);
        assertEquals(beforeRevision + 1, receipt.assetRevision());
        assertEquals(19800, receipt.totalRecharge());
        assertEquals(0, receipt.actualBaseDiamonds());
        assertEquals(0, receipt.actualBonusDiamonds());
        assertEquals(Map.of(900002, 3960L, 950006, 50L), receipt.notice().items().stream()
                .collect(Collectors.toMap(item -> item.itemId(), item -> item.credited())));
        assertEquals(beforeDiamonds + 3960, number("SELECT diamonds FROM game_role WHERE id=?", role));
        assertEquals(beforeFragments + 50, fragmentCount(role));
        assertEquals(19800, number("SELECT total_recharge FROM game_role WHERE id=?", role));
        assertEquals(19800, packs.dailyStatus(SERVER, role).accruedMinor());
        assertTrue(number("SELECT COUNT(*) FROM first_recharge_tier_progress WHERE role_id=? AND qualified_order_id=?",
                role, pending.orderId()) > 0);
        assertEquals(2, cards.getStatus(SERVER, role).cards().stream()
                .filter(card -> card.active() && card.cycleCredit() == card.thresholdCredit()).count());
        var status = heroPass.status(SERVER, role);
        assertTrue(status.premiumUnlocked());
        assertEquals(3100, status.xp());
        assertEquals(receipt, verify(role, pending, PaymentOutcome.PAID, pending.createdAt(), reference).receipt());
        assertEquals(receipt, sync(role, pending).receipt());
        assertEquals(3100, heroPass.status(SERVER, role).xp());
        assertEquals(beforeRevision + 1, number("SELECT state_revision FROM game_role WHERE id=?", role));
        assertEquals("HERO_PASS_ALREADY_PREMIUM", assertThrows(ResponseStatusException.class,
                () -> create(role)).getReason());
        assertEquals(1, number("SELECT COUNT(*) FROM payment_order WHERE role_id=? AND product_id=?", role, PRODUCT));
    }

    /** 原季验真付款可迟到到账，其时点决定日首充，新赛季保持未进阶和零经验。 */
    @Test
    void latePaymentUsesFrozenSeasonAndVerifiedLocalDay() {
        String role = player(10);
        String otherRole = player(10);
        long end = dayStart(SECOND_SEASON);
        clock.setEpochSeconds(end / 1000 - 60);
        var old = create(role);
        var expired = create(otherRole);
        clock.setEpochSeconds(end / 1000 + 30);
        var next = create(role);
        assertEquals(2, number("SELECT active_season_id FROM game_commerce_hero_pass_purchase WHERE order_id=?",
                next.orderId()));
        rejects("COMMERCE_PAYMENT_INVALID",
                () -> verify(role, old, PaymentOutcome.PAID, old.createdAt() - 1, id()));
        rejects("COMMERCE_HERO_PASS_PAYMENT_OUTSIDE_WINDOW",
                () -> verify(role, old, PaymentOutcome.PAID, end, id()));
        assertEquals(OrderStatus.PENDING, sync(role, old).status());
        assertEquals(OrderStatus.CANCELLED, verify(otherRole, expired, PaymentOutcome.CANCELLED, 0, "").status());
        assertEquals(1, number("SELECT active_season_id FROM game_commerce_hero_pass_purchase WHERE order_id=?",
                expired.orderId()));

        long before = number("SELECT diamonds FROM game_role WHERE id=?", role);
        var oldReceipt = verify(role, old, PaymentOutcome.PAID, end - 1, id());
        assertEquals(OrderStatus.FULFILLED, oldReceipt.status());
        assertEquals(19800, oldReceipt.receipt().totalRecharge());
        assertEquals(before + 3960, number("SELECT diamonds FROM game_role WHERE id=?", role));
        assertEquals(0, packs.dailyStatus(SERVER, role).accruedMinor());
        assertEquals(19800, number("SELECT accrued_minor FROM game_commerce_daily_progress WHERE role_id=? AND paid_on=?",
                role, SECOND_SEASON.minusDays(1)));
        var status = heroPass.status(SERVER, role);
        assertEquals(2, status.seasonId());
        assertFalse(status.premiumUnlocked());
        assertEquals(0, status.xp());
        assertEquals(OrderStatus.PENDING, sync(role, next).status());
    }

    /** 发奖超出资产范围时，现金权益整体回滚，已验付的槽保留给断线补单。 */
    @Test
    void paidOrderRecoversAfterAssetTransactionRollsBack() {
        String role = player(10);
        var pending = create(role);
        long diamonds = number("SELECT diamonds FROM game_role WHERE id=?", role);
        long revision = number("SELECT state_revision FROM game_role WHERE id=?", role);
        long fragments = fragmentCount(role);
        jdbc.update("UPDATE game_role SET diamonds=? WHERE id=?", CommerceCatalog.MAX_WIRE_INTEGER, role);
        assertEquals("COMMERCE_ASSET_OVERFLOW", assertThrows(ResponseStatusException.class,
                () -> verify(role, pending, PaymentOutcome.PAID, pending.createdAt(), id())).getReason());

        assertEquals("PAID", jdbc.queryForObject("SELECT status FROM payment_order WHERE order_id=?",
                String.class, pending.orderId()));
        assertEquals(1, number("SELECT active_season_id FROM game_commerce_hero_pass_purchase WHERE order_id=?",
                pending.orderId()));
        rejects("COMMERCE_HERO_PASS_LIMIT", () -> create(role));
        assertFalse(heroPass.status(SERVER, role).premiumUnlocked());
        assertEquals(0, packs.dailyStatus(SERVER, role).accruedMinor());
        assertEquals(0, number("SELECT total_recharge FROM game_role WHERE id=?", role));
        assertEquals(revision, number("SELECT state_revision FROM game_role WHERE id=?", role));
        assertEquals(fragments, fragmentCount(role));

        jdbc.update("UPDATE game_role SET diamonds=? WHERE id=?", diamonds, role);
        var fulfilled = sync(role, pending);
        assertEquals(OrderStatus.FULFILLED, fulfilled.status());
        assertEquals(19800, fulfilled.receipt().totalRecharge());
        assertEquals(revision + 1, fulfilled.receipt().assetRevision());
        assertEquals(3100, heroPass.status(SERVER, role).xp());
        assertEquals(diamonds + 3960, number("SELECT diamonds FROM game_role WHERE id=?", role));
        assertEquals(fragments + 50, fragmentCount(role));
        assertEquals(fulfilled, sync(role, pending));
    }

    private OrderData concurrentCreate(String role, String version, CyclicBarrier ready) throws Exception {
        ready.await(5, TimeUnit.SECONDS);
        try {
            return create(role, version, id());
        } catch (Rejected rejection) {
            assertEquals("COMMERCE_HERO_PASS_LIMIT", rejection.code());
            return null;
        }
    }

    private String player(int level) {
        String role = login.login("hero_pass_pay_" + id().substring(0, 12), SERVER).role().id();
        jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, role);
        return role;
    }

    private String version(String role) {
        return orders.catalog(SERVER, role, true).catalogVersion();
    }

    private OrderData create(String role) {
        return create(role, version(role), id());
    }

    private OrderData create(String role, String version, String request) {
        return orders.createOrder(SERVER, role, PRODUCT, version, request, true);
    }

    private OrderData verify(String role, OrderData order, PaymentOutcome outcome, long paidAt, String reference) {
        return orders.applyVerifiedPayment(SERVER, role, order.orderId(), (expected, proof) ->
                new VerifiedPayment(expected.orderId(), expected.channelScope(), expected.channelSku(),
                        expected.currency(), expected.priceMinor(), outcome, reference, paidAt), new Proof());
    }

    private OrderData sync(String role, OrderData order) {
        return orders.syncOrders(SERVER, role, order.orderId(), 1, null).orders().getFirst();
    }

    private long fragmentCount(String role) {
        return number("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=950006", role);
    }

    private long number(String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }

    private long dayStart(LocalDate day) {
        return day.atStartOfDay(clock.zone()).toInstant().toEpochMilli();
    }

    private static void rejects(String code, Executable action) {
        assertEquals(code, assertThrows(Rejected.class, action).code());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
