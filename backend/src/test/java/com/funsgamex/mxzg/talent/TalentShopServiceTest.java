/** R28 技能店隔离 H2 回归。使用真实角色、库存、时钟、任务与提交后事件，独立核对双价和限次语义。 */
package com.funsgamex.mxzg.talent;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.gm.GmService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.vip.VipService;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:talent_shop;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=true"
})
@ActiveProfiles("local")
@RecordApplicationEvents
class TalentShopServiceTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private GmService gm;
    @Autowired private TalentShopService shop;
    @Autowired private TalentShopRules rules;
    @Autowired private TalentShopSocketHandler handler;
    @Autowired private InventoryService inventory;
    @Autowired private RoleRepository roles;
    @Autowired private VipService vip;
    @Autowired private RewardGrantService grants;
    @Autowired private GameClock clock;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;
    @Autowired private ApplicationEvents events;
    @Autowired private ObjectMapper mapper;

    private String token;
    private String role;

    @BeforeEach
    void enter() {
        var user = login.login("shop_" + id().substring(0, 15), "local-1");
        token = "Bearer " + user.session().accessToken();
        role = user.role().id();
        events.clear();
    }

    @AfterEach
    void restoreClock() {
        clock.reset();
    }

    @Test
    void firstVisitAtLevelOneCreatesOneStableShelfWithoutAnAssetWrite() {
        assertEquals(1, roles.findById(role).orElseThrow().level());
        long version = roles.revision(role);
        reject("TALENT_SHOP_SHELF_CHANGED", () -> shop.buy(token, id(), 1, 1));
        var first = shop.status(token);
        assertEquals(first, shop.status(token));
        assertEquals(role, first.roleId());
        assertEquals(1, first.shelfVersion());
        assertEquals(3, first.freeRefreshCount());
        assertEquals(3, first.freeRefreshLimit());
        assertEquals(0, first.nextFreeRefreshAtSeconds());
        assertEquals(20, first.paidRefreshLimit());
        assertEquals(new Reward(901401, 200), first.paidRefreshCost());
        assertEquals(6, first.items().stream().map(TalentShopService.Item::configId).distinct().count());
        assertEquals(List.of(1, 2, 3, 4, 5, 6), first.items().stream().map(TalentShopService.Item::slotIndex).toList());
        assertEquals(version, roles.revision(role));
        assertNoEffects();
    }

    @Test
    void weightTicketsExcludeOnlyTheSelectedRowAndKeepTheOtherPrice() {
        var offers = rules.config().offers();
        assertEquals(98, offers.size());
        assertEquals(52125, offers.stream().mapToInt(TalentShopRules.Offer::weight).sum());
        assertEquals(49, offers.stream().map(TalentShopRules.Offer::itemId).distinct().count());
        int lastTicket = 0;
        for (var offer : offers) {
            int first = lastTicket;
            lastTicket += offer.weight();
            assertEquals(offer, rules.draw(ticket(first)).getFirst());
            assertEquals(offer, rules.draw(ticket(lastTicket - 1)).getFirst());
        }
        int doublePriceTicket = offers.subList(1, 40).stream().mapToInt(TalentShopRules.Offer::weight).sum();
        var draw = rules.draw(new Random() {
            @Override
            public int nextInt(int bound) {
                return switch (bound) {
                    case 52125 -> 0;
                    case 51875 -> doublePriceTicket;
                    default -> bound - 1;
                };
            }
        });
        assertEquals(List.of(1, 41, 98, 97, 96, 95), draw.stream().map(TalentShopRules.Offer::configId).toList());
        assertEquals(draw.get(0).itemId(), draw.get(1).itemId());
    }

    private static Random ticket(int first) {
        return new Random() {
            @Override
            public int nextInt(int bound) {
                return bound == 52125 ? first : 0;
            }
        };
    }

    @Test
    void independentPricesDebitExactlyOnceWithoutCrossCountingShopOrSummonTasks() {
        dualPriceShelf();
        gm.grant(token, id(), "item", 901401, 2500);
        gm.grant(token, id(), "item", 900002, 1600);
        events.clear();
        long diamonds = roles.findById(role).orElseThrow().diamonds();
        long revision = roles.revision(role);
        var first = shop.buy(token, id(), 1, 1);
        assertEquals(revision + 1, first.assetRevision());
        assertEquals(0, quantity(901401));
        assertEquals(1, quantity(920001));
        assertEquals(1, first.actual().items().getFirst().credited());
        assertTrue(first.state().items().getFirst().purchased());
        assertFalse(first.state().items().get(1).purchased());
        assertEquals(80, first.state().items().get(1).discount());
        var second = shop.buy(token, id(), 1, 2);
        assertEquals(revision + 2, second.assetRevision());
        assertEquals(diamonds - 1600, roles.findById(role).orElseThrow().diamonds());
        assertEquals(2, quantity(920001));
        assertEquals(2, events.stream(AssetSyncService.Changed.class).count());
        var popups = events.stream(RewardFeedbackService.Committed.class)
                .map(RewardFeedbackService.Committed::notice).toList();
        assertEquals(List.of(first.receiptId(), second.receiptId()),
                popups.stream().map(RewardFeedbackService.Notice::receiptId).toList());
        assertTrue(popups.stream().allMatch(n -> n.mode() == RewardFeedbackService.Mode.POPUP));
        assertEquals(List.of(101400, 101400), events.stream(QuestProgressEvent.class)
                .filter(e -> e.metric() == QuestMetric.SHOP_BUY).map(QuestProgressEvent::condition).toList());
        assertEquals(0, jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_quest_counter WHERE role_id=? AND metric='SHOP_BUY'
                AND condition_value IN (100100,100800)
                """, Integer.class, role));
        assertUnchangedVipTask(3, 101400);
        assertUnchangedVipTask(7, 103100);
        assertUnchangedVipTask(8, 103400);
        events.clear();
        reject("TALENT_SHOP_SOLD_OUT", () -> shop.buy(token, id(), 1, 1));
        assertEquals(first, shop.buy(token, first.requestId(), 1, 1));
        assertNoEffects();
    }

    private void assertUnchangedVipTask(int tier, int taskId) {
        jdbc.update("UPDATE game_role SET goddess_vip=? WHERE id=?", tier, role);
        var task = vip.current(role).tasks().stream().filter(t -> t.id() == taskId).findFirst().orElseThrow();
        assertEquals(0, task.progress());
    }

    @Test
    void recoveryKeepsPartialSecondsAndFullUseRestartsTheTimer() {
        shop.status(token);
        long before = clock.epochSeconds();
        long next = shop.refresh(token, id(), 1).state().nextFreeRefreshAtSeconds();
        assertTrue(next >= before + 28800 && next <= clock.epochSeconds() + 28800);
        assertEquals(1, shop.refresh(token, id(), 2).state().freeRefreshCount());
        var empty = shop.refresh(token, id(), 3).state();
        assertEquals(0, empty.freeRefreshCount());
        assertEquals(next, empty.nextFreeRefreshAtSeconds());
        reject("TALENT_SHOP_COST_INSUFFICIENT", () -> shop.refresh(token, id(), 4));
        clock.setEpochSeconds(next - 60);
        assertEquals(0, shop.status(token).freeRefreshCount());
        clock.setEpochSeconds(next);
        assertEquals(1, shop.status(token).freeRefreshCount());
        clock.setEpochSeconds(next + 28800 + 121);
        var recovered = shop.status(token);
        assertEquals(2, recovered.freeRefreshCount());
        assertEquals(next + 57600, recovered.nextFreeRefreshAtSeconds());
        clock.setEpochSeconds(next + 86400);
        var full = shop.status(token);
        assertEquals(3, full.freeRefreshCount());
        assertEquals(0, full.nextFreeRefreshAtSeconds());
        assertEquals(empty.items(), full.items());
        long restart = clock.epochSeconds();
        var spent = shop.refresh(token, id(), 4);
        assertTrue(spent.state().nextFreeRefreshAtSeconds() >= restart + 28800);
        assertEquals(2, spent.state().freeRefreshCount());
        assertNoEffects();
    }

    @Test
    void dayBoundaryClearsOnlyTwentyPaidUsesNotFreeTimerOrPurchasesEvenForVip() {
        long midnight = LocalDate.of(2026, 6, 9).atStartOfDay(clock.zone()).toEpochSecond();
        clock.setEpochSeconds(midnight - 600);
        jdbc.update("UPDATE game_role SET goddess_vip=13 WHERE id=?", role);
        gm.grant(token, id(), "item", 901401, 7000);
        gm.grant(token, id(), "item", 900002, 1600);
        var initial = shop.status(token);
        var state = initial;
        for (int i = 1; i <= 23; i++) {
            var receipt = shop.refresh(token, id(), i);
            assertNull(receipt.actual());
            state = receipt.state();
            assertEquals(i + 1, state.shelfVersion());
            assertEquals(Math.max(0, i - 3), state.paidRefreshUsed());
            assertEquals(7000 - state.paidRefreshUsed() * 200, quantity(901401));
        }
        reject("TALENT_SHOP_REFRESH_LIMIT", () -> shop.refresh(token, id(), 24));
        var purchased = shop.buy(token, id(), 24, 1).state();
        clock.setEpochSeconds(midnight);
        var newDay = shop.status(token);
        assertEquals(0, newDay.paidRefreshUsed());
        assertEquals(purchased.nextFreeRefreshAtSeconds(), newDay.nextFreeRefreshAtSeconds());
        assertEquals(24, newDay.shelfVersion());
        assertEquals(purchased.items(), newDay.items());
        var replaced = shop.refresh(token, id(), 24).state();
        assertEquals(1, replaced.paidRefreshUsed());
        assertFalse(replaced.items().stream().anyMatch(TalentShopService.Item::purchased));
    }

    @Test
    void commandReplayIsFrozenAcrossRefreshAndConflictsDoNotDebitTwice() {
        dualPriceShelf();
        gm.grant(token, id(), "item", 901401, 2500);
        var order = shop.buy(token, id(), 1, 1);
        var refresh = shop.refresh(token, id(), 1);
        shop.refresh(token, id(), 2);
        events.clear();
        assertEquals(order, shop.buy(token, order.requestId(), 1, 1));
        assertEquals(refresh, shop.refresh(token, refresh.requestId(), 1));
        reject("TALENT_SHOP_REQUEST_CONFLICT", () -> shop.buy(token, order.requestId(), 1, 2));
        reject("TALENT_SHOP_REQUEST_CONFLICT", () -> shop.buy(token, order.requestId(), 3, 1));
        reject("TALENT_SHOP_REQUEST_CONFLICT", () -> shop.refresh(token, order.requestId(), 1));
        reject("TALENT_SHOP_REQUEST_CONFLICT", () -> shop.refresh(token, refresh.requestId(), 3));
        reject("TALENT_SHOP_SHELF_CHANGED", () -> shop.refresh(token, id(), 1));
        reject("TALENT_SHOP_SHELF_CHANGED", () -> shop.buy(token, id(), 2, 1));
        jdbc.update("UPDATE game_talent_shop_receipt SET payload_hash=? WHERE role_id=?", "0".repeat(64), role);
        assertThrows(IllegalStateException.class, () -> shop.buy(token, order.requestId(), 1, 1));
        assertEquals(1, quantity(920001));
        assertNoEffects();
    }

    @Test
    void rejectedAndRolledBackCommandsLeaveNoSoldFlagDebitsOrCommittedPushes() {
        dualPriceShelf();
        reject("TALENT_SHOP_COST_INSUFFICIENT", () -> shop.buy(token, id(), 1, 1));
        gm.grant(token, id(), "item", 901401, 2500);
        events.clear();
        var stock = shop.status(token);
        long before = roles.revision(role);
        tx.executeWithoutResult(status -> {
            shop.buy(token, id(), 1, 1);
            shop.refresh(token, id(), 1);
            status.setRollbackOnly();
        });
        assertEquals(stock, shop.status(token));
        assertEquals(before, roles.revision(role));
        assertEquals(2500, quantity(901401));
        assertEquals(0, quantity(920001));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_talent_shop_receipt WHERE role_id=?",
                Integer.class, role));
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
    }

    @Test
    void wireRejectsForgedPriceInvalidSlotAndUnknownIdentity() {
        var context = new GameSocketContext(token, role, "local-1", id(), id(), null);
        var body = mapper.createObjectNode().put("requestId", id()).put("expectedShelfVersion", 1);
        reject("TALENT_SHOP_REQUEST_INVALID", () -> handler.handle(context, "talentShop.buy", body));
        body.put("slotIndex", 7);
        reject("TALENT_SHOP_REQUEST_INVALID", () -> handler.handle(context, "talentShop.buy", body));
        body.put("slotIndex", 1).put("price", 0);
        reject("INVALID_MESSAGE", () -> handler.handle(context, "talentShop.buy", body));
        reject("INVALID_MESSAGE", () -> handler.handle(context, "talentShop.status", body));
        reject("INVALID_MESSAGE", () -> handler.handle(context, "talentShop.refresh", body));
        assertThrows(ResponseStatusException.class, () -> shop.status("invalid"));
        assertThrows(ResponseStatusException.class, () -> shop.buy("invalid", id(), 1, 1));
        assertNoEffects();
    }

    @Test
    void startupRejectsCorruptOfferAndFourthTalentLevel() throws Exception {
        var shopJson = new ClassPathResource("gameplay/talent-shop-rules.json").getContentAsString(StandardCharsets.UTF_8);
        var talents = new ClassPathResource("gameplay/hero-talent-rules.json").getContentAsString(StandardCharsets.UTF_8);
        var price = new ByteArrayResource(shopJson.replace("1600", "1280").getBytes(StandardCharsets.UTF_8));
        var level = new ByteArrayResource(talents.replace("\"level\": 3", "\"level\": 4").getBytes(StandardCharsets.UTF_8));
        assertThrows(IllegalStateException.class, () -> new TalentShopRules(mapper, grants, price));
        assertThrows(IllegalStateException.class, () -> new HeroTalentRules(mapper, level));
    }

    /** 固定两格为同一魔石双价，其余四格仍为合法独立货号。 */
    private void dualPriceShelf() {
        shop.status(token);
        jdbc.update("DELETE FROM game_talent_shop_slot WHERE role_id=?", role);
        for (int i = 1; i <= 6; i++) {
            jdbc.update("INSERT INTO game_talent_shop_slot VALUES (?,?,?,FALSE)", role, i, i == 2 ? 41 : i);
        }
    }

    private long quantity(int item) {
        return inventory.find(role, item).map(InventoryService.Item::quantity).orElse(0L);
    }

    private void assertNoEffects() {
        assertEquals(0, events.stream(QuestProgressEvent.class).count());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private static void reject(String code, Executable action) {
        assertEquals(code, assertThrows(ResponseStatusException.class, action).getReason());
    }
}
