/**
 * 在隔离库验证黑市实际报价、到账、交易恢复和上海日切。
 * 通过真实的任务和竞技场服务检查扣费、限购与每日任务共用同一事务及账本。
 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.arena.ArenaSeasonService;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.blackmarket.BlackMarketService;
import com.funsgamex.mxzg.blackmarket.BlackMarketSocketHandler;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.market.MarketService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.quest.QuestService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:black_market;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
@RecordApplicationEvents
class BlackMarketServiceTest {
    /** 实际道具摊位编号与黑市任务的计数来源参数。 */
    private static final int STALL = 100800;
    private static final int FASHION = 101500;
    private static final int FRAGMENTS = 906201;
    private static final int HERO = 101000;
    private static final int HERO_PROOF = 901802;
    private static final int PROPHECY = 100300;
    private static final int PROPHECY_DUST = 900603;
    private static final int FLOATING = 102200;
    private static final int FLOATING_TOKEN = 902034;
    private static final int TIME_TOWER = 102300;
    private static final int TIME_TOWER_COIN = 902035;
    /** 玩家从竞技场和黑市访问同一本购买记录。 */
    private static final int ARENA = 100500;

    /** 创建隔离角色，并用于重登后验证持久记录。 */
    @Autowired private DevelopmentLoginService login;
    /** 与长连接使用同一实际黑市交易入口。 */
    @Autowired private BlackMarketService market;
    @Autowired private BlackMarketSocketHandler blackMarketSocket;
    /** 读取另一入口的真实竞技货架与交易结果。 */
    @Autowired private ArenaSeasonService arena;
    /** 检查已持久化每日任务进度及跳转。 */
    @Autowired private QuestService quests;
    /** 验证资产版本和当期余额。 */
    @Autowired private RoleRepository roles;
    /** 读取实际到货、竞技币消耗及溢出回滚。 */
    @Autowired private InventoryService inventory;
    /** 设置隔离库角色等级、神职及钱包夹具。 */
    @Autowired private JdbcTemplate jdbc;
    /** 创建库存夹具时沿实际资产事务提交。 */
    @Autowired private PlatformTransactionManager transactions;
    /** 捕获上海自然日边界的独立游戏时钟。 */
    @Autowired private GameClock clock;
    @Autowired private ApplicationEvents events;

    /** 本次隔离账号、角色标识及 WS 等价认证凭证。 */
    private record Player(String account, String id, String token) {}

    /** 真实黑市仅显示等级已开放商品，神职与女神 VIP 分开校验。 */
    @Test
    void fixedCatalogAndClergyGateFollowLegacyTables() {
        var player = player(6, 1000);
        var stall = market.list(player.token(), STALL);
        assertEquals(List.of(100800, 101000, 100300, 101500), stall.tabs().stream()
                .map(BlackMarketService.Tab::shopType).toList());
        assertEquals(15, stall.offers().size());
        var first = offer(stall, 1);
        assertEquals(901812, first.itemId());
        assertEquals(10, first.quantity());
        assertEquals(900002, first.costItemId());
        assertEquals(248, first.costQuantity());
        assertEquals(10, first.purchaseLimit());
        assertEquals(80, first.discount());
        assertEquals(stall.nextRefreshAt(), stall.shelfVersion());
        assertFailure("BLACK_MARKET_LOCKED", () -> market.list(player.token(), ARENA));
        assertFailure("BLACK_MARKET_PRODUCT_MISSING", () -> purchase(player, stall, 15, 1));
        assertFalse(offer(stall, 14).purchasable());
        jdbc.update("UPDATE game_role SET goddess_vip=7 WHERE id=?", player.id());
        assertFailure("BLACK_MARKET_CLERGY_REQUIRED", () -> purchase(player, stall, 14, 1));

        jdbc.update("UPDATE game_role SET clergy_level=7,role_level=80 WHERE id=?", player.id());
        assertTrue(offer(market.list(player.token(), STALL), 14).purchasable());
        assertEquals(902002, offer(market.list(player.token(), STALL), 15).itemId());
        var fashion = market.list(player.token(), FASHION);
        assertTrue(fashion.offers().stream().allMatch(MarketService.Offer::purchasable));
        assertFailure("BLACK_MARKET_INSUFFICIENT", () -> purchase(player, fashion, 1, 1));
        assertFailure("INVALID_BLACK_MARKET_REQUEST", () -> market.list(player.token(), 101300));
        assertFailure("INVALID_BLACK_MARKET_REQUEST", () -> market.buy(player.token(), id(), 101300, 1, 1, 1));
        assertEquals(1000, diamonds(player));
    }

    /** 黑市和树内读同一货架。道具 15 号限 80 级，先知 15 号从 1 级起均可购买。 */
    @Test
    void switchingTabsNeverAppliesStallLevelToProphecyProduct() {
        var player = player(1, 0);
        credit(player, PROPHECY_DUST, 100);
        for (int level : List.of(1, 19, 20, 79, 80)) {
            jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, player.id());
            var stall = market.list(player.token(), STALL);
            assertEquals(level >= 80, stall.offers().stream().anyMatch(row -> row.productId() == 15));
            assertEquals(PROPHECY, stall.tabs().get(2).shopType());
            assertTrue(stall.tabs().get(2).available());
            var prophecy = market.list(player.token(), PROPHECY);
            assertEquals(90, prophecy.offers().size());
            assertEquals(20105010, offer(prophecy, 15).itemId());
            assertEquals(20, offer(prophecy, 15).costQuantity());
            assertTrue(offer(prophecy, 15).purchasable());
            assertEquals(prophecy, purchase(player, prophecy, 15, 1).state());
            assertEquals(stall, market.list(player.token(), STALL));
        }
        assertEquals(0, quantity(player, PROPHECY_DUST));
        assertEquals(250, quantity(player, 20105010));
    }

    /** 020 未开放时仍可连续兑换。重登后重放同一回执不扣款、不重复发奖或记任务。 */
    @Test
    void permanentProphecyShelfSharesReceiptsAndNeverUsesHeroProof() {
        var player = player(1, 100);
        jdbc.update("UPDATE game_server SET opened_at_seconds=NULL WHERE id='local-1'");
        credit(player, HERO_PROOF, 100);
        credit(player, PROPHECY_DUST, 2000);
        var shelf = market.list(player.token(), PROPHECY);
        assertFalse(heroAvailable(shelf));
        assertEquals(1, shelf.shelfVersion());
        assertEquals(0, shelf.nextRefreshAt());
        assertEquals(PROPHECY_DUST, shelf.currencyItemId());
        assertTrue(shelf.offers().stream().allMatch(row -> row.purchasable() && row.costItemId() == PROPHECY_DUST
                && row.purchaseLimit() == 0 && row.purchased() == 0));
        assertFailure("BLACK_MARKET_SHELF_CHANGED", () -> market.buy(player.token(), id(), PROPHECY, 2, 15, 1));
        assertFailure("BLACK_MARKET_INSUFFICIENT", () -> purchase(player, shelf, 15, Integer.MAX_VALUE));
        long revision = roles.revision(player.id());
        events.clear();
        var receipt = purchase(player, shelf, 15, 99);
        assertEquals(revision + 1, receipt.assetRevision());
        assertEquals(20, quantity(player, PROPHECY_DUST));
        assertEquals(4950, quantity(player, 20105010));
        assertEquals(revision + 2, purchase(player, shelf, 15, 1).assetRevision());
        assertFailure("BLACK_MARKET_INSUFFICIENT", () -> purchase(player, shelf, 15, 1));
        assertEquals(revision + 2, roles.revision(player.id()));
        var purchases = events.stream(QuestProgressEvent.class)
                .filter(event -> event.metric() == QuestMetric.SHOP_BUY).toList();
        assertEquals(List.of(99L, 1L), purchases.stream().map(QuestProgressEvent::amount).toList());
        assertTrue(purchases.stream().allMatch(event -> event.condition() == PROPHECY));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_black_market_purchase WHERE role_id=?",
                Integer.class, player.id()));

        String restored = "Bearer " + login.login(player.account()).session().accessToken();
        // 登录会独立刷新活动事实，重放只能与新会话的资产版本比较。
        long restoredRevision = roles.revision(player.id());
        events.clear();
        assertEquals(receipt, market.buy(restored, receipt.requestId(), PROPHECY, 1, 15, 99));
        assertFailure("IDEMPOTENCY_CONFLICT", () -> market.buy(restored, receipt.requestId(), PROPHECY, 1, 15, 1));
        assertFailure("IDEMPOTENCY_CONFLICT", () -> market.buy(restored, receipt.requestId(), HERO, 1, 15, 99));
        assertEquals(0, quantity(player, PROPHECY_DUST));
        assertEquals(100, quantity(player, HERO_PROOF));
        assertEquals(100, diamonds(player));
        assertEquals(5000, quantity(player, 20105010));
        assertEquals(restoredRevision, roles.revision(player.id()));
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
        assertEquals(0, events.stream(QuestProgressEvent.class).count());
    }

    /** 无可信开服日和开服前一日可浏览但不得成交，上海开服日零点起各入口一致可用。 */
    @Test
    void heroAvailabilityUsesServerDailyPackCalendar() {
        var player = player(9, 0);
        credit(player, HERO_PROOF, 8);
        long before = roles.revision(player.id());
        long midnight = Instant.parse("2026-11-25T16:00:00Z").getEpochSecond();
        try {
            clock.setEpochSeconds(midnight - 600);
            var other = login.login(player.account(), "local-2");
            jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id='local-2'", midnight - 86400);
            for (Long openedAt : new Long[]{null, midnight + 3600}) {
                jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id='local-1'", openedAt);
                var hero = market.list(player.token(), HERO);
                assertEquals(18, hero.offers().size());
                assertFalse(heroAvailable(hero));
                assertFalse(heroAvailable(market.list(player.token(), STALL)));
                assertTrue(heroAvailable(market.list("Bearer " + other.session().accessToken(), HERO)));
                assertTrue(hero.offers().stream().noneMatch(MarketService.Offer::purchasable));
                assertFailure("BLACK_MARKET_UNAVAILABLE", () -> purchase(player, hero, 1, 1));
            }
            assertEquals(before, roles.revision(player.id()));
            assertEquals(8, quantity(player, HERO_PROOF));
            clock.setEpochSeconds(midnight);
            var hero = market.list(player.token(), HERO);
            assertTrue(heroAvailable(hero));
            assertTrue(heroAvailable(market.list(player.token(), STALL)));
            assertTrue(heroAvailable(market.list(player.token(), ARENA)));
            assertTrue(hero.offers().stream().allMatch(MarketService.Offer::purchasable));
            purchase(player, hero, 1, 1);
            assertEquals(1, quantity(player, 905303));
        } finally {
            clock.reset();
        }
    }

    /** 永久货架不限购。同一命令只交付一次资产和奖励，任务携带英雄货架编号与真实份数。 */
    @Test
    void heroExchangeUsesPermanentVersionAndReplaysFrozenReceipt() {
        var player = player(9, 99);
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id='local-1'", clock.epochSeconds());
        credit(player, HERO_PROOF, 24);
        long before = roles.revision(player.id());
        var shelf = market.list(player.token(), HERO);
        assertEquals(HERO_PROOF, shelf.currencyItemId());
        assertEquals(1, shelf.shelfVersion());
        assertEquals(0, shelf.nextRefreshAt());
        assertEquals(18, shelf.offers().size());
        assertTrue(shelf.offers().stream().allMatch(row -> row.costItemId() == HERO_PROOF && row.purchaseLimit() == 0));
        assertFailure("INVALID_BLACK_MARKET_REQUEST", () -> purchase(player, shelf, 1, 0));
        assertFailure("BLACK_MARKET_SHELF_CHANGED", () -> market.buy(player.token(), id(), HERO, 2, 1, 1));
        events.clear();
        var receipt = purchase(player, shelf, 1, 2);
        assertEquals(before + 1, receipt.assetRevision());
        assertEquals(receipt.assetRevision(), roles.revision(player.id()));
        assertEquals(0, offer(receipt.state(), 1).purchased());
        assertEquals(8, quantity(player, HERO_PROOF));
        assertEquals(2, quantity(player, 905303));
        assertEquals(99, diamonds(player));
        assertEquals(List.of(player.id()), events.stream(AssetSyncService.Changed.class)
                .map(AssetSyncService.Changed::roleId).toList());
        var notices = events.stream(RewardFeedbackService.Committed.class)
                .map(RewardFeedbackService.Committed::notice).toList();
        assertEquals(1, notices.size());
        assertEquals(receipt.requestId(), notices.getFirst().requestId());
        assertEquals(receipt.assetRevision(), notices.getFirst().assetRevision());
        assertEquals(List.of(new RewardFeedbackService.Item(905303, 2)), notices.getFirst().items());
        var purchases = events.stream(QuestProgressEvent.class).filter(event -> event.metric() == QuestMetric.SHOP_BUY)
                .toList();
        assertEquals(1, purchases.size());
        assertEquals(HERO, purchases.getFirst().condition());
        assertEquals(2, purchases.getFirst().amount());
        assertEquals(0, daily(player, 9).current());
        assertEquals(0, daily(player, 10).current());

        var next = purchase(player, shelf, 1, 1);
        assertEquals(before + 2, next.assetRevision());
        assertEquals(0, offer(next.state(), 1).purchased());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_black_market_purchase WHERE role_id=?",
                Integer.class, player.id()));
        var insufficient = assertThrows(ResponseStatusException.class, () -> purchase(player, shelf, 1, 1));
        assertEquals(HttpStatus.CONFLICT, insufficient.getStatusCode());
        assertEquals("BLACK_MARKET_INSUFFICIENT", insufficient.getReason());
        jdbc.update("UPDATE game_server SET opened_at_seconds=NULL WHERE id='local-1'");
        events.clear();
        assertEquals(receipt, market.buy(player.token(), receipt.requestId(), HERO, 1, 1, 2));
        assertFailure("IDEMPOTENCY_CONFLICT", () -> market.buy(player.token(), receipt.requestId(), HERO, 1, 2, 2));
        assertEquals(0, quantity(player, HERO_PROOF));
        assertEquals(3, quantity(player, 905303));
        assertEquals(next.assetRevision(), roles.revision(player.id()));
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
        assertEquals(0, events.stream(QuestProgressEvent.class).count());
    }

    /** 按真实配置逐项购买全部英雄和先知商品，核对每笔消耗和实际入库。 */
    @Test
    void everyHeroAndProphecyOfferDebitsItsOwnCurrencyAndCreditsConfiguredItems() {
        var player = player(1, 0);
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id='local-1'", clock.epochSeconds());
        verifyEntireShelf(player, HERO, HERO_PROOF, 18);
        verifyEntireShelf(player, PROPHECY, PROPHECY_DUST, 90);
    }

    /** 周一没有挑战，80 级仍可兑换全部浮空商品。 */
    @Test
    void floatingShopRemainsOpenOutsideChallengeDays(@Autowired ApplicationContext app) {
        try {
            clock.setEpochSeconds(Instant.parse("2026-12-28T06:00:00Z").getEpochSecond());
            verifyFloatingShop(app);
        } finally {
            clock.reset();
        }
    }

    /** H2 与 MySqlIT 共跑同一套报价、实际库存、限购和幂等断言。 */
    static void verifyFloatingShop(ApplicationContext app) {
        var market = app.getBean(BlackMarketService.class);
        var inventory = app.getBean(InventoryService.class);
        var jdbc = app.getBean(JdbcTemplate.class);
        var roles = app.getBean(RoleRepository.class);
        var player = app.getBean(DevelopmentLoginService.class).login("flt_" + id().substring(0, 12), "local-1");
        String role = player.role().id();
        String token = "Bearer " + player.session().accessToken();
        jdbc.update("UPDATE game_role SET role_level=79 WHERE id=?", role);
        assertTrue(market.list(token, STALL).tabs().stream().noneMatch(tab -> tab.shopType() == FLOATING));
        assertFailure("BLACK_MARKET_LOCKED", () -> market.list(token, FLOATING));
        assertFailure("BLACK_MARKET_LOCKED", () -> market.buy(token, id(), FLOATING, 1, 1, 1));
        jdbc.update("UPDATE game_role SET role_level=80 WHERE id=?", role);
        var shelf = market.list(token, FLOATING);
        assertTrue(shelf.tabs().stream().anyMatch(tab -> tab.shopType() == FLOATING && tab.available()));
        assertEquals(1, shelf.shelfVersion());
        assertEquals(0, shelf.nextRefreshAt());
        assertEquals(FLOATING_TOKEN, shelf.currencyItemId());
        assertEquals(List.of(20405007, 20505014, 20305014, 20105020, 20205022, 20005000, 902001, 901401),
                shelf.offers().stream().map(MarketService.Offer::itemId).toList());
        assertEquals(List.of(50L, 50L, 50L, 50L, 50L, 50L, 100L, 1000L),
                shelf.offers().stream().map(MarketService.Offer::quantity).toList());
        assertEquals(List.of(50000L, 50000L, 37500L, 37500L, 37500L, 7500L, 7500L, 5000L),
                shelf.offers().stream().map(MarketService.Offer::costQuantity).toList());
        assertTrue(shelf.offers().stream().allMatch(row -> row.purchasable() && row.costItemId() == FLOATING_TOKEN
                && row.purchaseLimit() == 0 && row.purchased() == 0));
        long revision = roles.revision(role);
        assertFailure("BLACK_MARKET_SHELF_CHANGED", () -> market.buy(token, id(), FLOATING, 2, 1, 1));
        assertFailure("BLACK_MARKET_INSUFFICIENT", () -> market.buy(token, id(), FLOATING, 1, 1, 1));
        assertEquals(revision, roles.revision(role));
        long budget = shelf.offers().stream().mapToLong(MarketService.Offer::costQuantity).sum() * 2;
        new TransactionTemplate(app.getBean(PlatformTransactionManager.class)).executeWithoutResult(
                status -> inventory.credit(role, FLOATING_TOKEN, budget));
        long remaining = budget;
        for (var row : shelf.offers()) {
            long previous = inventory.find(role, row.itemId()).map(InventoryService.Item::quantity).orElse(0L);
            String request = id();
            revision = roles.revision(role);
            var receipt = market.buy(token, request, FLOATING, 1, row.productId(), 2);
            assertEquals(revision + 1, receipt.assetRevision());
            assertEquals(shelf, receipt.state());
            assertEquals(receipt, market.buy(token, request, FLOATING, 1, row.productId(), 2));
            assertFailure("IDEMPOTENCY_CONFLICT", () -> market.buy(token, request, FLOATING, 1, row.productId(), 1));
            assertEquals(receipt.assetRevision(), roles.revision(role));
            remaining -= row.costQuantity() * 2;
            assertEquals(remaining, inventory.find(role, FLOATING_TOKEN).map(InventoryService.Item::quantity).orElse(0L));
            assertEquals(previous + row.quantity() * 2, inventory.find(role, row.itemId()).orElseThrow().quantity());
        }
        assertEquals(0, remaining);
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_black_market_purchase WHERE role_id=?", Integer.class, role));
        assertEquals(8, jdbc.queryForObject("SELECT COUNT(*) FROM game_black_market_request WHERE role_id=?", Integer.class, role));
    }

    /** 通天塔货架与魔塔挑战分开开放，重复成交不多发奖窗。 */
    @Test
    void timeTowerShopHasWeeklyQuotesAndUnlimitedOffers(@Autowired ConfigurableApplicationContext app) {
        events.clear();
        verifyTimeTowerShop(app);
        var notices = events.stream(RewardFeedbackService.Committed.class)
                .map(RewardFeedbackService.Committed::notice).toList();
        assertEquals(7, notices.size());
        assertTrue(notices.stream().allMatch(notice -> notice.mode() == RewardFeedbackService.Mode.POPUP));
        assertEquals(List.of(new RewardFeedbackService.Item(20305023, 100)), notices.getLast().items());
    }

    /** 两库共同验证周日停战时仍可兑换，跨周旧报价失效，已成交原单不受周切影响。 */
    public static void verifyTimeTowerShop(ConfigurableApplicationContext app) {
        var clock = app.getBean(GameClock.class);
        long monday = Instant.parse("2027-01-03T16:00:00Z").getEpochSecond();
        try {
            clock.setEpochSeconds(monday - 900);
            var market = app.getBean(BlackMarketService.class);
            var inventory = app.getBean(InventoryService.class);
            var jdbc = app.getBean(JdbcTemplate.class);
            var roles = app.getBean(RoleRepository.class);
            var player = app.getBean(DevelopmentLoginService.class).login("tt_" + id().substring(0, 12), "local-1");
            String role = player.role().id();
            String token = "Bearer " + player.session().accessToken();
            jdbc.update("UPDATE game_role SET role_level=79 WHERE id=?", role);
            assertTrue(market.list(token, STALL).tabs().stream().noneMatch(tab -> tab.shopType() == TIME_TOWER));
            assertFailure("BLACK_MARKET_LOCKED", () -> market.list(token, TIME_TOWER));
            assertFailure("BLACK_MARKET_LOCKED", () -> market.buy(token, id(), TIME_TOWER, monday, 1, 1));
            jdbc.update("UPDATE game_role SET role_level=80 WHERE id=?", role);
            var shelf = market.list(token, TIME_TOWER);
            assertTrue(shelf.tabs().stream().anyMatch(tab -> tab.shopType() == TIME_TOWER && tab.available()));
            assertEquals(monday, shelf.shelfVersion());
            assertEquals(monday, shelf.nextRefreshAt());
            assertEquals(TIME_TOWER_COIN, shelf.currencyItemId());
            assertEquals(List.of(1001009, 1002009, 1003009, 1004009, 20105021, 20205014, 20305023),
                    shelf.offers().stream().map(MarketService.Offer::itemId).toList());
            assertEquals(List.of(1L, 1L, 1L, 1L, 50L, 50L, 50L),
                    shelf.offers().stream().map(MarketService.Offer::quantity).toList());
            assertEquals(List.of(3000L, 3000L, 3000L, 3000L, 8000L, 8000L, 8000L),
                    shelf.offers().stream().map(MarketService.Offer::costQuantity).toList());
            assertTrue(shelf.offers().stream().allMatch(row -> row.purchasable() && row.costItemId() == TIME_TOWER_COIN
                    && row.purchaseLimit() == 0 && row.purchased() == 0));
            long before = roles.revision(role);
            assertFailure("BLACK_MARKET_PRODUCT_MISSING", () -> market.buy(token, id(), TIME_TOWER, monday, 8, 1));
            assertFailure("BLACK_MARKET_INSUFFICIENT", () -> market.buy(token, id(), TIME_TOWER, monday, 1, 1));
            assertEquals(before, roles.revision(role));

            long budget = 72_000;
            new TransactionTemplate(app.getBean(PlatformTransactionManager.class)).executeWithoutResult(
                    status -> inventory.credit(role, TIME_TOWER_COIN, budget));
            long remaining = budget;
            String first = id();
            long revision = roles.revision(role);
            for (var row : shelf.offers()) {
                long previous = inventory.find(role, row.itemId()).map(InventoryService.Item::quantity).orElse(0L);
                String request = row.productId() == 1 ? first : id();
                var receipt = market.buy(token, request, TIME_TOWER, monday, row.productId(), 2);
                assertEquals(++revision, receipt.assetRevision());
                assertEquals(shelf, receipt.state());
                assertEquals(receipt, market.buy(token, request, TIME_TOWER, monday, row.productId(), 2));
                assertFailure("IDEMPOTENCY_CONFLICT", () -> market.buy(token, request, TIME_TOWER, monday, row.productId(), 1));
                remaining -= row.costQuantity() * 2;
                assertEquals(remaining, inventory.find(role, TIME_TOWER_COIN).map(InventoryService.Item::quantity).orElse(0L));
                assertEquals(previous + row.quantity() * 2, inventory.find(role, row.itemId()).orElseThrow().quantity());
            }
            clock.setEpochSeconds(monday);
            assertEquals(monday + 7 * 86400, market.list(token, TIME_TOWER).shelfVersion());
            assertFailure("BLACK_MARKET_SHELF_CHANGED", () -> market.buy(token, id(), TIME_TOWER, monday, 1, 1));
            assertEquals(shelf, market.buy(token, first, TIME_TOWER, monday, 1, 2).state());
            assertEquals(revision, roles.revision(role));
            assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_black_market_purchase WHERE role_id=?", Integer.class, role));
            assertEquals(7, jdbc.queryForObject("SELECT COUNT(*) FROM game_black_market_request WHERE role_id=?", Integer.class, role));
        } finally {
            clock.reset();
        }
    }

    /** 浮空战令已扣但背包放不下奖励时，拒绝整笔交易并回滚扣费及版本。 */
    @Test
    void floatingRewardFailureRollsBackTokensAndReceipt() {
        var player = player(80, 0);
        credit(player, FLOATING_TOKEN, 5000);
        credit(player, 901401, Long.MAX_VALUE);
        long before = roles.revision(player.id());
        events.clear();
        assertThrows(ArithmeticException.class, () -> market.buy(player.token(), id(), FLOATING, 1, 8, 1));
        assertEquals(5000, quantity(player, FLOATING_TOKEN));
        assertEquals(before, roles.revision(player.id()));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_black_market_request WHERE role_id=?",
                Integer.class, player.id()));
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
    }

    /** 每份货架仅准备刚好可各买一份的余额，确保每件商品按真实报价发放。 */
    private void verifyEntireShelf(Player player, int shopType, int currency, int size) {
        var shelf = market.list(player.token(), shopType);
        long balance = shelf.offers().stream().mapToLong(MarketService.Offer::costQuantity).sum();
        credit(player, currency, balance);
        assertEquals(size, shelf.offers().size());
        for (var row : shelf.offers()) {
            long previous = quantity(player, row.itemId());
            purchase(player, shelf, row.productId(), 1);
            balance -= row.costQuantity();
            assertEquals(balance, quantity(player, currency));
            assertEquals(previous + row.quantity(), quantity(player, row.itemId()));
        }
    }

    /** 扣道具后的发奖失败必须一起回滚，既不冻结成功回执也不通知客户端。 */
    @Test
    void heroRewardOverflowRollsBackProofAndNotifications() {
        var player = player(1, 0);
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id='local-1'", clock.epochSeconds());
        credit(player, HERO_PROOF, 8);
        credit(player, 905303, Long.MAX_VALUE);
        var shelf = market.list(player.token(), HERO);
        long before = roles.revision(player.id());
        events.clear();
        assertThrows(ArithmeticException.class, () -> purchase(player, shelf, 1, 1));
        assertEquals(8, quantity(player, HERO_PROOF));
        assertEquals(before, roles.revision(player.id()));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_black_market_request WHERE role_id=?",
                Integer.class, player.id()));
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
    }

    private static boolean heroAvailable(BlackMarketService.State state) {
        return state.tabs().stream().filter(tab -> tab.shopType() == HERO).findFirst().orElseThrow().available();
    }

    /** 并发重试只成交一次，成功份数、任务前往、库存及钻石同时持久化。 */
    @Test
    void purchaseCommitsOnceAndCountsActualUnits() throws Exception {
        var player = player(9, 2000);
        var stall = market.list(player.token(), STALL);
        assertEquals("main_black_market", daily(player, 9).destination());
        assertEquals("main_shop", daily(player, 10).destination());
        assertEquals(0, daily(player, 9).current());
        long original = roles.revision(player.id());
        String requestId = id();
        BlackMarketService.Receipt receipt;
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> market.buy(player.token(), requestId, STALL, stall.shelfVersion(), 1, 2));
            var second = executor.submit(() -> market.buy(player.token(), requestId, STALL, stall.shelfVersion(), 1, 2));
            receipt = first.get(10, TimeUnit.SECONDS);
            assertEquals(receipt, second.get(10, TimeUnit.SECONDS));
        }
        assertEquals(original + 1, receipt.assetRevision());
        assertEquals(1504, diamonds(player));
        assertEquals(20, quantity(player, 901812));
        assertEquals(2, offer(receipt.state(), 1).purchased());
        assertEquals(1, daily(player, 9).current());
        assertEquals(2, trackedPurchases(player, stall.shelfVersion()));
        assertEquals(0, daily(player, 10).current());
        assertFailure("IDEMPOTENCY_CONFLICT", () -> market.buy(player.token(), requestId, STALL,
                stall.shelfVersion(), 1, 1));
        assertFailure("BLACK_MARKET_LIMIT", () -> purchase(player, stall, 1, 9));
        assertFailure("BLACK_MARKET_INSUFFICIENT", () -> purchase(player, stall, 1, 8));
        assertEquals(2, trackedPurchases(player, stall.shelfVersion()));

        String restored = "Bearer " + login.login(player.account()).session().accessToken();
        assertEquals(2, offer(market.list(restored, STALL), 1).purchased());
        assertEquals(receipt, market.buy(restored, requestId, STALL, stall.shelfVersion(), 1, 2));
    }

    /** 不经永久店和已激活检测。皮肤页签走独立日限购、货币和任务参数。 */
    @Test
    void fashionExchangeDebitsFragmentsAndKeepsOwnDailyLimit() {
        var player = player(1, 0);
        try {
            long midnight = Instant.parse("2026-11-25T16:00:00Z").getEpochSecond();
            clock.setEpochSeconds(midnight - 600);
            jdbc.update("""
                    INSERT INTO game_hero_fashion(role_id,fashion_id,template_id,level,end_time_seconds)
                    VALUES (?,30101001,10105008,0,0)
                    """, player.id());
            var shelf = market.list(player.token(), FASHION);
            assertEquals(midnight, shelf.shelfVersion());
            assertEquals(midnight, shelf.nextRefreshAt());
            assertEquals(FRAGMENTS, shelf.currencyItemId());
            assertTrue(shelf.tabs().stream().anyMatch(tab -> tab.shopType() == FASHION && tab.available()));
            assertEquals(List.of(906203, 906232, 906292, 906212),
                    shelf.offers().stream().map(MarketService.Offer::itemId).toList());
            assertTrue(shelf.offers().stream().allMatch(row -> row.purchasable() && row.costQuantity() == 20
                    && row.costItemId() == FRAGMENTS && row.quantity() == 1 && row.purchaseLimit() == 1));
            assertFailure("BLACK_MARKET_INSUFFICIENT", () -> purchase(player, shelf, 1, 1));
            credit(player, FRAGMENTS, 100);
            events.clear();
            for (var row : shelf.offers()) {
                int id = row.productId();
                var receipt = purchase(player, shelf, id, 1);
                assertEquals(receipt, market.buy(player.token(), receipt.requestId(), FASHION, midnight, id, 1));
                assertEquals(100 - id * 20, quantity(player, FRAGMENTS));
                assertEquals(1, quantity(player, row.itemId()));
                assertEquals(1, offer(receipt.state(), id).purchased());
                assertFailure("BLACK_MARKET_LIMIT", () -> purchase(player, shelf, id, 1));
            }
            assertEquals(4, events.stream(QuestProgressEvent.class).filter(event -> event.metric() == QuestMetric.SHOP_BUY
                    && event.condition() == FASHION && event.amount() == 1).count());
            assertEquals(4, events.stream(RewardFeedbackService.Committed.class).count());
            assertEquals(4, jdbc.queryForObject("""
                    SELECT COUNT(*) FROM game_black_market_purchase
                    WHERE role_id=? AND shop_type=101500 AND purchased=1 AND reset_at=?
                    """, Integer.class, player.id(), midnight));
            assertEquals(0, offer(market.list(player.token(), STALL), 1).purchased());
            clock.setEpochSeconds(midnight);
            var next = market.list(player.token(), FASHION);
            assertTrue(next.offers().stream().allMatch(row -> row.purchased() == 0));
            assertFailure("BLACK_MARKET_SHELF_CHANGED", () -> purchase(player, shelf, 1, 1));
            purchase(player, next, 1, 1);
            assertEquals(0, quantity(player, FRAGMENTS));
            assertEquals(2, quantity(player, 906203));
        } finally {
            clock.reset();
        }
    }

    /** Lv.1 空库存从每日道具摊连续十个上海自然日凑齐首张体验券，不存在主动刷新入口。 */
    @Test
    void stallProvidesATrialInTenDaysWithNoRefreshCommand() {
        var player = player(1, 2000);
        assertEquals(java.util.Set.of("black-market.list", "black-market.buy"), blackMarketSocket.protocols());
        try {
            for (int day = 1; day <= 10; day++) {
                var today = market.list(player.token(), STALL);
                var row = offer(today, 19);
                assertEquals(FRAGMENTS, row.itemId());
                assertEquals(900002, row.costItemId());
                assertEquals(100, row.costQuantity());
                assertEquals(2, row.purchaseLimit());
                assertEquals(0, row.purchased());
                assertEquals(100, row.discount());
                var receipt = purchase(player, today, 19, 2);
                assertEquals(2, offer(receipt.state(), 19).purchased());
                assertFailure("BLACK_MARKET_LIMIT", () -> purchase(player, today, 19, 1));
                assertEquals(2000 - day * 200, diamonds(player));
                assertEquals(day * 2, quantity(player, FRAGMENTS));
                clock.setEpochSeconds(today.nextRefreshAt());
            }
            purchase(player, market.list(player.token(), FASHION), 1, 1);
            assertEquals(0, quantity(player, FRAGMENTS));
            assertEquals(1, quantity(player, 906203));
        } finally {
            clock.reset();
        }
    }

    /** 共鸣晶石批量给付，限购计价单位为份。卡在上海零点的旧回执不能再扣钻或补发。 */
    @Test
    void resonanceCrystalsUnlockAt110AndResetAtShanghaiMidnight() {
        var player = player(109, 600);
        long midnight = Instant.parse("2026-11-25T16:00:00Z").getEpochSecond();
        try {
            clock.setEpochSeconds(midnight - 1);
            var low = market.list(player.token(), STALL);
            assertTrue(low.offers().stream().noneMatch(row -> row.productId() == 20));
            assertFailure("BLACK_MARKET_PRODUCT_MISSING", () -> purchase(player, low, 20, 1));
            jdbc.update("UPDATE game_role SET role_level=110 WHERE id=?", player.id());
            var today = market.list(player.token(), STALL);
            assertEquals(midnight, today.nextRefreshAt());
            var crystals = offer(today, 20);
            assertTrue(crystals.purchasable());
            assertEquals(902047, crystals.itemId());
            assertEquals(100, crystals.quantity());
            assertEquals(900002, crystals.costItemId());
            assertEquals(100, crystals.costQuantity());
            assertEquals(100, crystals.discount());
            assertEquals(5, crystals.purchaseLimit());
            var receipt = purchase(player, today, 20, 1);
            assertEquals(100, quantity(player, 902047));
            assertEquals(500, diamonds(player));
            assertEquals(5, offer(purchase(player, today, 20, 4).state(), 20).purchased());
            assertFailure("BLACK_MARKET_LIMIT", () -> purchase(player, today, 20, 1));
            assertEquals(100, diamonds(player));
            assertEquals(500, quantity(player, 902047));
            clock.setEpochSeconds(midnight);
            var tomorrow = market.list(player.token(), STALL);
            assertEquals(0, offer(tomorrow, 20).purchased());
            assertFailure("BLACK_MARKET_SHELF_CHANGED", () -> purchase(player, today, 20, 1));
            assertEquals(receipt, market.buy(player.token(), receipt.requestId(), STALL, midnight, 20, 1));
            assertEquals(1, offer(purchase(player, tomorrow, 20, 1).state(), 20).purchased());
            assertEquals(0, diamonds(player));
            assertEquals(600, quantity(player, 902047));
            assertFailure("BLACK_MARKET_INSUFFICIENT", () -> purchase(player, tomorrow, 20, 1));
            assertEquals(1, offer(market.list(player.token(), STALL), 20).purchased());
        } finally {
            clock.reset();
        }
    }

    /** 羁绊之心按份限购，每份两颗。上海零点重置份数，重放昨日回执不能消耗新限额。 */
    @Test
    void goddessHeartsUnlockAt60AndResetAtShanghaiMidnight() {
        var player = player(59, 1200);
        long midnight = Instant.parse("2026-12-28T16:00:00Z").getEpochSecond();
        try {
            clock.setEpochSeconds(midnight - 1);
            var low = market.list(player.token(), STALL);
            assertTrue(low.offers().stream().noneMatch(row -> row.productId() == 21));
            assertFailure("BLACK_MARKET_PRODUCT_MISSING", () -> purchase(player, low, 21, 1));
            jdbc.update("UPDATE game_role SET role_level=60 WHERE id=?", player.id());
            var today = market.list(player.token(), STALL);
            assertEquals(midnight, today.nextRefreshAt());
            assertEquals(new MarketService.Offer(21, 902036, 2, 900002, 200, 5, 0, 100, true), offer(today, 21));
            var receipt = purchase(player, today, 21, 5);
            assertEquals(5, offer(receipt.state(), 21).purchased());
            assertFailure("BLACK_MARKET_LIMIT", () -> purchase(player, today, 21, 1));
            assertEquals(10, quantity(player, 902036));
            assertEquals(200, diamonds(player));

            clock.setEpochSeconds(midnight);
            assertFailure("BLACK_MARKET_SHELF_CHANGED", () -> purchase(player, today, 21, 1));
            assertEquals(receipt, market.buy(player.token(), receipt.requestId(), STALL, midnight, 21, 5));
            var tomorrow = market.list(player.token(), STALL);
            assertEquals(0, offer(tomorrow, 21).purchased());
            assertEquals(1, offer(purchase(player, tomorrow, 21, 1).state(), 21).purchased());
            assertEquals(12, quantity(player, 902036));
            assertEquals(0, diamonds(player));
        } finally {
            clock.reset();
        }
    }

    /** 两张冥域门票各自计次，低级不可见。跨日回放旧单不占用新额度。 */
    @Test
    void hadesTicketsUnlockAt140AndResetIndependentlyAtShanghaiMidnight() {
        var player = player(139, 1400);
        long midnight = Instant.parse("2026-12-29T16:00:00Z").getEpochSecond();
        try {
            clock.setEpochSeconds(midnight - 1);
            var low = market.list(player.token(), STALL);
            assertTrue(low.offers().stream().noneMatch(row -> row.productId() == 22 || row.productId() == 23));
            for (int id : List.of(22, 23)) {
                assertFailure("BLACK_MARKET_PRODUCT_MISSING", () -> purchase(player, low, id, 1));
            }
            assertEquals(1400, diamonds(player));
            jdbc.update("UPDATE game_role SET role_level=140 WHERE id=?", player.id());
            var today = market.list(player.token(), STALL);
            assertEquals(midnight, today.nextRefreshAt());
            assertFailure("BLACK_MARKET_LOCKED", () -> market.list(player.token(), 102500));
            var receipts = new LinkedHashMap<Integer, BlackMarketService.Receipt>();
            for (int id : List.of(22, 23)) {
                int ticket = id == 22 ? 901826 : 901827;
                assertEquals(new MarketService.Offer(id, ticket, 1, 900002, 100, 6, 0, 100, true), offer(today, id));
                var receipt = purchase(player, today, id, 6);
                assertEquals(6, offer(receipt.state(), id).purchased());
                assertFailure("BLACK_MARKET_LIMIT", () -> purchase(player, today, id, 1));
                assertEquals(6, quantity(player, ticket));
                receipts.put(id, receipt);
            }
            assertEquals(200, diamonds(player));
            clock.setEpochSeconds(midnight);
            for (var order : receipts.entrySet()) {
                int id = order.getKey();
                var receipt = order.getValue();
                assertFailure("BLACK_MARKET_SHELF_CHANGED", () -> purchase(player, today, id, 1));
                assertEquals(receipt, market.buy(player.token(), receipt.requestId(), STALL, midnight, id, 6));
                var tomorrow = market.list(player.token(), STALL);
                assertEquals(0, offer(tomorrow, id).purchased());
                assertEquals(1, offer(purchase(player, tomorrow, id, 1).state(), id).purchased());
                assertEquals(7, quantity(player, id == 22 ? 901826 : 901827));
            }
            assertEquals(0, diamonds(player));
        } finally {
            clock.reset();
        }
    }

    /** 时光怀表沿用每日道具摊限购。低等级不能直接发单，跨日不能复用旧报价。 */
    @Test
    void watchSupplyUnlocksAt32AndResetsInShanghai() {
        var player = player(31, 600);
        var low = market.list(player.token(), STALL);
        assertTrue(low.offers().stream().noneMatch(row -> row.productId() == 18));
        assertFailure("BLACK_MARKET_PRODUCT_MISSING", () -> purchase(player, low, 18, 1));
        jdbc.update("UPDATE game_role SET role_level=32 WHERE id=?", player.id());
        try {
            var today = market.list(player.token(), STALL);
            var watch = offer(today, 18);
            assertEquals(901807, watch.itemId());
            assertEquals(1, watch.quantity());
            assertEquals(900002, watch.costItemId());
            assertEquals(200, watch.costQuantity());
            assertEquals(2, watch.purchaseLimit());
            assertEquals(100, watch.discount());
            String request = id();
            var paid = market.buy(player.token(), request, STALL, today.shelfVersion(), 18, 2);
            assertEquals(2, offer(paid.state(), 18).purchased());
            assertFailure("BLACK_MARKET_LIMIT", () -> purchase(player, today, 18, 1));
            assertEquals(200, diamonds(player));
            assertEquals(2, quantity(player, 901807));
            clock.setEpochSeconds(today.nextRefreshAt());
            var tomorrow = market.list(player.token(), STALL);
            assertEquals(0, offer(tomorrow, 18).purchased());
            assertFailure("BLACK_MARKET_SHELF_CHANGED", () -> purchase(player, today, 18, 1));
            assertEquals(paid, market.buy(player.token(), request, STALL, today.shelfVersion(), 18, 2));
            purchase(player, tomorrow, 18, 1);
            assertEquals(0, diamonds(player));
            assertEquals(3, quantity(player, 901807));
        } finally {
            clock.reset();
        }
    }

    /** 单服材料保留原表等级过滤；在上海跨日清空日购次数，原报价不得沿用。 */
    @Test
    void awakenMaterialsRequireLevel100AndResetAtMidnight() {
        var player = player(99, 5200);
        var low = market.list(player.token(), STALL);
        for (int product : List.of(16, 17)) {
            assertTrue(low.offers().stream().noneMatch(offer -> offer.productId() == product));
            assertFailure("BLACK_MARKET_PRODUCT_MISSING", () -> purchase(player, low, product, 1));
        }
        jdbc.update("UPDATE game_role SET role_level=100 WHERE id=?", player.id());
        try {
            var day = market.list(player.token(), STALL);
            assertEquals(901903, offer(day, 16).itemId());
            assertEquals(902054, offer(day, 17).itemId());
            purchase(player, day, 16, 10);
            purchase(player, day, 17, 5);
            assertEquals(10, quantity(player, 901903));
            assertEquals(5, quantity(player, 902054));
            assertEquals(700, diamonds(player));
            assertFailure("BLACK_MARKET_LIMIT", () -> purchase(player, day, 16, 1));
            assertFailure("BLACK_MARKET_LIMIT", () -> purchase(player, day, 17, 1));
            clock.setEpochSeconds(day.nextRefreshAt());
            var tomorrow = market.list(player.token(), STALL);
            for (int product : List.of(16, 17)) {
                assertEquals(0, offer(tomorrow, product).purchased());
                assertFailure("BLACK_MARKET_SHELF_CHANGED", () -> purchase(player, day, product, 1));
                purchase(player, tomorrow, product, 1);
            }
            assertEquals(0, diamonds(player));
            assertEquals(11, quantity(player, 901903));
            assertEquals(6, quantity(player, 902054));
        } finally {
            clock.reset();
        }
    }

    /** 过上海零点后同货架重置限购，旧新命令不能绕开期次，旧成功回执仍可重试。 */
    @Test
    void shanghaiMidnightResetsLimitsAndRejectsStaleOrders() {
        var player = player(9, 100);
        try {
            clock.setEpochSeconds(Instant.parse("2026-11-25T15:50:00Z").getEpochSecond());
            var day = market.list(player.token(), STALL);
            assertEquals(Instant.parse("2026-11-25T16:00:00Z").getEpochSecond(), day.nextRefreshAt());
            String requestId = id();
            var bought = market.buy(player.token(), requestId, STALL, day.shelfVersion(), 8, 1);
            assertFailure("BLACK_MARKET_LIMIT", () -> purchase(player, day, 8, 1));
            assertEquals(1, daily(player, 9).current());

            clock.setEpochSeconds(day.nextRefreshAt() + 1);
            var refreshed = market.list(player.token(), STALL);
            assertEquals(day.nextRefreshAt() + 24 * 60 * 60, refreshed.nextRefreshAt());
            assertEquals(day.offers().stream().map(MarketService.Offer::productId).toList(),
                    refreshed.offers().stream().map(MarketService.Offer::productId).toList());
            assertEquals(0, offer(refreshed, 8).purchased());
            assertEquals(0, daily(player, 9).current());
            assertFailure("BLACK_MARKET_SHELF_CHANGED", () -> purchase(player, day, 8, 1));
            assertEquals(bought, market.buy(player.token(), requestId, STALL, day.shelfVersion(), 8, 1));
            assertEquals(80, diamonds(player));
            assertEquals(1, offer(purchase(player, refreshed, 8, 1).state(), 8).purchased());
            assertEquals(1, daily(player, 9).current());
        } finally {
            clock.reset();
        }
    }

    /** 发奖错误发生在扣钻后时，资产、限购与任务均恢复原值。 */
    @Test
    void rewardFailureRollsBackCurrencyAndTask() {
        var player = player(9, 1000);
        credit(player, 900501, Long.MAX_VALUE);
        long revision = roles.revision(player.id());
        var state = market.list(player.token(), STALL);
        assertThrows(ArithmeticException.class, () -> purchase(player, state, 2, 1));
        assertEquals(1000, diamonds(player));
        assertEquals(revision, roles.revision(player.id()));
        assertEquals(0, offer(market.list(player.token(), STALL), 2).purchased());
        assertEquals(0, daily(player, 9).current());
    }

    /** 两入口对同一个竞技商品共享真实竞技币、期次、已购与同一交易回执。 */
    @Test
    void arenaPurchasesShareNativeStockAndDoNotCountAsStall() {
        var player = player(9, 0);
        var state = market.list(player.token(), ARENA);
        var product = state.offers().getFirst();
        assertEquals(arena.shop(player.token()).refreshAt(), state.shelfVersion());
        assertEquals(900901, state.currencyItemId());
        credit(player, state.currencyItemId(), product.costQuantity() * 3);
        var source = arena.buy(player.token(), id(), product.productId(), 1, state.shelfVersion());
        assertEquals(1, offer(market.list(player.token(), ARENA), product.productId()).purchased());

        var purchased = purchase(player, state, product.productId(), 1);
        assertEquals(2, offer(purchased.state(), product.productId()).purchased());
        assertEquals(2, arena.shop(player.token()).offers().getFirst().purchased());
        assertEquals(product.quantity() * 2, quantity(player, product.itemId()));
        assertEquals(product.costQuantity(), quantity(player, state.currencyItemId()));
        assertEquals(0, daily(player, 9).current());
        assertEquals(0, daily(player, 10).current());
        assertTrue(purchased.assetRevision() > source.notice().assetRevision());
        assertEquals(purchased, market.buy(player.token(), purchased.requestId(), ARENA,
                state.shelfVersion(), product.productId(), 1));
    }

    /** 以真实开发登录创建隔离测试角色，按场景设置钱包和等级。 */
    private Player player(int level, long diamonds) {
        String account = "black_" + id().substring(0, 12);
        var result = login.login(account);
        var roleId = result.role().id();
        jdbc.update("UPDATE game_role SET role_level=?,diamonds=? WHERE id=?", level, diamonds, roleId);
        return new Player(account, roleId, "Bearer " + result.session().accessToken());
    }

    /** 用新请求编号针对已经读到的报价提交实际交易。 */
    private BlackMarketService.Receipt purchase(Player player, BlackMarketService.State state, int productId, int count) {
        return market.buy(player.token(), id(), state.shopType(), state.shelfVersion(), productId, count);
    }

    /** 从权威货架找到对应原商品编号的显示状态。 */
    private static MarketService.Offer offer(BlackMarketService.State state, int productId) {
        return state.offers().stream().filter(row -> row.productId() == productId).findFirst().orElseThrow();
    }

    /** 从任务快照取一条实际展示给玩家的当日任务。 */
    private QuestService.QuestTask daily(Player player, int taskId) {
        return quests.snapshot(player.id()).daily().stream().filter(task -> task.id() == taskId).findFirst().orElseThrow();
    }

    /** 查询原始购买份数，任务列表为显示完成状态而将进度限制在任务目标内。 */
    private long trackedPurchases(Player player, long period) {
        return jdbc.queryForObject("""
                SELECT amount FROM game_quest_counter
                WHERE role_id=? AND period_end_seconds=? AND metric='SHOP_BUY' AND condition_value=?
                """, Long.class, player.id(), period, STALL);
    }

    /** 查询实际钱包，避免用预览报价代替余额。 */
    private long diamonds(Player player) {
        return roles.findById(player.id()).orElseThrow().diamonds();
    }

    /** 读取背包唯一库存，当前没有该物品时返回零。 */
    private long quantity(Player player, int itemId) {
        return inventory.find(player.id(), itemId).map(InventoryService.Item::quantity).orElse(0L);
    }

    /** 为隔离角色创建真实库存前提，并纳入资产事务。 */
    private void credit(Player player, int itemId, long amount) {
        new TransactionTemplate(transactions).executeWithoutResult(transaction -> inventory.credit(player.id(), itemId, amount));
    }

    /** 产生规范的小写 UUID 请求标志。 */
    private static String id() {
        return UUID.randomUUID().toString();
    }

    /** 验证客户端收到的稳定业务错误原因。 */
    private static void assertFailure(String reason, Runnable action) {
        assertEquals(reason, assertThrows(ResponseStatusException.class, action::run).getReason());
    }
}
