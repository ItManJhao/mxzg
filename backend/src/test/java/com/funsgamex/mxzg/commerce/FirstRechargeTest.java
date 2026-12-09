/** 在独立 H2 中走真实订单、发奖和库存事务，验证首充自然日、冻结回执与失败恢复。 */
package com.funsgamex.mxzg.commerce;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.firstrecharge.FirstRechargeService;
import com.funsgamex.mxzg.commerce.firstrecharge.FirstRechargeService.DayStatus;
import com.funsgamex.mxzg.hero.HeroFragmentRules;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:first_recharge;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=4000",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false",
    "mxzg.server.timezone=Asia/Shanghai"
})
@ActiveProfiles("local")
class FirstRechargeTest {
    private static final String PRODUCT_6 = "recharge_gem_1";
    private static final String PRODUCT_68 = "recharge_gem_4";
    private static final int MIAOLISI_FRAGMENT = 20205021;
    private static final Map<Integer, Long> TIER_ONE_DAY_ONE = Map.of(MIAOLISI_FRAGMENT, 50L, 900202, 1L);

    @Autowired private FirstRechargeService firstRecharge;
    @Autowired private CommerceOrders orders;
    @Autowired private DevelopmentLoginService login;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private FixedGameClock clock;
    @Autowired private HeroFragmentRules fragmentRules;
    @Autowired private Notices notices;

    private record Player(String serverId, String roleId) {}
    private record Assets(long diamonds, long totalRecharge, int goddessVip, long revision) {}
    private record Qualification(LocalDate qualifiedOn, String orderId, String source) {}
    private record PaidProof(String reference) implements PaymentVerifier.PaymentProof {}
    private record ClaimOutcome(FirstRechargeService.Receipt receipt, String rejection) {}

    @BeforeEach
    void resetDate() {
        clock.moveTo("2030-05-20T15:59:59Z");
    }

    /** Lv.1 可查询，分笔支付跨过门槛后分别自达标所在的区服自然日起计。 */
    @Test
    void splitPaymentsHaveIndependentQualificationDatesAcrossMidnight() {
        var player = player("local-1");
        var initial = status(player);
        assertTrue(initial.unlocked());
        assertFalse(initial.completed());
        assertEquals(0, initial.nextUnlockAtMs());
        assertEquals(List.of(600L, 6800L), initial.tiers().stream()
                .map(FirstRechargeService.TierState::requiredRecharge).toList());
        assertStatuses(initial, 1, DayStatus.LOCKED, DayStatus.LOCKED, DayStatus.LOCKED);
        assertEquals(List.of(
                List.of(new Reward(MIAOLISI_FRAGMENT, 50), new Reward(900202, 1)),
                List.of(new Reward(1001008, 1), new Reward(1003008, 1)),
                List.of(new Reward(1002008, 1), new Reward(1004008, 1)),
                List.of(new Reward(1001011, 1), new Reward(1003011, 1)),
                List.of(new Reward(1002011, 1), new Reward(900601, 1)),
                List.of(new Reward(1004011, 1), new Reward(900601, 2))),
                initial.tiers().stream().flatMap(tier -> tier.days().stream())
                        .map(FirstRechargeService.DayState::rewards).toList());
        rejected("FIRST_RECHARGE_NOT_QUALIFIED", () -> claim(player, 1, id()));
        rejected("FIRST_RECHARGE_INVALID_REQUEST", () -> claim(player, 3, id()));
        rejected("FIRST_RECHARGE_INVALID_REQUEST", () -> claim(player, 1, "invalid"));

        var first = pay(player, create(player, PRODUCT_6));
        assertEquals(new Qualification(LocalDate.parse("2030-05-20"), first.orderId(), "ORDER_FULFILLMENT"),
                qualification(player, 1));
        var beforeMidnight = status(player);
        assertEquals(600, beforeMidnight.totalRecharge());
        assertEquals(millis("2030-05-20T16:00:00Z"), beforeMidnight.nextUnlockAtMs());
        assertStatuses(beforeMidnight, 1, DayStatus.CLAIMABLE, DayStatus.LOCKED, DayStatus.LOCKED);
        assertStatuses(beforeMidnight, 2, DayStatus.LOCKED, DayStatus.LOCKED, DayStatus.LOCKED);

        clock.moveTo("2030-05-20T16:00:00Z");
        var second = pay(player, create(player, PRODUCT_68));
        assertEquals(new Qualification(LocalDate.parse("2030-05-21"), second.orderId(), "ORDER_FULFILLMENT"),
                qualification(player, 2));
        var firstMidnight = status(player);
        assertEquals(7400, firstMidnight.totalRecharge());
        assertEquals(List.of("2030-05-20", "2030-05-21"), firstMidnight.tiers().stream()
                .map(FirstRechargeService.TierState::qualifiedOn).toList());
        assertEquals(millis("2030-05-21T16:00:00Z"), firstMidnight.nextUnlockAtMs());
        assertStatuses(firstMidnight, 1, DayStatus.CLAIMABLE, DayStatus.CLAIMABLE, DayStatus.LOCKED);
        assertStatuses(firstMidnight, 2, DayStatus.CLAIMABLE, DayStatus.LOCKED, DayStatus.LOCKED);

        clock.moveTo("2030-05-21T15:59:59Z");
        assertStatuses(status(player), 1, DayStatus.CLAIMABLE, DayStatus.CLAIMABLE, DayStatus.LOCKED);
        clock.moveTo("2030-05-21T16:00:00Z");
        var secondMidnight = status(player);
        assertStatuses(secondMidnight, 1, DayStatus.CLAIMABLE, DayStatus.CLAIMABLE, DayStatus.CLAIMABLE);
        assertStatuses(secondMidnight, 2, DayStatus.CLAIMABLE, DayStatus.CLAIMABLE, DayStatus.LOCKED);
        assertEquals(millis("2030-05-22T16:00:00Z"), secondMidnight.nextUnlockAtMs());
        clock.moveTo("2030-05-22T16:00:00Z");
        assertStatuses(status(player), 2, DayStatus.CLAIMABLE, DayStatus.CLAIMABLE, DayStatus.CLAIMABLE);
        assertEquals(0, status(player).nextUnlockAtMs());
    }

    /** 单笔跨两档，六个日档全部真实到账，补领合并同一物品且每次成功只增加一版。 */
    @Test
    void singlePaymentUnlocksSixRealAwardsAndReplaysFrozenReceipt() {
        var player = player("local-1");
        jdbc.update("UPDATE game_role SET goddess_vip=13 WHERE id=?", player.roleId());
        var original = assets(player);
        var order = pay(player, create(player, PRODUCT_68));
        var fromOrder = new Qualification(LocalDate.parse("2030-05-20"), order.orderId(), "ORDER_FULFILLMENT");
        assertEquals(fromOrder, qualification(player, 1));
        assertEquals(fromOrder, qualification(player, 2));
        assertEquals(new Assets(original.diamonds() + 1360, 6800, 13, original.revision() + 1), assets(player));
        assertEquals(1, notices.changesFor(player.roleId()));

        String firstRequest = id();
        var first = assertGrant(player, 1, firstRequest, List.of(1), TIER_ONE_DAY_ONE);
        assertGrant(player, 2, id(), List.of(1), Map.of(1001011, 1L, 1003011, 1L));
        assertStatuses(status(player), 1, DayStatus.CLAIMED, DayStatus.LOCKED, DayStatus.LOCKED);
        assertFalse(status(player).tiers().getFirst().hasClaimable());
        rejected("FIRST_RECHARGE_NOTHING_CLAIMABLE", () -> claim(player, 1, id()));

        clock.moveTo("2030-05-20T16:00:00Z");
        var beforeReplay = assets(player);
        assertEquals(first, claim(player, 1, firstRequest));
        assertEquals(beforeReplay, assets(player));
        rejected("FIRST_RECHARGE_REQUEST_CONFLICT", () -> claim(player, 2, firstRequest));
        assertGrant(player, 1, id(), List.of(2), Map.of(1001008, 1L, 1003008, 1L));

        clock.moveTo("2030-05-21T16:00:00Z");
        assertGrant(player, 1, id(), List.of(3), Map.of(1002008, 1L, 1004008, 1L));
        var combined = assertGrant(player, 2, id(), List.of(2, 3), Map.of(1002011, 1L, 1004011, 1L, 900601, 3L));
        assertEquals(List.of(2, 3), jdbc.queryForList("""
                SELECT reward_day FROM first_recharge_claim WHERE receipt_id=? ORDER BY reward_day
                """, Integer.class, combined.receiptId()));
        assertEquals(6, number("SELECT COUNT(*) FROM first_recharge_claim WHERE role_id=?", player.roleId()));
        assertEquals(5, number("SELECT COUNT(*) FROM first_recharge_claim_receipt WHERE role_id=?", player.roleId()));
        var done = status(player);
        assertTrue(done.completed());
        assertEquals(0, done.nextUnlockAtMs());
        assertStatuses(done, 1, DayStatus.CLAIMED, DayStatus.CLAIMED, DayStatus.CLAIMED);
        assertStatuses(done, 2, DayStatus.CLAIMED, DayStatus.CLAIMED, DayStatus.CLAIMED);
        assertEquals(new Assets(original.diamonds() + 1360, 6800, 13, original.revision() + 6), assets(player));
        assertEquals(50, fragmentRules.recipe(MIAOLISI_FRAGMENT).costPerHero());
        assertEquals(List.of(10205021), fragmentRules.recipe(MIAOLISI_FRAGMENT).candidates().stream()
                .map(HeroFragmentRules.Candidate::templateId).toList());
        assertEquals(first, claim(player, 1, firstRequest));
        assertEquals(List.of(first.rewardNotice()), notices.forReceipt(first.receiptId()));
        rejected("FIRST_RECHARGE_NOTHING_CLAIMABLE", () -> claim(player, 2, id()));
        assertEquals(6, notices.changesFor(player.roleId()));
    }

    /** 两个线程用不同请求冲击同一个角色锁，只有一个回执和一次资产修改。 */
    @Test
    void concurrentClaimsDoNotGrantTwice() throws Exception {
        var player = player("local-1");
        pay(player, create(player, PRODUCT_6));
        var before = assets(player);
        long fragments = balance(player, MIAOLISI_FRAGMENT);
        long tickets = balance(player, 900202);
        var bothReady = new CyclicBarrier(2);
        String firstRequest = id();
        String secondRequest = id();
        try (var workers = Executors.newFixedThreadPool(2)) {
            var first = workers.submit(() -> compete(player, firstRequest, bothReady));
            var second = workers.submit(() -> compete(player, secondRequest, bothReady));
            var outcomes = List.of(first.get(10, TimeUnit.SECONDS), second.get(10, TimeUnit.SECONDS));
            var receipts = outcomes.stream().map(ClaimOutcome::receipt).filter(java.util.Objects::nonNull).toList();
            assertEquals(1, receipts.size());
            assertEquals(List.of("FIRST_RECHARGE_NOTHING_CLAIMABLE"), outcomes.stream().map(ClaimOutcome::rejection)
                    .filter(java.util.Objects::nonNull).toList());
            assertEquals(before.revision() + 1, receipts.getFirst().assetRevision());
            assertEquals(List.of(receipts.getFirst().rewardNotice()), notices.forReceipt(receipts.getFirst().receiptId()));
        }
        assertEquals(before.revision() + 1, assets(player).revision());
        assertEquals(fragments + 50, balance(player, MIAOLISI_FRAGMENT));
        assertEquals(tickets + 1, balance(player, 900202));
        assertEquals(1, number("SELECT COUNT(*) FROM first_recharge_claim WHERE role_id=?", player.roleId()));
        assertEquals(1, number("SELECT COUNT(*) FROM first_recharge_claim_receipt WHERE role_id=?", player.roleId()));
    }

    /** 在第二档登记时注入数据库故障，首档、钻石、累充、首购和发货一同回滚，之后按原单补全。 */
    @Test
    void qualificationFailureRollsBackFulfillmentAndSyncRepairsPaidOrder() {
        var player = player("local-1");
        var order = create(player, PRODUCT_68);
        var before = assets(player);
        jdbc.execute("ALTER TABLE first_recharge_tier_progress ADD CONSTRAINT test_block_second_tier "
                + "CHECK (tier_id <> 2 OR role_id <> '" + player.roleId() + "')");
        try {
            assertThrows(DataIntegrityViolationException.class, () -> pay(player, order));
            assertEquals("PAID", jdbc.queryForObject("SELECT status FROM payment_order WHERE order_id=?",
                    String.class, order.orderId()));
            assertNull(jdbc.queryForObject("SELECT receipt_id FROM payment_order WHERE order_id=?",
                    String.class, order.orderId()));
            assertEquals(0, number("SELECT COUNT(*) FROM first_recharge_tier_progress WHERE role_id=?", player.roleId()));
            assertEquals(0, number("SELECT COUNT(*) FROM payment_product_history WHERE role_id=?", player.roleId()));
            assertEquals(before, assets(player));
            assertEquals(0, notices.changesFor(player.roleId()));
        } finally {
            jdbc.execute("ALTER TABLE first_recharge_tier_progress DROP CONSTRAINT test_block_second_tier");
        }

        var synced = orders.syncOrders(player.serverId(), player.roleId(), order.orderId(), 1, null);
        var recovered = synced.orders().getFirst();
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, recovered.status());
        assertEquals(List.of(recovered.receipt()), synced.receipts());
        assertEquals(new Assets(before.diamonds() + 1360, 6800, before.goddessVip(), before.revision() + 1), assets(player));
        assertEquals(new Qualification(LocalDate.parse("2030-05-20"), order.orderId(), "ORDER_FULFILLMENT"),
                qualification(player, 1));
        assertEquals(qualification(player, 1), qualification(player, 2));
        assertEquals(1, notices.changesFor(player.roleId()));
    }

    /** 旧号优先折算可证订单的区服日期，手工累充只补录一次且重查不漂移。 */
    @Test
    void backfillsFirstCrossingOrderAndKeepsFallbackDate() {
        var historical = player("local-1");
        var first = pay(historical, create(historical, PRODUCT_6));
        var repeat = pay(historical, create(historical, PRODUCT_6));
        var secondTier = pay(historical, create(historical, PRODUCT_68));
        jdbc.update("DELETE FROM first_recharge_tier_progress WHERE role_id=?", historical.roleId());
        setHistoricalFulfillment(first, "2030-05-14T16:00:00Z");
        setHistoricalFulfillment(repeat, "2030-05-14T15:59:59Z");
        setHistoricalFulfillment(secondTier, "2030-05-16T16:00:00Z");
        var historicalAssets = assets(historical);
        var state = status(historical);
        var firstDate = new Qualification(LocalDate.parse("2030-05-15"), first.orderId(), "ORDER_BACKFILL");
        var secondDate = new Qualification(LocalDate.parse("2030-05-17"), secondTier.orderId(), "ORDER_BACKFILL");
        assertEquals(firstDate, qualification(historical, 1));
        assertEquals(secondDate, qualification(historical, 2));
        assertStatuses(state, 1, DayStatus.CLAIMABLE, DayStatus.CLAIMABLE, DayStatus.CLAIMABLE);
        assertEquals(historicalAssets, assets(historical));
        assertGrant(historical, 2, id(), List.of(1, 2, 3),
                Map.of(1001011, 1L, 1003011, 1L, 1002011, 1L, 1004011, 1L, 900601, 3L));

        var manual = player("local-1");
        jdbc.update("UPDATE game_role SET total_recharge=600 WHERE id=?", manual.roleId());
        assertStatuses(status(manual), 1, DayStatus.CLAIMABLE, DayStatus.LOCKED, DayStatus.LOCKED);
        var fallback = new Qualification(LocalDate.parse("2030-05-20"), null, "FALLBACK_TODAY");
        assertEquals(fallback, qualification(manual, 1));
        clock.moveTo("2030-05-22T16:00:00Z");
        assertStatuses(status(manual), 1, DayStatus.CLAIMABLE, DayStatus.CLAIMABLE, DayStatus.CLAIMABLE);
        assertEquals(fallback, qualification(manual, 1));
        assertEquals(firstDate, qualification(historical, 1));
        assertEquals(secondDate, qualification(historical, 2));
    }

    /** 已成功的请求标识仅在原服原角色内重放，其他身份不能领取其奖励。 */
    @Test
    void firstRechargeUsesAuthenticatedRoleAndServer() {
        var owner = player("local-1");
        var other = player("local-1");
        var localTwo = player("local-2");
        var wrongWorld = new Player(localTwo.serverId(), owner.roleId());
        pay(owner, create(owner, PRODUCT_6));
        String request = id();
        var granted = claim(owner, 1, request);
        rejected("UNAUTHENTICATED", () -> status(wrongWorld));
        rejected("UNAUTHENTICATED", () -> claim(wrongWorld, 1, request));
        for (var caller : List.of(other, localTwo)) {
            assertFalse(status(caller).tiers().getFirst().qualified());
            rejected("FIRST_RECHARGE_NOT_QUALIFIED", () -> claim(caller, 1, request));
            assertEquals(0, number("SELECT COUNT(*) FROM first_recharge_claim_receipt WHERE role_id=?", caller.roleId()));
        }
        assertEquals(granted, claim(owner, 1, request));
    }

    /** 同时核对展示回执、持久背包增量与角色版本。装备奖励和材料都由普通背包堆叠保存。 */
    private FirstRechargeService.Receipt assertGrant(Player player, int tier, String requestId, List<Integer> days,
            Map<Integer, Long> expected) {
        var before = assets(player);
        var balances = expected.keySet().stream().collect(Collectors.toMap(itemId -> itemId, itemId -> balance(player, itemId)));
        var receipt = claim(player, tier, requestId);
        assertEquals(requestId, receipt.requestId());
        assertEquals(player.serverId(), receipt.serverId());
        assertEquals(player.roleId(), receipt.roleId());
        assertEquals(tier, receipt.tierId());
        assertEquals(days, receipt.claimedDays());
        assertEquals(before.revision() + 1, receipt.assetRevision());
        var notice = receipt.rewardNotice();
        assertEquals(receipt.receiptId(), notice.receiptId());
        assertEquals(requestId, notice.requestId());
        assertEquals(receipt.assetRevision(), notice.assetRevision());
        assertEquals(RewardFeedbackService.Mode.POPUP, notice.mode());
        assertEquals(expected, notice.items().stream().collect(Collectors.toMap(RewardFeedbackService.Item::itemId,
                RewardFeedbackService.Item::credited)));
        assertEquals(List.of(notice), notices.forReceipt(receipt.receiptId()));
        assertEquals(new Assets(before.diamonds(), before.totalRecharge(), before.goddessVip(), before.revision() + 1),
                assets(player));
        expected.forEach((itemId, quantity) -> assertEquals(balances.get(itemId) + quantity, balance(player, itemId)));
        return receipt;
    }

    private ClaimOutcome compete(Player player, String request, CyclicBarrier bothReady) throws Exception {
        bothReady.await(5, TimeUnit.SECONDS);
        try {
            return new ClaimOutcome(claim(player, 1, request), null);
        } catch (ResponseStatusException error) {
            return new ClaimOutcome(null, error.getReason());
        }
    }

    private void setHistoricalFulfillment(CommerceOrders.OrderData order, String time) {
        jdbc.update("UPDATE payment_order SET fulfilled_at=? WHERE order_id=?", millis(time), order.orderId());
    }

    private static void assertStatuses(FirstRechargeService.State state, int tier, DayStatus... statuses) {
        assertEquals(List.of(statuses), state.tiers().get(tier - 1).days().stream()
                .map(FirstRechargeService.DayState::status).toList());
    }

    private Player player(String serverId) {
        var role = login.login("first_recharge_" + id().substring(0, 12), serverId).role();
        return new Player(role.serverId(), role.id());
    }

    private FirstRechargeService.State status(Player player) {
        return firstRecharge.status(player.serverId(), player.roleId());
    }

    private FirstRechargeService.Receipt claim(Player player, int tier, String request) {
        return firstRecharge.claim(player.serverId(), player.roleId(), tier, request);
    }

    private CommerceOrders.OrderData create(Player player, String product) {
        String version = orders.catalog(player.serverId(), player.roleId(), false).catalogVersion();
        return orders.createOrder(player.serverId(), player.roleId(), product, version, id(), false);
    }

    private CommerceOrders.OrderData pay(Player player, CommerceOrders.OrderData order) {
        return orders.applyVerifiedPayment(player.serverId(), player.roleId(), order.orderId(),
                (expected, proof) -> new PaymentVerifier.VerifiedPayment(expected.orderId(), expected.channelScope(),
                        expected.channelSku(), expected.currency(), expected.priceMinor(), PaymentVerifier.PaymentOutcome.PAID,
                        ((PaidProof) proof).reference(), clock.millis()), new PaidProof(id()));
    }

    private Assets assets(Player player) {
        return jdbc.queryForObject("SELECT diamonds,total_recharge,goddess_vip,state_revision FROM game_role WHERE id=?",
                (row, index) -> new Assets(row.getLong(1), row.getLong(2), row.getInt(3), row.getLong(4)), player.roleId());
    }

    private Qualification qualification(Player player, int tier) {
        return jdbc.queryForObject("""
                SELECT qualified_on,qualified_order_id,qualification_source FROM first_recharge_tier_progress
                WHERE server_id=? AND role_id=? AND tier_id=?
                """, (row, index) -> new Qualification(row.getObject(1, LocalDate.class), row.getString(2), row.getString(3)),
                player.serverId(), player.roleId(), tier);
    }

    private long balance(Player player, int itemId) {
        return number("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=?", player.roleId(), itemId);
    }

    private long number(String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }

    private static void rejected(String reason, Runnable action) {
        assertEquals(reason, assertThrows(ResponseStatusException.class, action::run).getReason());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private static long millis(String instant) {
        return Instant.parse(instant).toEpochMilli();
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class Probes {
        @Bean @Primary
        FixedGameClock firstRechargeTestClock() {
            return new FixedGameClock();
        }

        @Bean
        Notices firstRechargeRewardNotices() {
            return new Notices();
        }
    }

    static class FixedGameClock extends GameClock {
        private volatile Instant time = Instant.parse("2030-05-20T15:59:59Z");

        FixedGameClock() {
            super("Asia/Shanghai");
        }

        void moveTo(String instant) {
            time = Instant.parse(instant);
        }

        @Override
        public Instant instant() {
            return time;
        }
    }

    static class Notices {
        private final List<RewardFeedbackService.Notice> received = new CopyOnWriteArrayList<>();
        private final List<String> changedRoles = new CopyOnWriteArrayList<>();

        @EventListener
        public void onCommitted(RewardFeedbackService.Committed event) {
            received.add(event.notice());
        }

        @TransactionalEventListener
        public void onChanged(FirstRechargeService.Changed event) {
            changedRoles.add(event.roleId());
        }

        List<RewardFeedbackService.Notice> forReceipt(String receiptId) {
            return received.stream().filter(notice -> notice.receiptId().equals(receiptId)).toList();
        }

        long changesFor(String roleId) {
            return changedRoles.stream().filter(roleId::equals).count();
        }
    }
}
