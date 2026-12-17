/**
 * 在独立 H2 库通过开发登录和既有 GM 备料验证秘境商城。
 * 购买、背包合成、角色资产版本与提交后通知均经过正式服务。
 */
package com.funsgamex.mxzg.commerce.secretshop;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.gm.GmService;
import com.funsgamex.mxzg.hero.HeroFragmentCombineService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:secret_shop;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=true"
})
@ActiveProfiles("local")
@RecordApplicationEvents
class SecretShopServiceTest {
    private static final int STONE = 901817;
    /** 按日服 idx 1 至 30 独立核对，防止把旧目录的额外商品带进常驻商城。 */
    private static final List<Integer> FRAGMENTS = List.of(
            20105015, 20105021, 20105022, 20105009, 20105014,
            20205014, 20205020, 20205010, 20205015,
            20305010, 20305014, 20305009, 20305015, 20305021,
            20405015, 20405006, 20405014, 20405010, 20405016, 20405004, 20405007, 20405009,
            20505010, 20505005, 20505015, 20505011, 20505004, 20505006, 20505014, 20505016);

    @Autowired private DevelopmentLoginService login;
    @Autowired private GmService gm;
    @Autowired private SecretShopService shop;
    @Autowired private HeroFragmentCombineService fragments;
    @Autowired private RoleRepository roles;
    @Autowired private InventoryService inventory;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ApplicationEvents events;
    @Autowired private PlatformTransactionManager transactions;

    private record Player(String role, String token) {}

    /** 一级角色可重复浏览，不能免费得到货币。无效凭证不可读取报价或发起交易。 */
    @Test
    void listingIsReadOnlyForNewRolesAndRequiresAuthentication() {
        var p = player(0);
        long before = roles.revision(p.role());
        assertEquals(1, roles.findById(p.role()).orElseThrow().level());
        var state = shop.list(p.token());
        assertEquals(state, shop.list(p.token()));
        assertEquals(p.role(), state.roleId());
        assertEquals(STONE, state.currencyItemId());
        assertEquals(30, state.offers().size());
        for (int i = 0; i < FRAGMENTS.size(); i++) {
            assertEquals(new SecretShopRules.Offer(i + 1, FRAGMENTS.get(i), 50, STONE, i < 14 ? 35 : 70, 0),
                    state.offers().get(i));
        }
        assertEquals(HttpStatus.UNAUTHORIZED, assertThrows(ResponseStatusException.class,
                () -> shop.list("invalid")).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED, assertThrows(ResponseStatusException.class,
                () -> shop.buy("invalid", id(), 1, 1)).getStatusCode());
        assertTrue(inventory.find(p.role(), STONE).isEmpty());
        assertEquals(before, roles.revision(p.role()));
        assertEquals(0, receipts(p));
        assertNoDelivery();
    }

    /** 逐项真实消费 14×35 + 16×70，碎片进背包后合成对应的五星英雄并核实名册。 */
    @Test
    void everyPurchaseProducesFiftyUsableFragmentsAndOneFiveStarHero() {
        var p = player(1_610);
        var state = shop.list(p.token());
        long balance = 1_610;
        for (int i = 0; i < FRAGMENTS.size(); i++) {
            int itemId = FRAGMENTS.get(i);
            long before = roles.revision(p.role());
            var receipt = shop.buy(p.token(), id(), i + 1, 1);
            balance -= i < 14 ? 35 : 70;
            assertEquals(balance, stock(p, STONE));
            assertEquals(before + 1, receipt.assetRevision());
            assertEquals(state, receipt.state());
            assertEquals(p.role(), receipt.actual().roleId());
            assertTrue(receipt.actual().heroes().isEmpty());
            assertEquals(List.of(new RewardGrantResult.Outcome(itemId, 50, 50, 0, RewardGrantResult.Reduction.NONE)),
                    receipt.actual().items());
            var stack = inventory.find(p.role(), itemId).orElseThrow();
            assertEquals(50, stack.quantity());
            assertEquals(List.of(new InventoryService.Credit(itemId, stack.instanceId(), 0, 50, 50)),
                    receipt.actual().stacks());

            var made = fragments.combine(p.token(), new HeroFragmentCombineService.Request(id(), itemId, 1));
            assertEquals(50, made.costQuantity());
            assertEquals(0, stock(p, itemId));
            assertEquals(1, made.actual().heroes().size());
            var hero = made.actual().heroes().getFirst();
            assertEquals(itemId - 10_000_000, hero.templateId());
            assertEquals(5, hero.star());
            assertEquals(1, jdbc.queryForObject("""
                    SELECT COUNT(*) FROM game_hero WHERE role_id=? AND id=? AND template_id=? AND star=5
                    """, Integer.class, p.role(), hero.instanceId(), hero.templateId()));
        }
        assertEquals(0, stock(p, STONE));
        assertEquals(30, receipts(p));
    }

    /** 上限可买且可再次购买。同号只返最初的堆叠和版本，任务、快照、弹窗均只随首次成交交付。 */
    @Test
    void acceptsMaximumBatchAndReplaysOnlyTheOriginalPurchase() {
        var p = player(35_000);
        long before = roles.revision(p.role());
        String request = id();
        var first = shop.buy(p.token(), request, 1, 999);
        assertEquals(request, first.requestId());
        assertEquals(p.role(), first.roleId());
        assertEquals(1, first.productId());
        assertEquals(999, first.count());
        assertEquals(before + 1, first.assetRevision());
        assertEquals(35, stock(p, STONE));
        assertEquals(49_950, stock(p, 20105015));
        assertEquals(1, jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_secret_shop_receipt WHERE role_id=? AND request_id=? AND receipt_id=?
                  AND product_id=1 AND purchase_count=999 AND cost_item_id=901817 AND cost_quantity=34965
                  AND asset_revision=? AND created_at_seconds>0
                """, Integer.class, p.role(), request, first.receiptId(), first.assetRevision()));
        var purchases = events.stream(QuestProgressEvent.class).filter(e -> e.metric() == QuestMetric.SHOP_BUY).toList();
        assertEquals(1, purchases.size());
        long occurred = purchases.getFirst().occurredAtSeconds();
        assertTrue(occurred > 0);
        assertEquals(new QuestProgressEvent(p.role(), QuestMetric.SHOP_BUY, 101900, 999, occurred), purchases.getFirst());
        assertEquals(List.of(new AssetSyncService.Changed(p.role())), events.stream(AssetSyncService.Changed.class).toList());
        assertEquals(List.of(new RewardFeedbackService.Notice(1, first.receiptId(), p.role(), first.assetRevision(),
                        RewardFeedbackService.Mode.POPUP, List.of(new RewardFeedbackService.Item(20105015, 49_950)),
                        request, null)),
                events.stream(RewardFeedbackService.Committed.class).map(RewardFeedbackService.Committed::notice).toList());

        var second = shop.buy(p.token(), id(), 1, 1);
        assertNotEquals(first.receiptId(), second.receiptId());
        assertEquals(before + 2, second.assetRevision());
        events.clear();
        assertEquals(first, shop.buy(p.token(), request, 1, 999));
        reject("SECRET_SHOP_REQUEST_CONFLICT", () -> shop.buy(p.token(), request, 2, 999));
        reject("SECRET_SHOP_REQUEST_CONFLICT", () -> shop.buy(p.token(), request, 1, 1));
        assertEquals(0, stock(p, STONE));
        assertEquals(50_000, stock(p, 20105015));
        assertEquals(second.assetRevision(), roles.revision(p.role()));
        assertEquals(2, receipts(p));
        assertNoDelivery();
    }

    /** 非法参数、不在目录的商品和余额不足都不占用请求号，补到足额后原号可成交。 */
    @Test
    void invalidOrUnaffordableRequestsLeaveNoReceiptOrAssetChanges() {
        var p = player(69);
        long before = roles.revision(p.role());
        var original = inventory.list(p.role());
        String request = id();
        String invalid = "SECRET_SHOP_REQUEST_INVALID";
        reject(invalid, () -> shop.buy(p.token(), null, 1, 1));
        reject(invalid, () -> shop.buy(p.token(), "bad", 1, 1));
        reject(invalid, () -> shop.buy(p.token(), request, 0, 1));
        reject(invalid, () -> shop.buy(p.token(), request, -1, 1));
        for (int count : List.of(-1, 0, 1_000, Integer.MAX_VALUE)) {
            reject(invalid, () -> shop.buy(p.token(), request, 1, count));
        }
        reject("SECRET_SHOP_PRODUCT_UNAVAILABLE", () -> shop.buy(p.token(), request, 31, 1));
        reject("SECRET_SHOP_COST_INSUFFICIENT", () -> shop.buy(p.token(), request, 15, 1));
        reject("SECRET_SHOP_COST_INSUFFICIENT", () -> shop.buy(p.token(), request, 1, 2));
        assertEquals(original, inventory.list(p.role()));
        assertEquals(before, roles.revision(p.role()));
        assertEquals(0, receipts(p));
        assertNoDelivery();
        gm.grant(p.token(), id(), "item", STONE, 1);
        shop.buy(p.token(), request, 15, 1);
        assertEquals(0, stock(p, STONE));
        assertEquals(50, stock(p, 20405015));
    }

    /** 发奖时真实库存加法溢出，连同已经扣掉的灵石和资产版本一起回滚。 */
    @Test
    void grantFailureRollsBackDebitAndRevision() {
        var p = player(35);
        new TransactionTemplate(transactions).executeWithoutResult(status ->
                inventory.credit(p.role(), 20105015, Long.MAX_VALUE));
        long before = roles.revision(p.role());
        events.clear();
        assertThrows(ArithmeticException.class, () -> shop.buy(p.token(), id(), 1, 1));
        assertEquals(35, stock(p, STONE));
        assertEquals(Long.MAX_VALUE, stock(p, 20105015));
        assertEquals(before, roles.revision(p.role()));
        assertEquals(0, receipts(p));
        assertNoDelivery();
    }

    /** 在回执和奖励都已写入后取消外层事务，验证提交前无通知，回滚后可用原号重试。 */
    @Test
    void outerRollbackCancelsPendingPopupSnapshotAndReceipt() {
        var p = player(35);
        long before = roles.revision(p.role());
        String request = id();
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            shop.buy(p.token(), request, 1, 1);
            assertEquals(1, receipts(p));
            assertEquals(50, stock(p, 20105015));
            assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
            assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
            status.setRollbackOnly();
        });
        assertEquals(0, receipts(p));
        assertEquals(35, stock(p, STONE));
        assertEquals(0, stock(p, 20105015));
        assertEquals(before, roles.revision(p.role()));
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        shop.buy(p.token(), request, 1, 1);
        assertEquals(1, receipts(p));
        assertEquals(1, events.stream(RewardFeedbackService.Committed.class).count());
    }

    /** 角色间可独立使用相同编号。损坏摘要不得导致重复扣发或串用另一角色的回执。 */
    @Test
    void damagedReceiptFailsClosedAndTheSameRequestIdIsScopedToTheRole() {
        var p = player(70);
        var other = player(35);
        String request = id();
        var first = shop.buy(p.token(), request, 1, 1);
        var second = shop.buy(other.token(), request, 1, 1);
        assertNotEquals(first.receiptId(), second.receiptId());
        assertEquals(other.role(), second.actual().roleId());
        assertEquals(1, jdbc.update("UPDATE game_secret_shop_receipt SET payload_hash=? WHERE role_id=?",
                "0".repeat(64), p.role()));
        events.clear();
        assertThrows(IllegalStateException.class, () -> shop.buy(p.token(), request, 1, 1));
        assertEquals(second, shop.buy(other.token(), request, 1, 1));
        assertEquals(first.assetRevision(), roles.revision(p.role()));
        assertEquals(35, stock(p, STONE));
        assertEquals(50, stock(p, 20105015));
        assertEquals(1, receipts(p));
        assertNoDelivery();
    }

    /** 登录新角色，按现有 GM 的单笔上限拆分备料。清空备料事件后只观察本次商城行为。 */
    private Player player(int stones) {
        var result = login.login("shop_" + id().substring(0, 20), "local-1");
        var p = new Player(result.role().id(), "Bearer " + result.session().accessToken());
        while (stones > 0) {
            int amount = Math.min(stones, 9_999);
            gm.grant(p.token(), id(), "item", STONE, amount);
            stones -= amount;
        }
        events.clear();
        return p;
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private long stock(Player p, int itemId) {
        return inventory.find(p.role(), itemId).map(InventoryService.Item::quantity).orElse(0L);
    }

    private int receipts(Player p) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_secret_shop_receipt WHERE role_id=?", Integer.class, p.role());
    }

    private static void reject(String reason, Executable action) {
        var error = assertThrows(ResponseStatusException.class, action);
        assertEquals(HttpStatus.BAD_REQUEST, error.getStatusCode());
        assertEquals(reason, error.getReason());
    }

    /** 拒绝或重放不触发任务、奖励展示和资产同步。 */
    private void assertNoDelivery() {
        assertEquals(0, events.stream(QuestProgressEvent.class).count());
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
    }
}
