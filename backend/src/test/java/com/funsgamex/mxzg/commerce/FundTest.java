/** H2 全迁移实测基金的现金订单、自然日和两档 V99 补信。 */
package com.funsgamex.mxzg.commerce;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.CommerceOrders.OrderData;
import com.funsgamex.mxzg.commerce.CommerceOrders.OrderStatus;
import com.funsgamex.mxzg.commerce.PaymentVerifier.PaymentOutcome;
import com.funsgamex.mxzg.commerce.fund.FundService;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardService;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.mail.MailSocketHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejection;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:commerce_funds;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=4000",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false",
    "mxzg.server.timezone=Asia/Shanghai"
})
@ActiveProfiles("local")
class FundTest {
    private static final String SERVER = "local-1";
    private static final String GROWTH = "growth_fund";
    private static final String STANDARD = "month_fund_21";
    private static final String ADVANCED = "month_fund_22";
    private static final int DIAMOND = 900002;
    private static final Instant DAY_ZERO = Instant.parse("2030-05-19T16:00:00Z");

    @Autowired private FundService funds;
    @Autowired private CommerceOrders orders;
    @Autowired private DevelopmentLoginService login;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private MonthCardService cards;
    @Autowired private MailService mail;
    @Autowired private MailSocketHandler mailSocket;
    @Autowired private ObjectMapper mapper;
    @Autowired private TestClock clock;

    private record Wallet(long diamonds, long recharge, int goddess, long revision) {}

    private record Proof(PaymentOutcome outcome, String reference) implements PaymentVerifier.PaymentProof {}

    private record Settlement(boolean pending, Long at, String mailId) {}

    @BeforeEach
    void resetClock() {
        clock.moveTo(DAY_ZERO.plusSeconds(9 * 3600));
    }

    /** 成长只限购一次，领取按等级可离散完成，现金计入累充及双月卡进度。 */
    @Test
    void growthIsPermanentAndGrantsAllEighteenTiersExactlyOnce() {
        var role = newRole(5);
        assertFalse(status(role).growth().open());
        reject("COMMERCE_PRODUCT_UNAVAILABLE", () -> create(role, GROWTH));
        level(role, 6);
        assertTrue(status(role).growth().open());
        var before = wallet(role);
        var cancelled = create(role, GROWTH);
        assertTrue(status(role).growth().purchasePending());
        reject("FUND_ORDER_PENDING", () -> create(role, GROWTH));
        assertEquals(OrderStatus.CANCELLED, verify(role, cancelled, new Proof(PaymentOutcome.CANCELLED, null)).status());
        assertFalse(status(role).growth().purchasePending());

        var order = create(role, GROWTH);
        assertEquals(6800, order.priceMinor());
        var payment = new Proof(PaymentOutcome.PAID, id());
        var paid = verify(role, order, payment);
        assertEquals(OrderStatus.FULFILLED, paid.status());
        assertEquals(0, paid.receipt().actualBaseDiamonds());
        assertEquals(0, paid.receipt().actualBonusDiamonds());
        assertEquals(paid, verify(role, order, payment));
        assertEquals(new Wallet(before.diamonds(), before.recharge() + 6800, 7, before.revision() + 1), wallet(role));
        assertTrue(cards.isActive(SERVER, role, 1));
        var monthCards = cards.getStatus(SERVER, role).cards();
        assertFalse(monthCards.getLast().active());
        assertEquals(6800, monthCards.getLast().cycleCredit());
        assertTrue(count("SELECT COUNT(*) FROM first_recharge_tier_progress WHERE role_id=? AND qualified_order_id=?",
                role, order.orderId()) > 0);
        assertTrue(status(role).growth().purchased());
        assertFalse(status(role).growth().redDot());
        reject("FUND_ALREADY_OWNED", () -> create(role, GROWTH));
        reject("FUND_NOT_CLAIMABLE", () -> claim(role, GROWTH, 0, 1));

        level(role, 10);
        assertTrue(status(role).growth().redDot());
        String request = id();
        var first = funds.claim(SERVER, role, GROWTH, 0, 1, request);
        assertEquals(736, first.rewards().items().getFirst().credited());
        assertTrue(first.state().growth().tiers().getFirst().claimed());
        assertFalse(first.state().growth().redDot());
        reject("FUND_NOT_CLAIMABLE", () -> claim(role, GROWTH, 0, 2));

        level(role, 165);
        assertEquals(first, funds.claim(SERVER, role, GROWTH, 0, 1, request));
        reject("FUND_REQUEST_CONFLICT", () -> funds.claim(SERVER, role, GROWTH, 0, 18, request));
        assertEquals(2806, claim(role, GROWTH, 0, 18).rewards().items().getFirst().credited());
        for (int tier = 2; tier < 18; tier++) {
            claim(role, GROWTH, 0, tier);
        }
        var completed = status(role).growth();
        assertTrue(completed.purchased());
        assertFalse(completed.redDot());
        assertEquals(18, completed.tiers().stream().filter(FundService.GrowthTier::claimed).count());
        assertEquals(new Wallet(before.diamonds() + 30058, before.recharge() + 6800, 7, before.revision() + 19),
                wallet(role));
        assertThrows(ResponseStatusException.class, () -> funds.getStatus("local-2", role));
    }

    /** 错日购入延后共享结算，旧档日序最多 30 天，购窗在原 96 小时独立关闭。 */
    @Test
    void monthlyUsesNaturalDaysAndTheLaterPurchaseForSharedSettlement() {
        String role = newRole(9);
        assertFalse(status(role).month().open());
        reject("COMMERCE_PRODUCT_UNAVAILABLE", () -> create(role, STANDARD));
        level(role, 10);
        var initial = status(role).month();
        assertEquals(1, initial.cycleId());
        assertEquals(clock.millis(), initial.windowStartsAtMs());
        assertEquals(clock.millis() + 345_600_000L, initial.windowEndsAtMs());
        assertTrue(initial.purchaseOpen());
        reject("FUND_PASS_REQUIRED", () -> create(role, STANDARD));
        activatePass(role);
        assertTrue(status(role).month().passActive());

        var passBefore = cards.getStatus(SERVER, role).cards().getLast();
        long cycleId = initial.cycleId();
        payWithDelta(role, STANDARD, 2560, 12800);
        assertEquals(1, month(role, STANDARD).claimableDays());
        assertTrue(month(role, STANDARD).redDot());
        var first = claim(role, STANDARD, cycleId, 0);
        assertEquals(400, first.rewards().items().getFirst().credited());
        assertEquals(1, first.claimedDaysDelta());
        reject("FUND_NOT_CLAIMABLE", () -> claim(role, STANDARD, cycleId, 0));

        clock.moveTo(DAY_ZERO.plus(1, ChronoUnit.DAYS).minusMillis(1));
        assertEquals(0, month(role, STANDARD).claimableDays());
        assertEquals(DAY_ZERO.plus(1, ChronoUnit.DAYS).toEpochMilli(), status(role).nextTransitionAtMs());
        day(1);
        assertEquals(1, month(role, STANDARD).claimableDays());
        day(2);
        payWithDelta(role, ADVANCED, 6560, 32800);
        assertEquals(1, month(role, ADVANCED).claimableDays());
        assertEquals(1800, claim(role, ADVANCED, cycleId, 0).rewards().items().getFirst().credited());
        var both = status(role).month();
        assertEquals(initial.windowEndsAtMs(), both.windowEndsAtMs());
        assertEquals(DAY_ZERO.plus(32, ChronoUnit.DAYS).toEpochMilli(), both.settlesAtMs());
        assertEquals(DAY_ZERO.plus(30, ChronoUnit.DAYS).toEpochMilli(), month(role, STANDARD).expiresAtMs());
        assertEquals(passBefore.endsOnExclusive(), cards.getStatus(SERVER, role).cards().getLast().endsOnExclusive());

        clock.moveTo(Instant.ofEpochMilli(initial.windowEndsAtMs()));
        assertFalse(status(role).month().purchaseOpen());
        reject("FUND_OUTSIDE_WINDOW", () -> create(role, ADVANCED));
        day(30);
        assertFalse(status(role).month().passActive());
        assertEquals(29, month(role, STANDARD).claimableDays());
        assertEquals(29, claim(role, STANDARD, cycleId, 0).claimedDaysDelta());
        clock.moveTo(DAY_ZERO.plus(32, ChronoUnit.DAYS).minusMillis(1));
        assertEquals(29, claim(role, ADVANCED, cycleId, 0).claimedDaysDelta());
        day(32);
        var cooldown = status(role).month();
        assertEquals(2, cooldown.cycleId());
        assertEquals(DAY_ZERO.plus(35, ChronoUnit.DAYS).toEpochMilli(), cooldown.cooldownEndsAtMs());
        assertFalse(cooldown.purchaseOpen());
        assertEquals(0, fundMailCount(role));
        day(35);
        assertTrue(status(role).month().purchaseOpen());
    }

    /** 过窗与至尊过期后，不允许新单；早已冻结的现金订单还可到账并按原轮开始 D1。 */
    @Test
    void frozenPaymentCanFulfillAfterWindowAndSupremeCardExpire() {
        String role = newRole(10);
        var cycle = status(role).month();
        activatePass(role);
        var pending = create(role, STANDARD);
        reject("FUND_ORDER_PENDING", () -> create(role, STANDARD));
        day(35);
        assertEquals(cycle.cycleId(), status(role).month().cycleId());
        assertFalse(status(role).month().purchaseOpen());
        assertFalse(status(role).month().passActive());
        assertTrue(month(role, STANDARD).purchasePending());
        var before = wallet(role);
        var proof = new Proof(PaymentOutcome.PAID, id());
        var fulfilled = verify(role, pending, proof);
        assertEquals(OrderStatus.FULFILLED, fulfilled.status());
        assertEquals(fulfilled, verify(role, pending, proof));
        assertEquals(new Wallet(before.diamonds() + 2560, before.recharge() + 12800, 7, before.revision() + 1),
                wallet(role));
        assertEquals(cycle.cycleId(), status(role).month().cycleId());
        assertEquals(1, month(role, STANDARD).claimableDays());
        assertEquals(400, claim(role, STANDARD, cycle.cycleId(), 0).rewards().items().getFirst().credited());
    }

    /** 另一档未付款不能阻止已到账档补信，迟付延长共享日期后也不会重发已补那档。 */
    @Test
    void unresolvedSecondDraftDoesNotBlockPurchasedTierMail() {
        String role = newRole(10);
        long cycleId = status(role).month().cycleId();
        activatePass(role);
        payWithDelta(role, STANDARD, 2560, 12800);
        var draft = create(role, ADVANCED);

        day(30);
        var expired = status(role).month();
        assertEquals(cycleId, expired.cycleId());
        assertEquals(1, fundMailCount(role));
        assertNotNull(settlement(role, STANDARD).mailId());
        assertTrue(month(role, ADVANCED).purchasePending());

        var fulfilled = verify(role, draft, new Proof(PaymentOutcome.PAID, id()));
        assertEquals(OrderStatus.FULFILLED, fulfilled.status());
        assertEquals(cycleId, status(role).month().cycleId());
        assertEquals(DAY_ZERO.plus(60, ChronoUnit.DAYS).toEpochMilli(), status(role).month().settlesAtMs());
        assertEquals(1800, claim(role, ADVANCED, cycleId, 0).rewards().items().getFirst().credited());
        reject("FUND_NOT_ACTIVE", () -> claim(role, STANDARD, cycleId, 0));
        assertEquals(1, fundMailCount(role));
    }

    /** 满箱失败保留两档待补状态，开邮箱和每次实际删除能恢复且只发送一次。 */
    @Test
    void twoTemplateMailsRetryIndependentlyWhenMailboxIsFull() {
        String role = newRole(10);
        long cycleId = status(role).month().cycleId();
        activatePass(role);
        payWithDelta(role, STANDARD, 2560, 12800);
        payWithDelta(role, ADVANCED, 6560, 32800);
        claim(role, STANDARD, cycleId, 0);
        day(30);
        var removable = fillMailbox(role);
        var before = wallet(role);
        var expired = status(role).month();
        assertEquals(cycleId, expired.cycleId());
        assertFalse(expired.redDot());
        assertEquals(29, month(role, STANDARD).pendingSettlementDays());
        assertEquals(30, month(role, ADVANCED).pendingSettlementDays());
        assertEquals(new Settlement(true, null, null), settlement(role, STANDARD));
        assertEquals(new Settlement(true, null, null), settlement(role, ADVANCED));
        assertEquals(0, fundMailCount(role));
        reject("FUND_NOT_ACTIVE", () -> claim(role, STANDARD, cycleId, 0));

        socketMail(role, "mail.change", Map.of("requestId", id(), "action", "DELETE", "mailId", removable.getFirst()));
        assertEquals(1, fundMailCount(role));
        assertFalse(settlement(role, STANDARD).pending());
        assertTrue(settlement(role, ADVANCED).pending());
        assertTemplate(role, STANDARD, 990000291, 990000292,
                Map.of(DIAMOND, 3600L, 900102, 500L, 900601, 10L, 900702, 3L, 901503, 60L,
                        905301, 1L, 20005000, 170L));

        mail.change(role, new MailService.Command(id(), MailService.Action.DELETE, removable.get(1)));
        socketMail(role, "mail.list", Map.of());
        assertTemplate(role, ADVANCED, 990000301, 990000302,
                Map.of(DIAMOND, 18000L, 900102, 2250L, 900601, 40L, 900702, 15L, 901503, 250L,
                        905302, 1L, 20005000, 780L));
        assertEquals(2, fundMailCount(role));
        assertEquals(2, status(role).month().cycleId());
        socketMail(role, "mail.list", Map.of());
        assertEquals(2, fundMailCount(role));
        assertEquals(before, wallet(role));
    }

    /** 首轮非零点结束，冷却中的查询以结束日零点加三天为下轮起点。 */
    @Test
    void emptyWindowUsesEndDayMidnightDuringShortAbsence() {
        String role = newRole(10);
        var initial = status(role).month();
        clock.moveTo(Instant.ofEpochMilli(initial.windowEndsAtMs()));
        var cooling = status(role).month();
        assertEquals(2, cooling.cycleId());
        assertEquals(DAY_ZERO.plus(7, ChronoUnit.DAYS).toEpochMilli(), cooling.cooldownEndsAtMs());
        assertFalse(cooling.purchaseOpen());
        day(7);
        assertTrue(status(role).month().purchaseOpen());
    }

    /** 首轮无人下单且长期离线，在实际回归的区服自然日零点建立新购窗。 */
    @Test
    void unpurchasedCycleRestartsAtMidnightAfterLongAbsence() {
        String role = newRole(10);
        assertEquals(1, status(role).month().cycleId());
        clock.moveTo(DAY_ZERO.plus(18, ChronoUnit.DAYS).plusSeconds(123));
        var result = status(role).month();
        assertEquals(2, result.cycleId());
        assertEquals(DAY_ZERO.plus(18, ChronoUnit.DAYS).toEpochMilli(), result.windowStartsAtMs());
        assertEquals(DAY_ZERO.plus(22, ChronoUnit.DAYS).toEpochMilli(), result.windowEndsAtMs());
        assertTrue(result.purchaseOpen());
    }

    /** 同角色同时重试同一个领取请求只登记一份原回执和资产变更。 */
    @Test
    void concurrentRequestsReplayTheSameCommittedClaim() throws Exception {
        String role = newRole(10);
        verify(role, create(role, GROWTH), new Proof(PaymentOutcome.PAID, id()));
        Wallet before = wallet(role);
        var request = id();
        var ready = new CountDownLatch(2);
        try (var threads = Executors.newFixedThreadPool(2)) {
            java.util.concurrent.Callable<FundService.Receipt> claim = () -> {
                ready.countDown();
                assertTrue(ready.await(5, TimeUnit.SECONDS));
                return funds.claim(SERVER, role, GROWTH, 0, 1, request);
            };
            var left = threads.submit(claim);
            var right = threads.submit(claim);
            assertEquals(left.get(10, TimeUnit.SECONDS), right.get(10, TimeUnit.SECONDS));
        }
        assertEquals(new Wallet(before.diamonds() + 736, before.recharge(), 7, before.revision() + 1), wallet(role));
        assertEquals(1, count("SELECT COUNT(*) FROM game_fund_claim WHERE role_id=?", role));
    }

    private void activatePass(String role) {
        verify(role, create(role, "recharge_gem_4"), new Proof(PaymentOutcome.PAID, id()));
        verify(role, create(role, "recharge_gem_3"), new Proof(PaymentOutcome.PAID, id()));
        assertTrue(cards.isActive(SERVER, role, 2));
    }

    private void payWithDelta(String role, String product, long diamonds, long price) {
        var before = wallet(role);
        var pending = create(role, product);
        assertEquals(price, pending.priceMinor());
        assertEquals(0, pending.baseDiamonds());
        assertEquals(0, pending.firstBonusDiamonds());
        var proof = new Proof(PaymentOutcome.PAID, id());
        var order = verify(role, pending, proof);
        assertEquals(OrderStatus.FULFILLED, order.status());
        assertEquals(0, order.receipt().actualBaseDiamonds());
        assertEquals(price, order.receipt().rechargeCredit());
        assertEquals(order, verify(role, pending, proof));
        assertEquals(new Wallet(before.diamonds() + diamonds, before.recharge() + price, 7, before.revision() + 1),
                wallet(role));
    }

    private void assertTemplate(String role, String product, int title, int body, Map<Integer, Long> rewards) {
        var settled = settlement(role, product);
        assertNotNull(settled.at());
        assertNotNull(settled.mailId());
        assertFalse(settled.pending());
        var message = mail.list(role).entries().stream().filter(entry -> settled.mailId().equals(entry.id()))
                .findFirst().orElseThrow();
        assertEquals(title, message.titleLangId());
        var detail = mail.change(role, new MailService.Command(id(), MailService.Action.OPEN, settled.mailId())).detail();
        assertEquals(body, detail.contentLangId());
        assertEquals(rewards, detail.attachments().stream().collect(Collectors.toMap(Reward::itemId, Reward::quantity)));
    }

    private List<String> fillMailbox(String role) {
        var entries = new ArrayList<Object[]>();
        for (int index = 0; index < 256; index++) {
            entries.add(new Object[] {id(), role, clock.epochSeconds()});
        }
        jdbc.batchUpdate("""
                INSERT INTO game_mail (id,role_id,created_at_seconds,title,content,is_read,is_claimed,attachment_count,attachments_json)
                VALUES (?, ?, ?, '占位邮件', '', TRUE, TRUE, 0, '[]')
                """, entries);
        return entries.stream().map(row -> (String) row[0]).toList();
    }

    private void socketMail(String role, String protocol, Map<String, Object> payload) {
        mailSocket.handle(new GameSocketContext("", role, SERVER, id(), id(), null), protocol, mapper.valueToTree(payload));
    }

    private Settlement settlement(String role, String product) {
        return jdbc.queryForObject("""
                SELECT pending_settlement,settled_at,settlement_mail_id FROM game_fund_month_purchase
                WHERE role_id=? AND product_id=? AND cycle_id=1
                """, (row, index) -> new Settlement(row.getBoolean(1), row.getObject(2, Long.class), row.getString(3)),
                role, product);
    }

    private long fundMailCount(String role) {
        return count("SELECT COUNT(*) FROM game_mail WHERE role_id=? AND title_lang_id IN (990000291,990000301)", role);
    }

    private long count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }

    private FundService.State status(String role) {
        funds.retrySettlement(SERVER, role);
        return funds.getStatus(SERVER, role);
    }

    private FundService.MonthProduct month(String role, String product) {
        return status(role).month().products().stream().filter(row -> product.equals(row.productId()))
                .findFirst().orElseThrow();
    }

    private FundService.Receipt claim(String role, String product, long cycle, int tier) {
        return funds.claim(SERVER, role, product, cycle, tier, id());
    }

    private OrderData create(String role, String product) {
        return orders.createOrder(SERVER, role, product, orders.catalog(SERVER, role, false).catalogVersion(), id(), false);
    }

    private OrderData verify(String role, OrderData order, Proof proof) {
        return orders.applyVerifiedPayment(SERVER, role, order.orderId(), (expected, ignored) ->
                new PaymentVerifier.VerifiedPayment(expected.orderId(), expected.channelScope(), expected.channelSku(),
                        expected.currency(), expected.priceMinor(), proof.outcome(), proof.reference(),
                        proof.outcome() == PaymentVerifier.PaymentOutcome.PAID ? clock.millis() : 0), proof);
    }

    private Wallet wallet(String role) {
        return jdbc.queryForObject("SELECT diamonds,total_recharge,goddess_vip,state_revision FROM game_role WHERE id=?",
                (row, index) -> new Wallet(row.getLong(1), row.getLong(2), row.getInt(3), row.getLong(4)), role);
    }

    private String newRole(int level) {
        var role = login.login("fund_" + id().substring(0, 12), SERVER).role().id();
        jdbc.update("UPDATE game_role SET role_level=?,goddess_vip=7 WHERE id=?", level, role);
        return role;
    }

    private void level(String role, int level) {
        jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, role);
    }

    private void day(int day) {
        clock.moveTo(DAY_ZERO.plus(day, ChronoUnit.DAYS));
    }

    private static void reject(String code, Executable call) {
        var error = assertThrows(RuntimeException.class, call);
        assertTrue(error instanceof SocketRejection, () -> error.toString());
        assertEquals(code, ((SocketRejection) error).code());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    @TestConfiguration
    static class ClockConfiguration {
        @Bean
        @Primary
        TestClock fundTestClock() {
            return new TestClock();
        }
    }

    /** 测试中的访问来自并发请求，固定瞬时值需要对所有线程可见。 */
    static class TestClock extends GameClock {
        private volatile Instant now = DAY_ZERO;

        TestClock() {
            super("Asia/Shanghai");
        }

        void moveTo(Instant time) {
            now = time;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
