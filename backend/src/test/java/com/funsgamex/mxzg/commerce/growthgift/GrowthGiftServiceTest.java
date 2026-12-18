/** 通过开发登录和隔离 H2 验证成长礼包真实交易、至尊卡自然日权益及提交后通知。 */
package com.funsgamex.mxzg.commerce.growthgift;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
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
        "spring.datasource.url=jdbc:h2:mem:growth_gift;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.server.timezone=Asia/Shanghai"
})
@ActiveProfiles("local")
@RecordApplicationEvents
class GrowthGiftServiceTest {
    private static final LocalDate DAY = LocalDate.of(2030, 1, 31);
    private static final String CONFLICT = "GROWTH_GIFT_REQUEST_CONFLICT";
    private static final String NO_CARD = "GROWTH_GIFT_SUPREME_CARD_REQUIRED";
    private static final long[] THRESHOLDS = {0, 99, 499, 1500, 3000, 5000, 7800, 11000, 15000, 25000, 30000,
            45000, 78000, 110000, 150000, 250000, 500000, 780000, 1150000, 1500000};

    @Autowired private DevelopmentLoginService login;
    @Autowired private GrowthGiftService gifts;
    @Autowired private GameClock clock;
    @Autowired private RoleRepository roles;
    @Autowired private RewardReceiptPayloads payloads;
    @Autowired private InventoryService inventory;
    @Autowired private GodEquipmentRepository equipment;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ApplicationEvents events;
    @Autowired private PlatformTransactionManager transactions;

    private record Player(String role, String token) {}

    @AfterEach
    void resetClock() {
        clock.reset();
    }

    /** 角色一级可浏览。每个分界点前后一分分别检查进度、可见档、解锁档和下一门槛。 */
    @Test
    void statusUsesCnyThresholdsAndNeverCreatesEntitlements() {
        var p = player(0, 0);
        long before = roles.revision(p.role());
        assertEquals(1, roles.findById(p.role()).orElseThrow().level());
        for (int tier = 0; tier <= 19; tier++) {
            long next = tier == 19 ? 0 : THRESHOLDS[tier + 1];
            for (long amount : List.of(THRESHOLDS[tier], next == 0 ? 2_000_000L : next - 1)) {
                setRecharge(p, amount);
                var state = gifts.status(p.token());
                assertEquals(p.role(), state.roleId());
                assertEquals(amount, state.totalRecharge());
                assertEquals(tier, state.currentTierId());
                assertEquals(next, state.nextTierNeedRecharge());
                assertFalse(state.dailyClaimed());
                assertFalse(state.supremeCardActive());
                assertEquals(19, state.tiers().size());
                for (int index = 1; index <= 19; index++) {
                    var offer = state.tiers().get(index - 1);
                    long show = index <= 14 ? 0 : index <= 16 ? 150_000 : 500_000;
                    assertEquals(index, offer.tierId());
                    assertEquals(THRESHOLDS[index], offer.needRecharge());
                    assertEquals(show, offer.showNeedRecharge());
                    assertEquals(amount >= show, offer.visible());
                    assertEquals(index <= tier, offer.unlocked());
                    assertFalse(offer.purchased());
                }
            }
        }
        assertEquals(before, roles.revision(p.role()));
        assertEquals(0, receipts(p));
        assertNoDelivery();
        unauthorized(() -> gifts.status("invalid"));
        unauthorized(() -> gifts.buy("invalid", id(), 1));
        unauthorized(() -> gifts.dailyClaim("invalid", id()));
    }

    /** 从最高档倒序购买，逐笔校验真实扣发、同号重放、唯一奖励窗和年度切换后的永久限购。 */
    @Test
    void allNineteenPermanentPacksDeliverActualItemsAndOnePopupPerPurchase() {
        var p = player(1_500_000, 200_000);
        long before = roles.revision(p.role());
        long balance = diamonds(p);
        var offers = gifts.status(p.token()).tiers();
        for (int tier = 19; tier >= 1; tier--) {
            var offer = offers.get(tier - 1);
            var request = id();
            events.clear();
            var receipt = gifts.buy(p.token(), request, tier);
            balance -= offer.costDiamonds();
            assertEquals(balance, diamonds(p));
            assertEquals(++before, receipt.assetRevision());
            assertEquals(tier, receipt.tierId());
            assertEquals(request, receipt.requestId());
            assertTrue(receipt.state().tiers().get(tier - 1).purchased());
            assertEquals(receipt.state(), gifts.status(p.token()));
            assertGranted(p, offer.rewards(), receipt.actual());
            assertEquals(receipt, gifts.buy(p.token(), request, tier));
            assertDelivery(p, request, receipt.receiptId(), before);
        }
        assertEquals(19, receipts(p));
        assertEquals(19, jdbc.queryForObject("SELECT COUNT(*) FROM game_growth_gift_purchase WHERE role_id=?",
                Integer.class, p.role()));
        var instances = equipment.list(p.role());
        assertEquals(List.of(1052111, 1052211, 1052311, 1052411),
                instances.stream().map(GodEquipmentRepository.Item::templateId).sorted().toList());
        assertEquals(4, instances.stream().map(GodEquipmentRepository.Item::instanceId).distinct().count());
        for (var piece : instances) {
            assertNull(piece.heroId());
            assertFalse(piece.attributes().isEmpty());
            assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_inventory WHERE role_id=? AND item_id=?",
                    Integer.class, p.role(), piece.templateId()));
        }
        at(DAY.plusYears(1));
        events.clear();
        reject("GROWTH_GIFT_ALREADY_BOUGHT", () -> gifts.buy(p.token(), id(), 1));
        assertTrue(gifts.status(p.token()).tiers().stream().allMatch(t -> t.purchased()));
        assertEquals(before, roles.revision(p.role()));
        assertEquals(balance, diamonds(p));
        assertNoDelivery();
    }

    /** 每日实际升一档并领取，覆盖零累充、最高档、所有中间奖励和月卡本体独立计数。 */
    @Test
    void allTwentyDailyRewardsFollowCurrentRechargeWithoutConsumingMonthCardDays() {
        var p = player(0, 0);
        card(p, 2, DAY);
        long revision = roles.revision(p.role());
        var items = new HashSet<Integer>();
        for (var tier : gifts.status(p.token()).tiers()) {
            tier.rewards().forEach(item -> items.add(item.itemId()));
        }
        for (int tier = 0; tier <= 19; tier++) {
            var day = DAY.plusDays(tier);
            at(day);
            setRecharge(p, THRESHOLDS[tier]);
            var state = gifts.status(p.token());
            assertTrue(state.supremeCardActive());
            assertFalse(state.dailyClaimed());
            if (tier == 0) {
                assertEquals(List.of(new Reward(900002, 20), new Reward(900701, 1)), state.dailyRewards());
            } else if (tier == 19) {
                assertEquals(List.of(new Reward(900002, 210), new Reward(20005000, 3)), state.dailyRewards());
            }
            var request = id();
            events.clear();
            var receipt = gifts.dailyClaim(p.token(), request);
            assertEquals(tier, receipt.tierId());
            assertEquals(day.toString(), receipt.claimDate());
            assertEquals(++revision, receipt.assetRevision());
            assertTrue(receipt.state().dailyClaimed());
            assertEquals(receipt.state(), gifts.status(p.token()));
            assertGranted(p, state.dailyRewards(), receipt.actual());
            state.dailyRewards().forEach(item -> items.add(item.itemId()));
            assertDelivery(p, request, receipt.receiptId(), revision);
        }
        assertEquals(44, items.size());
        assertEquals(20, receipts(p));
        assertEquals(0, jdbc.queryForObject("SELECT claimed_days FROM commerce_month_card_cycle WHERE role_id=?",
                Integer.class, p.role()));
    }

    /** 不足与非法输入均不得占用回执；达到精确边界后可用原号购买，异参和异动作都拒绝。 */
    @Test
    void invalidOrUnfundedPurchasesCannotReserveAnOrder() {
        var p = player(98, 237);
        String request = id();
        long before = roles.revision(p.role());
        var original = inventory.list(p.role());
        String invalid = "GROWTH_GIFT_REQUEST_INVALID";
        for (int tier : List.of(-1, 0, 20, 20010, Integer.MAX_VALUE)) {
            reject(invalid, () -> gifts.buy(p.token(), request, tier));
        }
        reject(invalid, () -> gifts.buy(p.token(), null, 1));
        reject(invalid, () -> gifts.dailyClaim(p.token(), null));
        for (String key : List.of("", "x", "AAAA0000-0000-0000-0000-000000000000")) {
            reject(invalid, () -> gifts.buy(p.token(), key, 1));
            reject(invalid, () -> gifts.dailyClaim(p.token(), key));
        }
        reject("GROWTH_GIFT_RECHARGE_LOW", () -> gifts.buy(p.token(), request, 1));
        setRecharge(p, 99);
        reject("GROWTH_GIFT_COST_INSUFFICIENT", () -> gifts.buy(p.token(), request, 1));
        assertEquals(237, diamonds(p));
        assertEquals(before, roles.revision(p.role()));
        assertEquals(original, inventory.list(p.role()));
        assertEquals(0, receipts(p));
        assertNoDelivery();

        jdbc.update("UPDATE game_role SET diamonds=238 WHERE id=?", p.role());
        var bought = gifts.buy(p.token(), request, 1);
        assertEquals(0, diamonds(p));
        events.clear();
        reject(CONFLICT, () -> gifts.buy(p.token(), request, 2));
        reject(CONFLICT, () -> gifts.dailyClaim(p.token(), request));
        reject("GROWTH_GIFT_ALREADY_BOUGHT", () -> gifts.buy(p.token(), id(), 1));
        assertEquals(bought, gifts.buy(p.token(), request, 1));
        assertEquals(before + 1, roles.revision(p.role()));
        assertEquals(1, receipts(p));
        assertNoDelivery();
    }

    /** 区服午夜前后各领一次，同日升档不补差，失效后仍可重放原档、原日和原卡状态。 */
    @Test
    void supremeClaimDependsOnServerDateAndReplaysAfterExpiry() {
        var p = player(0, 0);
        String request = id();
        reject(NO_CARD, () -> gifts.dailyClaim(p.token(), request));
        card(p, 1, DAY);
        reject(NO_CARD, () -> gifts.dailyClaim(p.token(), request));
        assertNoDelivery();
        card(p, 2, DAY.minusDays(28));
        long midnight = DAY.plusDays(1).atStartOfDay(ZoneId.of("Asia/Shanghai")).toEpochSecond();
        clock.setEpochSeconds(midnight - 120);
        var first = gifts.dailyClaim(p.token(), request);
        assertEquals(DAY.toString(), first.claimDate());
        assertEquals(0, first.tierId());
        assertEquals(20, diamonds(p));
        setRecharge(p, 1_500_000);
        assertTrue(gifts.status(p.token()).dailyClaimed());
        reject("GROWTH_GIFT_DAILY_CLAIMED", () -> gifts.dailyClaim(p.token(), id()));
        assertEquals(20, diamonds(p));

        clock.setEpochSeconds(midnight);
        assertFalse(gifts.status(p.token()).dailyClaimed());
        assertEquals(first, gifts.dailyClaim(p.token(), request));
        assertFalse(gifts.status(p.token()).dailyClaimed());
        clock.setEpochSeconds(midnight + 86_400 - 120);
        var last = gifts.dailyClaim(p.token(), id());
        assertEquals(19, last.tierId());
        assertEquals(DAY.plusDays(1).toString(), last.claimDate());
        assertEquals(230, diamonds(p));
        events.clear();
        clock.setEpochSeconds(midnight + 86_400);
        assertFalse(gifts.status(p.token()).supremeCardActive());
        reject(NO_CARD, () -> gifts.dailyClaim(p.token(), id()));
        assertEquals(first, gifts.dailyClaim(p.token(), request));
        assertEquals(last, gifts.dailyClaim(p.token(), last.requestId()));
        reject(CONFLICT, () -> gifts.buy(p.token(), request, 1));
        assertEquals(2, receipts(p));
        assertEquals(230, diamonds(p));
        assertEquals(last.assetRevision(), roles.revision(p.role()));
        assertNoDelivery();
    }

    /** 事务末端回滚不得留下领取资格占位，也不发布已登记的资产或弹窗通知。 */
    @Test
    void outerRollbackCancelsPurchaseAndClaimIncludingNotifications() {
        var p = player(99, 238);
        card(p, 2, DAY);
        var original = inventory.list(p.role());
        long before = roles.revision(p.role());
        String purchase = id();
        String claim = id();
        new TransactionTemplate(transactions).executeWithoutResult(tx -> {
            gifts.buy(p.token(), purchase, 1);
            gifts.dailyClaim(p.token(), claim);
            assertEquals(2, receipts(p));
            assertEquals(20, diamonds(p));
            assertNoDelivery();
            tx.setRollbackOnly();
        });
        assertEquals(238, diamonds(p));
        assertEquals(0, receipts(p));
        assertEquals(original, inventory.list(p.role()));
        assertEquals(before, roles.revision(p.role()));
        assertNoDelivery();
        gifts.buy(p.token(), purchase, 1);
        gifts.dailyClaim(p.token(), claim);
        assertEquals(2, receipts(p));
        assertEquals(before + 2, roles.revision(p.role()));
        assertEquals(2, events.stream(RewardFeedbackService.Committed.class).count());
    }

    /** 第一档发放时真实库存溢出，已扣钻与版本、日奖已发钻石必须一并恢复。 */
    @Test
    void grantFailureRollsBackBothKindsOfWalletChange() {
        var p = player(99, 238);
        card(p, 2, DAY);
        new TransactionTemplate(transactions).executeWithoutResult(tx -> inventory.credit(p.role(), 900701, Long.MAX_VALUE));
        long before = roles.revision(p.role());
        events.clear();
        assertThrows(ArithmeticException.class, () -> gifts.buy(p.token(), id(), 1));
        assertThrows(ArithmeticException.class, () -> gifts.dailyClaim(p.token(), id()));
        assertEquals(238, diamonds(p));
        assertEquals(0, receipts(p));
        assertEquals(before, roles.revision(p.role()));
        assertNoDelivery();
    }

    /** 不同角色可独立使用相同编号；摘要、角色、日期、版本不符统一拒绝，不得再次发奖。 */
    @Test
    void corruptReceiptsFailClosedWithoutAffectingOtherPlayers() {
        var p = player(99, 238);
        var other = player(99, 238);
        card(p, 2, DAY);
        String request = id();
        var a = gifts.buy(p.token(), request, 1);
        var b = gifts.buy(other.token(), request, 1);
        assertNotEquals(a.receiptId(), b.receiptId());
        var daily = gifts.dailyClaim(p.token(), id());
        var original = inventory.list(p.role());
        events.clear();
        jdbc.update("UPDATE game_growth_gift_receipt SET payload_hash=? WHERE receipt_id=?", "0".repeat(64), a.receiptId());
        reject(CONFLICT, () -> gifts.buy(p.token(), request, 1));

        // 重新计算合法摘要，单独验证外层、实发结果和快照的角色归属。
        for (var damaged : List.of(
                new GrowthGiftService.BuyReceipt(request, other.role(), a.receiptId(), 1, a.assetRevision(), a.actual(), a.state()),
                new GrowthGiftService.BuyReceipt(request, p.role(), a.receiptId(), 1, a.assetRevision(), b.actual(), a.state()),
                new GrowthGiftService.BuyReceipt(request, p.role(), a.receiptId(), 1, a.assetRevision(), a.actual(), b.state()))) {
            var frozen = payloads.freeze(damaged);
            assertEquals(1, jdbc.update("UPDATE game_growth_gift_receipt SET payload_json=?, payload_hash=? WHERE receipt_id=?",
                    frozen.json(), frozen.hash(), a.receiptId()));
            reject(CONFLICT, () -> gifts.buy(p.token(), request, 1));
        }
        var state = a.state();
        var damagedTiers = new ArrayList<>(state.tiers());
        damagedTiers.set(18, null);
        for (var tiers : java.util.Arrays.asList(damagedTiers, null)) {
            var damaged = new GrowthGiftService.State(p.role(), state.totalRecharge(), state.currentTierId(),
                    state.nextTierNeedRecharge(), state.supremeCardActive(), state.dailyClaimed(), state.dailyRewards(), tiers);
            var frozen = payloads.freeze(new GrowthGiftService.BuyReceipt(request, p.role(), a.receiptId(), 1,
                    a.assetRevision(), a.actual(), damaged));
            jdbc.update("UPDATE game_growth_gift_receipt SET payload_json=?, payload_hash=? WHERE receipt_id=?",
                    frozen.json(), frozen.hash(), a.receiptId());
            reject(CONFLICT, () -> gifts.buy(p.token(), request, 1));
        }
        assertEquals(b, gifts.buy(other.token(), request, 1));
        jdbc.update("UPDATE game_growth_gift_receipt SET claim_date=? WHERE receipt_id=?",
                DAY.plusDays(1).toString(), daily.receiptId());
        reject(CONFLICT, () -> gifts.dailyClaim(p.token(), daily.requestId()));
        jdbc.update("UPDATE game_growth_gift_receipt SET claim_date=?, asset_revision=asset_revision+1 WHERE receipt_id=?",
                daily.claimDate(), daily.receiptId());
        reject(CONFLICT, () -> gifts.dailyClaim(p.token(), daily.requestId()));
        assertEquals(original, inventory.list(p.role()));
        assertEquals(b.assetRevision(), roles.revision(other.role()));
        assertEquals(daily.assetRevision(), roles.revision(p.role()));
        assertEquals(20, diamonds(p));
        assertEquals(2, receipts(p));
        assertNoDelivery();
    }

    /** 合并配置中重复的同物品条目，再逐项比对发奖结果，避免漏发重复的精灵材料和装备。 */
    private static void assertGranted(Player p, List<Reward> rewards, RewardGrantResult actual) {
        assertEquals(p.role(), actual.roleId());
        var merged = new LinkedHashMap<Integer, Long>();
        rewards.forEach(item -> merged.merge(item.itemId(), item.quantity(), Math::addExact));
        assertEquals(merged.entrySet().stream().map(item -> new RewardGrantResult.Outcome(item.getKey(),
                item.getValue(), item.getValue(), 0, RewardGrantResult.Reduction.NONE)).toList(), actual.items());
    }

    private void assertDelivery(Player p, String request, String receipt, long revision) {
        assertEquals(revision, roles.revision(p.role()));
        assertEquals(List.of(new AssetSyncService.Changed(p.role())), events.stream(AssetSyncService.Changed.class).toList());
        var notices = events.stream(RewardFeedbackService.Committed.class).toList();
        assertEquals(1, notices.size());
        var notice = notices.getFirst().notice();
        assertEquals(RewardFeedbackService.Mode.POPUP, notice.mode());
        assertEquals(p.role(), notice.roleId());
        assertEquals(request, notice.requestId());
        assertEquals(receipt, notice.receiptId());
        assertEquals(revision, notice.assetRevision());
    }

    private void assertNoDelivery() {
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
    }

    private Player player(long total, long diamonds) {
        at(DAY);
        var result = login.login("gg_" + id().substring(0, 20), "local-1");
        var p = new Player(result.role().id(), "Bearer " + result.session().accessToken());
        jdbc.update("UPDATE game_role SET total_recharge=?, diamonds=? WHERE id=?", total, diamonds, p.role());
        events.clear();
        return p;
    }

    /** 直接准备月卡独立权益，使零累充和任意精确充值门槛都可验收。 */
    private void card(Player p, int type, LocalDate start) {
        int credit = type == 2 ? 9800 : 3000;
        jdbc.update("""
                INSERT INTO commerce_month_card_cycle
                    (server_id, role_id, card_type, cycle_no, threshold_credit, cycle_credit, starts_on,
                     ends_on_exclusive, duration_days, daily_diamonds, activated_order_id, created_at, updated_at)
                VALUES ('local-1', ?, ?, 1, ?, ?, ?, ?, 30, ?, ?, ?, ?)
                """, p.role(), type, credit, credit, start, start.plusDays(30), type == 2 ? 380 : 120,
                id(), clock.millis(), clock.millis());
    }

    private void setRecharge(Player p, long total) {
        jdbc.update("UPDATE game_role SET total_recharge=? WHERE id=?", total, p.role());
    }

    private long diamonds(Player p) {
        return roles.findById(p.role()).orElseThrow().diamonds();
    }

    private int receipts(Player p) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_growth_gift_receipt WHERE role_id=?", Integer.class, p.role());
    }

    private void at(LocalDate day) {
        clock.setEpochSeconds(day.atTime(12, 0).atZone(clock.zone()).toEpochSecond());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private static void unauthorized(Executable action) {
        assertEquals(HttpStatus.UNAUTHORIZED, assertThrows(ResponseStatusException.class, action).getStatusCode());
    }

    private static void reject(String reason, Executable action) {
        var error = assertThrows(ResponseStatusException.class, action);
        assertEquals(HttpStatus.BAD_REQUEST, error.getStatusCode());
        assertEquals(reason, error.getReason());
    }
}
