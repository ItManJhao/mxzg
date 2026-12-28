/** 在独立 H2 验证永久皮肤店双门槛、限购并集、沙盒订单互斥、真实到账及重放。 */
package com.funsgamex.mxzg.commerce;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.CommerceOrders.OrderData;
import com.funsgamex.mxzg.commerce.CommerceOrders.OrderStatus;
import com.funsgamex.mxzg.commerce.PaymentVerifier.PaymentOutcome;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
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
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:fashion_shop;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
    "spring.datasource.username=sa", "spring.datasource.password=",
    "mxzg.commerce.sandbox.enabled=true", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
@RecordApplicationEvents
class FashionShopServiceTest {
    private static final String SERVER = "local-1";
    private static final int OCEAN = 30201211;
    private static final int FESTIVAL = 30305001;
    private static final long DAY_EIGHT = Instant.parse("2026-12-07T16:00:00Z").getEpochSecond();
    @Autowired private DevelopmentLoginService login;
    @Autowired private GameClock clock;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private CommerceOrders orders;
    @Autowired private FashionShopService shop;
    @Autowired private SandboxPaymentVerifier verifier;
    @Autowired private ApplicationEvents events;
    private String role;
    private String version;

    /** 上海 12 月 1 日晚间开服，12 月 8 日零点即第八天，无须满七个 24 小时。 */
    @BeforeEach
    void setUp() {
        clock.setEpochSeconds(DAY_EIGHT + 300);
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?",
                Instant.parse("2026-12-01T15:50:00Z").getEpochSecond(), SERVER);
        role = login.login("skin_" + id().substring(0, 12), SERVER).role().id();
        jdbc.update("UPDATE game_role SET role_level=24,diamonds=10 WHERE id=?", role);
        version = orders.catalog(SERVER, role, true).catalogVersion();
    }

    @AfterEach
    void resetClock() {
        clock.reset();
    }

    /** 三个拒绝原因必须与查询一致，失败不留预占和订单记录。 */
    @Test
    void gateCodesMatchOrderAndStateAtShanghaiMidnight() {
        clock.setEpochSeconds(DAY_EIGHT - 300);
        assertGate(23, 7, "HERO_FASHION_SHOP_LEVEL_AND_DAY");
        assertGate(24, 7, "HERO_FASHION_SHOP_DAY");
        clock.setEpochSeconds(DAY_EIGHT);
        assertGate(23, 8, "HERO_FASHION_SHOP_LEVEL");
        assertEquals(0, count("SELECT COUNT(*) FROM game_hero_fashion_purchase WHERE role_id=?"));
        assertEquals(0, count("SELECT COUNT(*) FROM payment_order WHERE role_id=?"));
        jdbc.update("UPDATE game_role SET role_level=24 WHERE id=?", role);
        var state = shop.status(role);
        assertTrue(state.open() && state.sandboxEnabled());
        assertEquals("", state.reason());
        assertEquals(List.of(), state.blockedFashionIds());
        assertEquals(8, state.serverDay());
        rejects("COMMERCE_PRODUCT_UNAVAILABLE", () -> orders.createOrder(SERVER, role, "3303", version, id(), false));
        for (String sku : List.of("3301", "3302", "3304", "3305", "3306", "3307")) {
            rejects("COMMERCE_PRODUCT_UNAVAILABLE", () -> create(sku, id()));
        }
        assertEquals(OrderStatus.PENDING, create("3303", id()).status());
        jdbc.update("UPDATE game_server SET opened_at_seconds=NULL WHERE id=?", SERVER);
        assertGate(24, 0, "HERO_FASHION_SHOP_DAY");
    }

    /** 仅永久券正库存或永久权益拦截，过期、体验期与余额为零的旧库存不拦截。 */
    @Test
    void ownershipAndPositiveInventoryBlockOnlyTheMatchingOffer() {
        jdbc.update("INSERT INTO game_inventory(role_id,instance_id,item_id,quantity) VALUES (?,?,906231,1)",
                role, id());
        assertEquals(List.of(OCEAN), shop.status(role).blockedFashionIds());
        rejects("HERO_FASHION_SHOP_LIMIT", () -> create("3303", id()));
        jdbc.update("UPDATE game_inventory SET quantity=0 WHERE role_id=? AND item_id=906231", role);
        jdbc.update("""
                INSERT INTO game_hero_fashion(role_id,fashion_id,template_id,level,end_time_seconds)
                VALUES (?,30201211,10205021,0,0),(?,30305001,10305007,0,?)
                """, role, role, DAY_EIGHT + 3600);
        assertEquals(List.of(OCEAN), shop.status(role).blockedFashionIds());
        rejects("HERO_FASHION_SHOP_LIMIT", () -> create("3303", id()));
        jdbc.update("UPDATE game_hero_fashion SET end_time_seconds=1 WHERE role_id=? AND fashion_id=?", role, OCEAN);
        assertEquals(List.of(), shop.status(role).blockedFashionIds());
        assertEquals(OrderStatus.PENDING, create("3308", id()).status());
        assertEquals(List.of(FESTIVAL), shop.status(role).blockedFashionIds());
        assertEquals(OrderStatus.PENDING, create("3303", id()).status());
    }

    /** 两个请求同刻竞争，只能命中一行；取消或验付失败后都能另开新单。 */
    @Test
    void onlyOneReservationAndTerminalFailuresReleaseTheirOwnOrder() throws Exception {
        var barrier = new CyclicBarrier(2);
        OrderData winner;
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> race(barrier));
            var second = pool.submit(() -> race(barrier));
            var a = first.get(20, TimeUnit.SECONDS);
            var b = second.get(20, TimeUnit.SECONDS);
            assertTrue((a == null) != (b == null));
            winner = a == null ? b : a;
        }
        assertEquals(1, count("SELECT COUNT(*) FROM payment_order WHERE role_id=?"));
        assertEquals(OrderStatus.CANCELLED, confirm(winner, PaymentOutcome.CANCELLED).status());
        String request = id();
        var next = create("3303", request);
        assertEquals(next, create("3303", request));
        rejects("COMMERCE_REQUEST_CONFLICT", () -> create("3308", request));
        confirm(winner, PaymentOutcome.CANCELLED);
        assertEquals(List.of(OCEAN), shop.status(role).blockedFashionIds());
        assertEquals(OrderStatus.FAILED, confirm(next, PaymentOutcome.FAILED).status());
        assertTrue(shop.status(role).blockedFashionIds().isEmpty());
        assertEquals(OrderStatus.PENDING, create("3303", id()).status());
    }

    /** 两档各一次，赠钻和未使用永久券走同一版本与奖窗，消耗持有券后仍永久限购。 */
    @Test
    void bothSandboxProductsDeliverTicketAndBonusExactlyOnce() {
        for (String sku : List.of("3303", "3308")) {
            int item = sku.equals("3303") ? 906231 : 906211;
            String request = id();
            var order = create(sku, request);
            assertEquals("HERO_FASHION", order.category());
            assertEquals("CNY", order.currency());
            assertEquals(4999, order.priceMinor());
            assertEquals(2880, order.baseDiamonds());
            assertEquals(0, order.firstBonusDiamonds());
            assertEquals("sandbox", order.channelScope());
            assertEquals(sku, order.channelSku());
            long before = count("SELECT state_revision FROM game_role WHERE id=?");
            long wallet = count("SELECT diamonds FROM game_role WHERE id=?");
            events.clear();
            var paid = confirm(order, PaymentOutcome.PAID);
            assertEquals(OrderStatus.FULFILLED, paid.status());
            assertEquals(wallet + 2880, count("SELECT diamonds FROM game_role WHERE id=?"));
            assertEquals(before + 1, paid.receipt().assetRevision());
            var notice = paid.receipt().notice();
            assertEquals(RewardFeedbackService.Mode.POPUP, notice.mode());
            assertEquals(List.of(new RewardFeedbackService.Item(900002, 2880),
                    new RewardFeedbackService.Item(item, 1)), notice.items());
            assertEquals(paid, confirm(order, PaymentOutcome.PAID));
            assertEquals(paid, create(sku, request));
            assertEquals(paid, sync(order));
            assertEquals(1, events.stream(AssetSyncService.Changed.class).count());
            assertEquals(1, events.stream(RewardFeedbackService.Committed.class).count());
            assertEquals(1, jdbc.update("UPDATE game_inventory SET quantity=0 WHERE role_id=? AND item_id=? AND quantity=1",
                    role, item));
            rejects("HERO_FASHION_SHOP_LIMIT", () -> create(sku, id()));
        }
        assertEquals(2, shop.status(role).blockedFashionIds().size());
        assertEquals(9998, count("SELECT total_recharge FROM game_role WHERE id=?"));
    }

    /** 赠钻超限时整笔发货回滚，PAID 占位保留，补单沿原订单只发一次。 */
    @Test
    void walletOverflowRollsBackTicketAndPaidOrderCanRecover() {
        var pending = create("3303", id());
        jdbc.update("UPDATE game_role SET diamonds=? WHERE id=?", CommerceCatalog.MAX_WIRE_INTEGER, role);
        rejects("COMMERCE_ASSET_OVERFLOW", () -> confirm(pending, PaymentOutcome.PAID));
        assertEquals(0, count("SELECT COUNT(*) FROM game_inventory WHERE role_id=? AND item_id=906231"));
        assertEquals(1, count("SELECT COUNT(*) FROM game_hero_fashion_purchase WHERE role_id=? AND fulfilled_at IS NULL"));
        rejects("HERO_FASHION_SHOP_LIMIT", () -> create("3303", id()));
        jdbc.update("UPDATE game_role SET diamonds=0 WHERE id=?", role);
        var recovered = sync(pending);
        assertEquals(OrderStatus.FULFILLED, recovered.status());
        assertEquals(recovered, sync(pending));
        assertEquals(2880, count("SELECT diamonds FROM game_role WHERE id=?"));
        assertEquals(1, count("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=906231"));
    }

    private OrderData race(CyclicBarrier barrier) throws Exception {
        barrier.await(10, TimeUnit.SECONDS);
        try {
            return create("3303", id());
        } catch (CommerceOrders.Rejected rejection) {
            assertEquals("HERO_FASHION_SHOP_LIMIT", rejection.code());
            return null;
        }
    }

    private void assertGate(int level, int day, String reason) {
        jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, role);
        var current = shop.status(role);
        assertFalse(current.open());
        assertEquals(reason, current.reason());
        assertEquals(day, current.serverDay());
        assertEquals(24, current.minimumLevel());
        assertEquals(8, current.minimumDay());
        rejects(reason, () -> create("3303", id()));
    }

    private OrderData create(String sku, String request) {
        return orders.createOrder(SERVER, role, sku, version, request, true);
    }

    private OrderData confirm(OrderData order, PaymentOutcome outcome) {
        return orders.applyVerifiedPayment(SERVER, role, order.orderId(), verifier,
                new SandboxPaymentVerifier.Proof(order.sandboxToken(), outcome));
    }

    private OrderData sync(OrderData order) {
        return orders.syncOrders(SERVER, role, order.orderId(), 1, null).orders().getFirst();
    }

    private long count(String sql) {
        return jdbc.queryForObject(sql, Long.class, role);
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private static void rejects(String code, Executable action) {
        assertEquals(code, assertThrows(CommerceOrders.Rejected.class, action).code());
    }
}
