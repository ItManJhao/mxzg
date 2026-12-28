/** 使用独立 H2、全量 Flyway 迁移和真实交易事务，验证订单、首购、发货与补单。 */
package com.funsgamex.mxzg.commerce;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.CommerceOrders.OrderData;
import com.funsgamex.mxzg.commerce.CommerceOrders.OrderStatus;
import com.funsgamex.mxzg.commerce.PaymentVerifier.ExpectedOrder;
import com.funsgamex.mxzg.commerce.PaymentVerifier.PaymentOutcome;
import com.funsgamex.mxzg.commerce.PaymentVerifier.PaymentProof;
import com.funsgamex.mxzg.commerce.PaymentVerifier.VerifiedPayment;
import com.funsgamex.mxzg.commerce.firstrecharge.FirstRechargeService;
import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryService;
import com.funsgamex.mxzg.commerce.retention.RetentionService;
import com.funsgamex.mxzg.commerce.fund.FundService;
import com.funsgamex.mxzg.commerce.heropass.HeroPassService;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardService;
import com.funsgamex.mxzg.commerce.packs.CommercePacksService;
import com.funsgamex.mxzg.commerce.triggergift.TriggerGiftService;
import com.funsgamex.mxzg.hero.HeroPrayerEntitlement;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.privilege.PrivilegeShopService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import java.nio.charset.StandardCharsets;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.BrokenBarrierException;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:commerce_orders;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=4000",
    "spring.datasource.username=sa", "spring.datasource.password=",
    "mxzg.commerce.sandbox.enabled=true", "mxzg.gm.enabled=false", "mxzg.main-chapter.challenge-limit=9"
})
@ActiveProfiles("local")
class CommerceOrdersTest {
    private static final String FIRST_TIER = "recharge_gem_1";
    private static final String SECOND_TIER = "recharge_gem_2";
    private static final String QUICK_BATTLE_GIFT = "privilege_gift_100200";
    private static final String ADVENTURE_EXPERIENCE_GIFT = "privilege_gift_100610";
    private static final String GOD_EQUIPMENT_GIFT = "privilege_gift_100210";

    @Autowired private CommerceOrders orders;
    @Autowired private DevelopmentLoginService login;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private SandboxPaymentSocketHandler sandbox;
    @Autowired private ObjectMapper mapper;
    @Autowired private RoleRepository roles;
    @Autowired private AssetSyncService assetSync;
    @Autowired private PlatformTransactionManager transactions;
    @Autowired private ApplicationEventPublisher events;
    @Autowired private CommerceCatalog catalog;
    @Autowired private FirstRechargeService firstRecharge;
    @Autowired private MonthCardService monthCards;
    @Autowired private PrivilegeShopService privilegeShop;
    @Autowired private CommercePacksService packs;
    @Autowired private TriggerGiftService triggerGifts;
    @Autowired private HeroPassService heroPass;
    @Autowired private HeroPrayerEntitlement heroPrayer;
    @Autowired private FashionShopService fashionShop;
    @Autowired private GameClock clock;
    @Autowired private RewardFeedbackService feedback;
    @Autowired private RewardReceiptPayloads payloads;

    private record Player(String serverId, String roleId) {}
    private record Assets(long diamonds, long totalRecharge, int goddessVip, long revision) {}
    private record VerifiedProof(PaymentOutcome outcome, String reference) implements PaymentProof {}

    /** 两渠道 Lv.1 可购。失败、取消只释放本单，成功只给祈愿与实付联动，不附赠钻石或神职经验。 */
    @Test
    void prayerReservationAndActivationUseOneCashOrder() {
        var player = player("local-1");
        var roleId = player.roleId();
        var before = assets(player);
        long clergy = inventoryQuantity(player, 900007);
        String product = "hero_prayer_30d";
        String version = catalogVersion(player);
        for (boolean sandboxEnabled : List.of(false, true)) {
            var products = orders.catalog(player.serverId(), roleId, sandboxEnabled).products();
            assertEquals(List.of(new CommerceOrders.ProductData(product, "HERO_PRAYER", "CNY",
                    3000, 0, 0, false, 3000, 1)), products.stream()
                    .filter(p -> p.category().equals(CommerceCatalog.HERO_PRAYER)).toList());
        }
        var standard = orders.createOrder(player.serverId(), roleId, product, version, id(), false);
        assertEquals("standard", standard.channelScope());
        assertEquals(product, standard.channelSku());
        assertNull(standard.sandboxToken());
        assertEquals(OrderStatus.FAILED, verify(player, standard, CommerceOrdersTest::verified,
                new VerifiedProof(PaymentOutcome.FAILED, null)).status());
        assertFalse(heroPrayer.orderPending(roleId));

        var cancelled = create(player, product);
        assertTrue(heroPrayer.orderPending(roleId));
        rejected("COMMERCE_PAYMENT_INVALID", () -> confirm(player, cancelled, "CANCELLED", "invalid_sandbox_token"));
        privilegeRejected("HERO_PRAYER_ORDER_PENDING", () -> create(player, product));
        confirm(player, cancelled, "CANCELLED", cancelled.sandboxToken());
        assertFalse(heroPrayer.orderPending(roleId));
        assertEquals(before, assets(player));

        var request = id();
        var order = create(player, product, version, request);
        assertEquals(product, order.channelSku());
        assertEquals(order, create(player, product, version, request));
        confirm(player, cancelled, "CANCELLED", cancelled.sandboxToken());
        assertTrue(heroPrayer.orderPending(roleId));
        var result = confirm(player, order, "SUCCESS", order.sandboxToken());
        var fulfilled = sync(player, order);
        assertReceipt(fulfilled, 0, 0, before.totalRecharge() + 3000, before.revision() + 1);
        assertEquals(CommerceCatalog.HERO_PRAYER, fulfilled.receipt().category());
        assertFalse(heroPrayer.orderPending(roleId));
        long end = fulfilled.fulfilledAt() / 1000 + 30 * 86400L;
        assertEquals(end, heroPrayer.activeUntil(roleId, end));
        assertEquals(0, heroPrayer.activeUntil(roleId, end + 1));
        assertEquals(order.orderId(), jdbc.queryForObject(
                "SELECT source_order_id FROM game_hero_prayer WHERE role_id=?", String.class, roleId));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_privilege_gift WHERE role_id=?", Integer.class, roleId));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM first_recharge_tier_progress WHERE qualified_order_id=?",
                Integer.class, order.orderId()));
        assertTrue(monthCards.getStatus(player.serverId(), roleId).cards().getFirst().active());
        privilegeRejected("HERO_PRAYER_ALREADY_ACTIVE", () -> create(player, product));
        assertEquals(result, confirm(player, order, "SUCCESS", order.sandboxToken()));
        assertEquals(fulfilled, create(player, product, version, request));
        assertEquals(end, heroPrayer.activeUntil(roleId, end));
        assertEquals(clergy, inventoryQuantity(player, 900007));
        assertEquals(new Assets(before.diamonds(), before.totalRecharge() + 3000, before.goddessVip(),
                before.revision() + 1), assets(player));
    }

    /** 预占后履约前已有有效权益时拒绝延长。只有当旧权益过期才可从 PAID 恢复一次。 */
    @Test
    void paidPrayerCannotExtendAnExistingEntitlement() {
        var player = player("local-1");
        var order = create(player, "hero_prayer_30d");
        var before = assets(player);
        long end = clock.epochSeconds() + 60;
        jdbc.update("UPDATE game_hero_prayer SET ends_at_seconds=? WHERE role_id=?", end, player.roleId());
        privilegeRejected("HERO_PRAYER_ALREADY_ACTIVE", () -> pay(player, order));
        assertEquals(end, heroPrayer.activeUntil(player.roleId(), end));
        assertEquals(before, assets(player));
        assertFalse(heroPrayer.orderPending(player.roleId()));
        jdbc.update("UPDATE game_hero_prayer SET ends_at_seconds=? WHERE role_id=?", clock.epochSeconds() - 1, player.roleId());
        privilegeRejected("HERO_PRAYER_ORDER_PENDING", () -> create(player, "hero_prayer_30d"));
        var recovered = sync(player, order);
        assertReceipt(recovered, 0, 0, before.totalRecharge() + 3000, before.revision() + 1);
        assertEquals(recovered, sync(player, order));
        assertEquals(recovered.fulfilledAt() / 1000 + 30 * 86400L, heroPrayer.activeUntil(player.roleId(), end));
    }

    /** 各价格档使用最小货币单位，Lv.1 即可购买，同档首购只赠一次。 */
    @Test
    void exposesAllTiersAndGrantsFirstBonusOnce() {
        var player = player("local-1");
        jdbc.update("UPDATE game_role SET role_level=1,goddess_vip=3 WHERE id=?", player.roleId());
        var before = assets(player);
        var catalog = orders.catalog(player.serverId(), player.roleId(), true);
        var tiers = catalog.products().stream().filter(product -> product.category().equals("RECHARGE_DIAMOND")).toList();
        assertEquals(List.of(600L, 1800L, 3000L, 6800L, 12800L, 32800L, 64800L),
                tiers.stream().map(CommerceOrders.ProductData::priceMinor).toList());
        for (int index = 0; index < tiers.size(); index++) {
            var tier = tiers.get(index);
            assertEquals("recharge_gem_" + (index + 1), tier.productId());
            assertEquals("CNY", tier.currency());
            assertEquals(tier.priceMinor() / 10, tier.baseDiamonds());
            assertEquals(tier.baseDiamonds(), tier.firstBonusDiamonds());
            assertEquals(tier.priceMinor(), tier.rechargeCredit());
            assertEquals(1, tier.minLevel());
            assertTrue(tier.firstBonusAvailable());
        }
        assertEquals(before.totalRecharge(), catalog.totalRecharge());

        var first = pay(player, create(player, FIRST_TIER));
        assertReceipt(first, 60, 60, before.totalRecharge() + 600, before.revision() + 1);
        assertEquals(new Assets(before.diamonds() + 120, before.totalRecharge() + 600, 3, before.revision() + 1),
                assets(player));
        var refreshed = orders.catalog(player.serverId(), player.roleId(), true).products();
        assertFalse(refreshed.getFirst().firstBonusAvailable());
        assertTrue(refreshed.get(1).firstBonusAvailable());

        var repeat = pay(player, create(player, FIRST_TIER));
        assertReceipt(repeat, 60, 0, before.totalRecharge() + 1200, before.revision() + 2);
        assertEquals(new Assets(before.diamonds() + 180, before.totalRecharge() + 1200, 3, before.revision() + 2),
                assets(player));
    }

    /** 现金特权按等级和白名单售卖，预占只随验单成功的失败或取消状态释放。 */
    @Test
    void cashPrivilegeReservationRequiresVerifiedTerminalOutcome() {
        var player = player("local-1");
        jdbc.update("UPDATE game_role SET role_level=1 WHERE id=?", player.roleId());
        var products = orders.catalog(player.serverId(), player.roleId(), true).products();
        assertEquals(List.of(ADVENTURE_EXPERIENCE_GIFT), products.stream()
                .filter(product -> product.category().equals(CommerceCatalog.PRIVILEGE_GIFT))
                .map(CommerceOrders.ProductData::productId).toList());
        rejected("COMMERCE_PRODUCT_UNAVAILABLE", () -> create(player, QUICK_BATTLE_GIFT));
        rejected("COMMERCE_PRODUCT_UNAVAILABLE", () -> create(player, GOD_EQUIPMENT_GIFT));
        rejected("COMMERCE_PRODUCT_UNAVAILABLE", () -> create(player, "privilege_gift_100700"));
        jdbc.update("UPDATE game_role SET role_level=20 WHERE id=?", player.roleId());
        var version = catalogVersion(player);
        var request = id();
        var pending = create(player, QUICK_BATTLE_GIFT, version, request);
        assertEquals(pending, create(player, QUICK_BATTLE_GIFT, version, request));
        rejected("COMMERCE_PAYMENT_INVALID", () -> confirm(player, pending, "CANCELLED", "invalid_sandbox_token"));
        privilegeRejected("PRIVILEGE_PAYMENT_PENDING", () -> create(player, QUICK_BATTLE_GIFT));
        assertEquals(OrderStatus.PENDING, sync(player, pending).status());

        confirm(player, pending, "FAILED", pending.sandboxToken());
        var replacement = create(player, QUICK_BATTLE_GIFT);
        assertNotEquals(pending.orderId(), replacement.orderId());
        confirm(player, replacement, "CANCELLED", replacement.sandboxToken());
        var before = assets(player);
        long tickets = inventoryQuantity(player, 900202);
        long stones = inventoryQuantity(player, 900102);
        var fulfilled = pay(player, create(player, QUICK_BATTLE_GIFT));
        assertReceipt(fulfilled, 680, 0, before.totalRecharge() + 6800, before.revision() + 1);
        assertEquals(RewardFeedbackService.Mode.SILENT, fulfilled.receipt().notice().mode());
        assertEquals(tickets + 10, inventoryQuantity(player, 900202));
        assertEquals(stones + 500, inventoryQuantity(player, 900102));
        assertEquals(OrderStatus.FAILED, create(player, QUICK_BATTLE_GIFT, version, request).status());
        privilegeRejected("PRIVILEGE_ALREADY_OWNED", () -> create(player, QUICK_BATTLE_GIFT));
    }

    /** 80 级可购，真实验付重放不重复发钻，第二槽续开只认持有记录，库存凭证不延时。 */
    @Test
    void dragonPrivilegePaysOnceAndRenewsForExactlySevenDays() {
        var player = player("local-1");
        String role = player.roleId();
        String gift = "privilege_gift_100900";
        jdbc.update("UPDATE game_role SET role_level=79 WHERE id=?", role);
        rejected("COMMERCE_PRODUCT_UNAVAILABLE", () -> create(player, gift));
        jdbc.update("UPDATE game_role SET role_level=80 WHERE id=?", role);
        var before = assets(player);
        long token = inventoryQuantity(player, 906108);
        long remains = inventoryQuantity(player, 902023);
        long speed = inventoryQuantity(player, 902013);
        var request = id();
        var version = catalogVersion(player);
        var pending = create(player, gift, version, request);
        privilegeRejected("PRIVILEGE_PAYMENT_PENDING", () -> create(player, gift));
        var proof = new VerifiedProof(PaymentOutcome.PAID, id());
        var paid = verify(player, pending, CommerceOrdersTest::verified, proof);
        assertReceipt(paid, 300, 0, before.totalRecharge() + 3000, before.revision() + 1);
        assertEquals(3000, paid.receipt().rechargeCredit());
        var notice = paid.receipt().notice();
        assertEquals(RewardFeedbackService.Mode.POPUP, notice.mode());
        assertEquals(paid.receipt().receiptId(), notice.receiptId());
        assertEquals(paid.receipt().assetRevision(), notice.assetRevision());
        assertEquals(List.of(new RewardFeedbackService.Item(900002, 300), new RewardFeedbackService.Item(902013, 1),
                new RewardFeedbackService.Item(902023, 2), new RewardFeedbackService.Item(906108, 1)),
                notice.items().stream().sorted(java.util.Comparator.comparingInt(RewardFeedbackService.Item::itemId)).toList());
        assertEquals(paid, verify(player, pending, CommerceOrdersTest::verified, proof));
        assertEquals(paid, create(player, gift, version, request));
        assertEquals(before.diamonds() + 300, assets(player).diamonds());
        assertEquals(before.totalRecharge() + 3000, assets(player).totalRecharge());
        assertEquals(before.revision() + 1, assets(player).revision());
        assertEquals(token + 1, inventoryQuantity(player, 906108));
        assertEquals(remains + 2, inventoryQuantity(player, 902023));
        assertEquals(speed + 1, inventoryQuantity(player, 902013));
        String periods = """
            SELECT ends_at_seconds - purchased_at_seconds FROM game_privilege_gift
            WHERE role_id=? AND gift_id=100900 AND active=1
            """;
        assertEquals(List.of(604800L), jdbc.queryForList(periods, Long.class, role));
        assertTrue(privilegeShop.status(player.serverId(), role).items().get(1).active());
        privilegeRejected("PRIVILEGE_ALREADY_OWNED", () -> create(player, gift));

        // 模拟第一期已满七日。保留库存凭证和失效持有行，验证续购创建独立周期。
        long now = clock.epochSeconds();
        jdbc.update("""
            UPDATE game_privilege_gift SET purchased_at_seconds=?,ends_at_seconds=?
            WHERE role_id=? AND gift_id=100900
            """, now - 604800, now, role);
        var expired = privilegeShop.status(player.serverId(), role).items().get(1);
        assertFalse(expired.active());
        assertTrue(expired.expired());
        assertTrue(expired.canBuy());
        var renewed = pay(player, create(player, gift));
        assertReceipt(renewed, 300, 0, before.totalRecharge() + 6000, before.revision() + 2);
        assertEquals(RewardFeedbackService.Mode.POPUP, renewed.receipt().notice().mode());
        assertNotEquals(notice.receiptId(), renewed.receipt().notice().receiptId());
        assertEquals(List.of(604800L, 604800L), jdbc.queryForList(periods, Long.class, role));
        assertEquals(token + 2, inventoryQuantity(player, 906108));
        assertEquals(before.diamonds() + 600, assets(player).diamonds());
    }

    /** 同角色对同档特权并发创建新单，仅一个事务持久化订单和预占。 */
    @Test
    void concurrentCashPrivilegeOrdersReserveOneOrder() throws Exception {
        var player = player("local-1");
        var version = catalogVersion(player);
        var bothOrdering = new CyclicBarrier(2);
        Callable<Boolean> placeOrder = () -> {
            await(bothOrdering);
            try {
                return create(player, ADVENTURE_EXPERIENCE_GIFT, version, id()).status() == OrderStatus.PENDING;
            } catch (SocketRejectedException rejection) {
                assertEquals("PRIVILEGE_PAYMENT_PENDING", rejection.code());
                return false;
            }
        };
        try (var workers = Executors.newFixedThreadPool(2)) {
            var one = workers.submit(placeOrder);
            var two = workers.submit(placeOrder);
            assertNotEquals(one.get(10, TimeUnit.SECONDS), two.get(10, TimeUnit.SECONDS));
        }
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM payment_order WHERE role_id=?", Integer.class,
                player.roleId()));
    }

    /** 冒险特权发钻和永久权益各一次，实付联动首充与双月卡。 */
    @Test
    void cashPrivilegeFulfillmentCreditsCommerceAndReplaysOriginalReceipt() {
        var player = player("local-1");
        var before = assets(player);
        long tickets = inventoryQuantity(player, 900202);
        long summonItems = inventoryQuantity(player, 900702);
        var version = catalogVersion(player);
        var request = id();
        var pending = create(player, ADVENTURE_EXPERIENCE_GIFT, version, request);
        var proof = new VerifiedProof(PaymentOutcome.PAID, id());
        var fulfilled = verify(player, pending, CommerceOrdersTest::verified, proof);
        assertReceipt(fulfilled, 300, 0, before.totalRecharge() + 3000, before.revision() + 1);
        assertEquals(CommerceCatalog.PRIVILEGE_GIFT, fulfilled.receipt().category());
        assertEquals(3000, fulfilled.receipt().rechargeCredit());
        assertEquals(new Assets(before.diamonds() + 300, before.totalRecharge() + 3000, before.goddessVip(),
                before.revision() + 1), assets(player));
        assertEquals(tickets + 3, inventoryQuantity(player, 900202));
        assertEquals(summonItems + 1, inventoryQuantity(player, 900702));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_inventory WHERE role_id=? AND item_id BETWEEN 906101 AND 906109",
                Integer.class, player.roleId()));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM game_privilege_gift WHERE role_id=? AND gift_id=100610",
                Integer.class, player.roleId()));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM first_recharge_tier_progress WHERE qualified_order_id=?",
                Integer.class, fulfilled.orderId()));
        var cards = monthCards.getStatus(player.serverId(), player.roleId()).cards();
        assertEquals(List.of(3000L, 3000L), cards.stream().map(MonthCardService.CardState::cycleCredit).toList());
        assertTrue(cards.getFirst().active());
        assertFalse(cards.getLast().active());
        assertEquals(fulfilled, verify(player, pending, CommerceOrdersTest::verified, proof));
        assertEquals(fulfilled, create(player, ADVENTURE_EXPERIENCE_GIFT, version, request));
        privilegeRejected("PRIVILEGE_ALREADY_OWNED", () -> create(player, ADVENTURE_EXPERIENCE_GIFT));
    }

    /** 零钻神装特权回执写失败后保留 PAID 与预占，补单只更新权益和资产版本一次。 */
    @Test
    void zeroDiamondCashPrivilegeRecoversAfterFulfillmentRollback() {
        var player = player("local-1");
        jdbc.update("UPDATE game_role SET role_level=70 WHERE id=?", player.roleId());
        var pending = create(player, GOD_EQUIPMENT_GIFT);
        var before = assets(player);
        jdbc.execute("ALTER TABLE payment_order ADD CONSTRAINT test_block_privilege_fulfillment CHECK (status <> 'FULFILLED'"
                + " OR order_id <> '" + pending.orderId() + "')");
        try {
            assertThrows(DataIntegrityViolationException.class, () -> pay(player, pending));
            var cancelled = verify(player, pending, CommerceOrdersTest::verified, new VerifiedProof(PaymentOutcome.CANCELLED, null));
            assertEquals(OrderStatus.PAID, cancelled.status());
            assertNull(cancelled.receipt());
            privilegeRejected("PRIVILEGE_PAYMENT_PENDING", () -> create(player, GOD_EQUIPMENT_GIFT));
            assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_privilege_gift WHERE role_id=?",
                    Integer.class, player.roleId()));
            assertEquals(before, assets(player));
        } finally {
            jdbc.execute("ALTER TABLE payment_order DROP CONSTRAINT test_block_privilege_fulfillment");
        }
        var recovered = sync(player, pending);
        assertReceipt(recovered, 0, 0, before.totalRecharge() + 3000, before.revision() + 1);
        assertEquals(CommerceCatalog.PRIVILEGE_GIFT, recovered.receipt().category());
        assertEquals(recovered, sync(player, pending));
        assertEquals(new Assets(before.diamonds(), before.totalRecharge() + 3000, before.goddessVip(),
                before.revision() + 1), assets(player));
    }

    /** 同请求只创建一笔订单，重放优先核对原请求，未下单的过期报价不能使用。 */
    @Test
    void requestIdentityFreezesProductAndCatalogVersion() {
        var player = player("local-1");
        var requestId = id();
        var version = catalogVersion(player);
        var before = assets(player);
        var pending = create(player, FIRST_TIER, version, requestId);
        assertEquals(OrderStatus.PENDING, pending.status());
        assertNotNull(pending.sandboxToken());
        assertFalse(pending.sandboxToken().isBlank());
        assertEquals(pending, create(player, FIRST_TIER, version, requestId));
        rejected("COMMERCE_REQUEST_CONFLICT", () -> create(player, SECOND_TIER, version, requestId));
        rejected("COMMERCE_REQUEST_CONFLICT", () -> create(player, FIRST_TIER, version + "-old", requestId));
        rejected("COMMERCE_CATALOG_STALE", () -> create(player, FIRST_TIER, version + "-old", id()));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM payment_order WHERE role_id=?", Integer.class,
                player.roleId()));
        assertEquals(before, assets(player));
    }

    /** 任一冻结报价字段不一致时，同笔订单继续保持待支付且不写支付引用。 */
    @Test
    void rejectsMismatchedVerifiedOrderAndQuoteFields() {
        var player = player("local-1");
        var pending = create(player, FIRST_TIER);
        var before = assets(player);
        List<PaymentVerifier> mismatches = List.of(
                (expected, proof) -> verified(expected, proof, id(), expected.channelScope(), expected.channelSku(),
                        expected.currency(), expected.priceMinor()),
                (expected, proof) -> verified(expected, proof, expected.orderId(), "another-scope", expected.channelSku(),
                        expected.currency(), expected.priceMinor()),
                (expected, proof) -> verified(expected, proof, expected.orderId(), expected.channelScope(), "other-sku",
                        expected.currency(), expected.priceMinor()),
                (expected, proof) -> verified(expected, proof, expected.orderId(), expected.channelScope(), expected.channelSku(),
                        "JPY", expected.priceMinor()),
                (expected, proof) -> verified(expected, proof, expected.orderId(), expected.channelScope(), expected.channelSku(),
                        expected.currency(), expected.priceMinor() + 1));
        var paid = new VerifiedProof(PaymentOutcome.PAID, id());
        for (var mismatch : mismatches) {
            rejected("COMMERCE_PAYMENT_INVALID", () -> verify(player, pending, mismatch, paid));
        }
        assertEquals(OrderStatus.PENDING, sync(player, pending).status());
        assertNull(jdbc.queryForObject("SELECT provider_payment_ref FROM payment_order WHERE order_id=?", String.class,
                pending.orderId()));
        assertEquals(before, assets(player));
    }

    /** 相同支付引用正常重放原回执，跨订单且跨角色的重复支付引用由真实唯一键拒绝。 */
    @Test
    void paymentReferenceHasSingleOwningOrder() {
        var player = player("local-1");
        var other = player("local-1");
        var original = create(player, FIRST_TIER);
        var second = create(other, FIRST_TIER);
        var proof = new VerifiedProof(PaymentOutcome.PAID, id());
        var fulfilled = verify(player, original, CommerceOrdersTest::verified, proof);
        var originalAssets = assets(player);
        var otherAssets = assets(other);
        assertEquals(fulfilled, verify(player, original, CommerceOrdersTest::verified, proof));
        rejected("COMMERCE_PAYMENT_CONFLICT", () -> verify(other, second, CommerceOrdersTest::verified, proof));
        assertEquals(OrderStatus.PENDING, sync(other, second).status());
        assertEquals(originalAssets, assets(player));
        assertEquals(otherAssets, assets(other));
    }

    /** 两件商品共享渠道 SKU 和实付金额，冻结的订单仍准确区分商品与奖励。 */
    @Test
    void sharedChannelSkuDoesNotSelectFulfillmentProduct() {
        var priceTable = new CommerceCatalog(mapper, new ByteArrayResource("""
                {"catalogVersion":"shared-sku", "products":[
                  {"productId":"tier_a","category":"RECHARGE_DIAMOND","currency":"JPY","priceMinor":600,
                    "baseDiamonds":60,"firstBonusDiamonds":60,"rechargeCredit":600,"minLevel":1,
                    "channelSkus":[{"channelScope":"standard","channelSku":"same-tier"}]},
                  {"productId":"tier_b","category":"RECHARGE_DIAMOND","currency":"JPY","priceMinor":600,
                    "baseDiamonds":180,"firstBonusDiamonds":180,"rechargeCredit":900,"minLevel":1,
                    "channelSkus":[{"channelScope":"standard","channelSku":"same-tier"}]}
                ]}
                """.getBytes(StandardCharsets.UTF_8)));
        var checkout = newOrders(priceTable);
        var player = player("local-1");
        var before = assets(player);
        var a = checkout.createOrder(player.serverId(), player.roleId(), "tier_a", "shared-sku", id(), false);
        var b = checkout.createOrder(player.serverId(), player.roleId(), "tier_b", "shared-sku", id(), false);
        assertEquals(a.channelSku(), b.channelSku());
        assertEquals(a.priceMinor(), b.priceMinor());
        assertNull(a.sandboxToken());
        assertNull(b.sandboxToken());

        // 当前目录不含旧报价，履约只能从持久订单读取商品和奖励。
        var aDone = pay(player, a);
        var bDone = pay(player, b);
        assertReceipt(aDone, 60, 60, before.totalRecharge() + 600, before.revision() + 1);
        assertReceipt(bDone, 180, 180, before.totalRecharge() + 1500, before.revision() + 2);
        assertEquals("tier_a", aDone.receipt().productId());
        assertEquals("tier_b", bDone.receipt().productId());
        assertEquals(new Assets(before.diamonds() + 480, before.totalRecharge() + 1500, before.goddessVip(),
                before.revision() + 2), assets(player));
    }

    /** 两个独立线程在验付入口同步到达真实行锁，只能有一笔交易消耗同档首购资格。 */
    @Test
    void concurrentPaymentsCompeteForOneFirstPurchaseBonus() throws Exception {
        var player = player("local-1");
        var before = assets(player);
        var left = create(player, FIRST_TIER);
        var right = create(player, FIRST_TIER);
        var bothVerifying = new CyclicBarrier(2);
        PaymentVerifier verifier = (expected, proof) -> {
            assertFalse(TransactionSynchronizationManager.isActualTransactionActive());
            await(bothVerifying);
            return verified(expected, proof);
        };

        try (var workers = Executors.newFixedThreadPool(2)) {
            var one = workers.submit(() -> verify(player, left, verifier, new VerifiedProof(PaymentOutcome.PAID, id())));
            var two = workers.submit(() -> verify(player, right, verifier, new VerifiedProof(PaymentOutcome.PAID, id())));
            var receipts = List.of(one.get(10, TimeUnit.SECONDS).receipt(), two.get(10, TimeUnit.SECONDS).receipt());
            var byRevision = receipts.stream().sorted(Comparator.comparingLong(
                    CommerceOrders.ReceiptData::assetRevision)).toList();
            assertEquals(List.of(60L, 60L), byRevision.stream().map(CommerceOrders.ReceiptData::actualBaseDiamonds).toList());
            assertEquals(List.of(60L, 0L), byRevision.stream().map(CommerceOrders.ReceiptData::actualBonusDiamonds).toList());
            assertNotEquals(byRevision.getFirst().receiptId(), byRevision.getLast().receiptId());
            assertEquals(byRevision.getFirst().orderId(), jdbc.queryForObject("""
                    SELECT first_bonus_order_id FROM payment_product_history
                    WHERE server_id=? AND role_id=? AND product_id=?
                    """, String.class, player.serverId(), player.roleId(), FIRST_TIER));
        }

        assertEquals(2, jdbc.queryForObject("""
                SELECT fulfilled_count FROM payment_product_history WHERE server_id=? AND role_id=? AND product_id=?
                """, Integer.class, player.serverId(), player.roleId(), FIRST_TIER));
        assertEquals(new Assets(before.diamonds() + 180, before.totalRecharge() + 1200, before.goddessVip(),
                before.revision() + 2), assets(player));
    }

    /** 留存已验付引用；在最后一道回执写入故障时，钱包、累充、版本和首购记录一起回滚。 */
    @Test
    void syncRecoversPaidOrderAfterLateFulfillmentRollback() {
        var player = player("local-1");
        var payable = create(player, FIRST_TIER);
        var pending = create(player, SECOND_TIER);
        var before = assets(player);
        var reference = id();
        jdbc.execute("ALTER TABLE payment_order ADD CONSTRAINT test_block_fulfillment CHECK (status <> 'FULFILLED'"
                + " OR order_id <> '" + payable.orderId() + "')");
        try {
            assertThrows(DataIntegrityViolationException.class, () -> verify(player, payable,
                    CommerceOrdersTest::verified, new VerifiedProof(PaymentOutcome.PAID, reference)));
            assertEquals("PAID", jdbc.queryForObject("SELECT status FROM payment_order WHERE order_id=?", String.class,
                    payable.orderId()));
            assertArrayEquals(reference.getBytes(StandardCharsets.UTF_8), jdbc.queryForObject(
                    "SELECT provider_payment_ref FROM payment_order WHERE order_id=?", byte[].class, payable.orderId()));
            assertNull(jdbc.queryForObject("SELECT receipt_id FROM payment_order WHERE order_id=?", String.class,
                    payable.orderId()));
            assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM payment_product_history WHERE role_id=?",
                    Integer.class, player.roleId()));
            assertEquals(before, assets(player));
        } finally {
            jdbc.execute("ALTER TABLE payment_order DROP CONSTRAINT test_block_fulfillment");
        }

        var recoveredOrders = newOrders(catalog);
        var page = recoveredOrders.syncOrders(player.serverId(), player.roleId(), null, 1, null);
        assertEquals(1, page.orders().size());
        assertNotNull(page.nextCursor());
        assertFalse(page.nextCursor().isBlank());
        assertEquals(before.totalRecharge() + 600, page.totalRecharge());
        var next = recoveredOrders.syncOrders(player.serverId(), player.roleId(), null, 1, page.nextCursor());
        assertEquals(1, next.orders().size());
        assertNotEquals(page.orders().getFirst().orderId(), next.orders().getFirst().orderId());
        var recovered = sync(player, payable);
        assertReceipt(recovered, 60, 60, before.totalRecharge() + 600, before.revision() + 1);
        assertEquals(List.of(recovered.receipt()), Stream.concat(page.receipts().stream(),
                next.receipts().stream()).toList());
        assertEquals(recovered, sync(player, payable));
        assertEquals(OrderStatus.PENDING, sync(player, pending).status());
        assertEquals(new Assets(before.diamonds() + 120, before.totalRecharge() + 600, before.goddessVip(),
                before.revision() + 1), assets(player));
    }

    /** 累充越界时保留待发货，仍能查询该单、已完成的回执及订单列表。 */
    @Test
    void rechargeOverflowCannotPartiallyGrantAssets() {
        var player = player("local-1");
        var completed = pay(player, create(player, SECOND_TIER));
        var order = create(player, FIRST_TIER);
        jdbc.update("UPDATE game_role SET total_recharge=? WHERE id=?", 9_007_199_254_740_991L - 599, player.roleId());
        var before = assets(player);
        rejected("COMMERCE_ASSET_OVERFLOW", () -> pay(player, order));
        assertEquals("PAID", jdbc.queryForObject("SELECT status FROM payment_order WHERE order_id=?", String.class,
                order.orderId()));
        var waiting = sync(player, order);
        assertEquals(OrderStatus.PAID, waiting.status());
        assertNull(waiting.receipt());
        assertEquals(completed, sync(player, completed));
        var page = orders.syncOrders(player.serverId(), player.roleId(), null, 10, null);
        assertEquals(Set.of(waiting, completed), Set.copyOf(page.orders()));
        assertEquals(List.of(completed.receipt()), page.receipts());
        assertEquals(before.totalRecharge(), page.totalRecharge());
        assertEquals(before, assets(player));
    }

    /** 关闭沙盒后仍可按原请求重放历史订单，只交付公开订单数据。 */
    @Test
    void orderReplayWithoutSandboxBeanWithholdsPreviousToken() {
        var player = player("local-1");
        var version = catalogVersion(player);
        var request = id();
        var original = create(player, FIRST_TIER, version, request);
        assertNotNull(original.sandboxToken());

        var noSandbox = new DefaultListableBeanFactory().getBeanProvider(SandboxPaymentVerifier.class);
        var handler = new CommerceSocketHandler(orders, noSandbox);
        var context = new GameSocketContext("", player.roleId(), player.serverId(), id(), id(), null);
        var body = mapper.<JsonNode>valueToTree(Map.of("productId", FIRST_TIER, "catalogVersion", version,
                "requestId", request));
        var replay = mapper.<JsonNode>valueToTree(handler.handle(context, "commerce.order.create", body));
        assertEquals(original.orderId(), replay.path("order").path("orderId").asString());
        assertFalse(replay.has("sandboxToken"));
    }

    /** 实际沙盒处理器校验原单凭证，三种结果使用固定状态机，终态重放保持同一事实。 */
    @Test
    void sandboxHonorsIssuedTokenAndNeverReversesTerminalOrders() {
        var player = player("local-1");
        var failed = create(player, FIRST_TIER);
        var cancelled = create(player, FIRST_TIER);
        var paid = create(player, FIRST_TIER);
        var before = assets(player);
        assertTrue(sandbox.protocols().contains("commerce.sandbox.confirm"));
        rejected("COMMERCE_PAYMENT_INVALID", () -> confirm(player, paid, "SUCCESS", failed.sandboxToken()));

        for (var order : List.of(failed, cancelled)) {
            String outcome = order == failed ? "FAILED" : "CANCELLED";
            var terminal = confirm(player, order, outcome, order.sandboxToken());
            assertEquals(outcome, terminal.path("order").path("status").asString());
            assertFalse(terminal.has("receipt"));
            assertEquals(terminal, confirm(player, order, outcome, order.sandboxToken()));
            rejected("COMMERCE_PAYMENT_CONFLICT", () -> confirm(player, order, "SUCCESS", order.sandboxToken()));
            assertEquals(OrderStatus.valueOf(outcome), sync(player, order).status());
        }
        assertEquals(before, assets(player));

        var fulfilled = confirm(player, paid, "SUCCESS", paid.sandboxToken());
        assertEquals("FULFILLED", fulfilled.path("order").path("status").asString());
        assertTrue(fulfilled.has("receipt"));
        assertEquals(fulfilled, confirm(player, paid, "SUCCESS", paid.sandboxToken()));
        assertEquals(fulfilled, confirm(player, paid, "FAILED", paid.sandboxToken()));
        assertEquals(fulfilled, confirm(player, paid, "CANCELLED", paid.sandboxToken()));
        assertReceipt(sync(player, paid), 60, 60, before.totalRecharge() + 600, before.revision() + 1);
    }

    /** 其他角色或区服不能验付和读取指定订单，即使持有成功凭证。 */
    @Test
    void orderActionsAreScopedToAuthenticatedRoleAndServer() {
        var owner = player("local-1");
        var other = player("local-1");
        var otherServer = player("local-2");
        var pending = create(owner, FIRST_TIER);
        var before = assets(owner);
        var proof = new VerifiedProof(PaymentOutcome.PAID, id());
        for (var caller : List.of(other, otherServer, new Player(otherServer.serverId(), owner.roleId()))) {
            rejected("COMMERCE_ORDER_NOT_FOUND", () -> verify(caller, pending, (expected, value) -> {
                throw new AssertionError("越权调用不能进入验付器");
            }, proof));
            rejected("COMMERCE_ORDER_NOT_FOUND", () -> sync(caller, pending));
        }
        assertTrue(orders.syncOrders(other.serverId(), other.roleId(), null, 10, null).orders().isEmpty());
        assertEquals(OrderStatus.PENDING, sync(owner, pending).status());
        assertEquals(before, assets(owner));
    }

    private Player player(String server) {
        var role = login.login("commerce_" + id().substring(0, 12), server).role();
        return new Player(role.serverId(), role.id());
    }

    private String catalogVersion(Player player) {
        return orders.catalog(player.serverId(), player.roleId(), true).catalogVersion();
    }

    /** 新建同库交易入口，验证恢复可使用已保存订单，不依赖上一实例的内存。 */
    private CommerceOrders newOrders(CommerceCatalog priceTable) {
        return new CommerceOrders(priceTable, new CommerceOrderRepository(jdbc, payloads), roles, assetSync, transactions,
                events, firstRecharge, mock(MonthCardService.class), privilegeShop, mock(FundService.class),
                packs, triggerGifts, heroPass, heroPrayer, mock(AdventureDiaryService.class), mock(RetentionService.class),
                fashionShop, feedback, clock);
    }

    private OrderData create(Player player, String product) {
        return create(player, product, catalogVersion(player), id());
    }

    private OrderData create(Player player, String product, String version, String requestId) {
        return orders.createOrder(player.serverId(), player.roleId(), product, version, requestId, true);
    }

    private OrderData pay(Player player, OrderData order) {
        return verify(player, order, CommerceOrdersTest::verified, new VerifiedProof(PaymentOutcome.PAID, id()));
    }

    private OrderData verify(Player player, OrderData order, PaymentVerifier verifier, PaymentProof proof) {
        return orders.applyVerifiedPayment(player.serverId(), player.roleId(), order.orderId(), verifier, proof);
    }

    /** 仅由测试构造会话层已认证的身份，交给实际沙盒路由和验付器处理请求。 */
    private JsonNode confirm(Player player, OrderData order, String outcome, String token) {
        var context = new GameSocketContext("", player.roleId(), player.serverId(), id(), id(), null);
        var body = mapper.<JsonNode>valueToTree(Map.of("orderId", order.orderId(), "sandboxToken", token,
                "outcome", outcome));
        return mapper.valueToTree(sandbox.handle(context, "commerce.sandbox.confirm", body));
    }

    private OrderData sync(Player player, OrderData order) {
        return orders.syncOrders(player.serverId(), player.roleId(), order.orderId(), 10, null).orders().getFirst();
    }

    private Assets assets(Player player) {
        return jdbc.queryForObject("SELECT diamonds,total_recharge,goddess_vip,state_revision FROM game_role WHERE id=?",
                (row, index) -> new Assets(row.getLong(1), row.getLong(2), row.getInt(3), row.getLong(4)), player.roleId());
    }

    private long inventoryQuantity(Player player, int itemId) {
        return jdbc.queryForObject("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=?",
                Long.class, player.roleId(), itemId);
    }

    private static void assertReceipt(OrderData order, long diamonds, long bonus, long total, long revision) {
        assertEquals(OrderStatus.FULFILLED, order.status());
        var receipt = order.receipt();
        assertNotNull(receipt);
        assertEquals(order.orderId(), receipt.orderId());
        assertFalse(receipt.receiptId().isBlank());
        assertEquals(diamonds, receipt.actualBaseDiamonds());
        assertEquals(bonus, receipt.actualBonusDiamonds());
        assertEquals(total, receipt.totalRecharge());
        assertEquals(revision, receipt.assetRevision());
    }

    private static VerifiedPayment verified(ExpectedOrder expected, PaymentProof proof) {
        return verified(expected, proof, expected.orderId(), expected.channelScope(), expected.channelSku(),
                expected.currency(), expected.priceMinor());
    }

    private static VerifiedPayment verified(ExpectedOrder expected, PaymentProof proof, String orderId, String scope,
            String sku, String currency, long price) {
        var result = (VerifiedProof) proof;
        return new VerifiedPayment(orderId, scope, sku, currency, price, result.outcome(), result.reference(),
                result.outcome() == PaymentOutcome.PAID ? System.currentTimeMillis() : 0);
    }

    private static void rejected(String code, Executable action) {
        assertEquals(code, assertThrows(CommerceOrders.Rejected.class, action).code());
    }

    private static void privilegeRejected(String code, Executable action) {
        assertEquals(code, assertThrows(SocketRejectedException.class, action).code());
    }

    private static void await(CyclicBarrier barrier) {
        try {
            barrier.await(5, TimeUnit.SECONDS);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new AssertionError(error);
        } catch (BrokenBarrierException | TimeoutException error) {
            throw new AssertionError(error);
        }
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
