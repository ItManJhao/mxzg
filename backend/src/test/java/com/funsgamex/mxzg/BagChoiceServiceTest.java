/** 独立 H2 库验证背包自选箱的真实扣除、英雄实例、请求回执和提交后通知。 */
package com.funsgamex.mxzg;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.CommerceOrders;
import com.funsgamex.mxzg.commerce.SandboxPaymentSocketHandler;
import com.funsgamex.mxzg.commerce.triggergift.TriggerGiftService;
import com.funsgamex.mxzg.hero.HeroGrantService;
import com.funsgamex.mxzg.inventory.BagChoiceRules;
import com.funsgamex.mxzg.inventory.BagChoiceService;
import com.funsgamex.mxzg.inventory.BagChoiceService.Receipt;
import com.funsgamex.mxzg.inventory.BagChoiceService.Request;
import com.funsgamex.mxzg.inventory.BagRandomBoxService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.role.GameplayTriggerFact;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.random.RandomGenerator;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:bag_choice;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.commerce.sandbox.enabled=true"
})
@ActiveProfiles("local")
@RecordApplicationEvents
class BagChoiceServiceTest {
    private static final int ELEMENTAL_BOOK = 905301;
    private static final int LIGHT_DARK_BOOK = 905302;
    private static final int FIXED_ELEMENTAL_BOOK = 905303;
    private static final int FIXED_LIGHT_DARK_BOOK = 905304;

    @Autowired private BagChoiceService choices;
    @Autowired private BagChoiceRules rules;
    @Autowired private BagRandomBoxService randomBoxes;
    @Autowired private DevelopmentLoginService login;
    @Autowired private RoleRepository roles;
    @Autowired private InventoryService inventory;
    @Autowired private HeroGrantService heroes;
    @Autowired private RewardGrantService grants;
    @Autowired private TriggerGiftService triggerGifts;
    @Autowired private CommerceOrders orders;
    @Autowired private SandboxPaymentSocketHandler sandbox;
    @Autowired private GameClock clock;
    @Autowired private ObjectMapper mapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PlatformTransactionManager transactions;
    @Autowired private ApplicationEvents events;

    /** 新登录建立独立角色会话，重登时保留角色和原请求编号。 */
    private record Player(String serverId, String roleId, String token, String account) {}

    /** 三系和光暗各用运行表配置的原始编号兑换，重登时原实例和回执仍然可读取。 */
    @Test
    void redeemsBothBooksAndReplaysTheirOriginalReceipts() {
        var player = player();
        seed(player, ELEMENTAL_BOOK, 1);
        seed(player, LIGHT_DARK_BOOK, 1);
        long before = roles.revision(player.roleId());
        events.clear();

        var elemental = request(ELEMENTAL_BOOK, 1);
        var lightDark = request(LIGHT_DARK_BOOK, 22);
        var first = choices.redeem(player.token(), elemental);
        var second = choices.redeem(player.token(), lightDark);
        assertHero(player, elemental, first, 10105023, before + 1);
        assertHero(player, lightDark, second, 10405017, before + 2);
        assertEquals(0, quantity(player, ELEMENTAL_BOOK));
        assertEquals(0, quantity(player, LIGHT_DARK_BOOK));
        assertEquals(2, receiptCount(player));
        assertEquals(List.of(first.rewards(), second.rewards()), notices());
        assertEquals(2, events.stream(AssetSyncService.Changed.class).count());

        var restored = "Bearer " + login.login(player.account()).session().accessToken();
        long restoredRevision = roles.revision(player.roleId());
        events.clear();
        assertEquals(first, choices.redeem(restored, elemental));
        assertEquals(second, choices.redeem(restored, lightDark));
        assertRejected(player, "BAG_CHOICE_REQUEST_CONFLICT",
                new Request(ELEMENTAL_BOOK, 1, 2, elemental.requestId()));
        assertEquals(restoredRevision, roles.revision(player.roleId()));
        assertTrue(notices().isEmpty());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
    }

    /** 成长礼包可直发固定神装，不解锁旧自选箱的 48 个选项和两只随机箱。 */
    @Test
    void fixedGodEquipmentRewardsDoNotUnlockLegacyBoxes() {
        var player = player();
        var choiceBoxes = Map.of(905306, 73, 905307, 89, 905308, 107);
        var boxes = List.of(905306, 905307, 905308, 905214, 905305);
        boxes.forEach(box -> seed(player, box, 1));
        long before = roles.revision(player.roleId());
        events.clear();

        choiceBoxes.forEach((box, firstOption) -> {
            for (int index = firstOption; index < firstOption + 16; index++) {
                assertRejected(player, "BAG_CHOICE_UNSUPPORTED", request(box, index));
            }
        });
        for (int box : List.of(905214, 905305)) {
            var request = new BagRandomBoxService.Request(box, null, 1, id());
            assertEquals("BAG_RANDOM_BOX_UNSUPPORTED", assertThrows(BagRandomBoxService.Rejected.class,
                    () -> randomBoxes.use(player.token(), request)).code());
        }

        boxes.forEach(box -> assertEquals(1, quantity(player, box)));
        assertEquals(before, roles.revision(player.roleId()));
        assertEquals(0, receiptCount(player));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_bag_random_box_receipt WHERE role_id=?",
                Integer.class, player.roleId()));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_god_equipment WHERE role_id=?",
                Integer.class, player.roleId()));
        assertTrue(notices().isEmpty());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
    }

    /** 非法配置、错误数量、满员和库存不足都不写回执、不消耗原物品。 */
    @Test
    void rejectsWrongGroupQuantityAndFullRosterWithoutAssetChanges() {
        var player = player();
        seed(player, ELEMENTAL_BOOK, 2);
        seedHero(player);
        long before = roles.revision(player.roleId());
        events.clear();
        assertRejected(player, "BAG_CHOICE_INVALID_OPTION", request(ELEMENTAL_BOOK, 22));
        assertRejected(player, "BAG_CHOICE_INVALID_OPTION", request(ELEMENTAL_BOOK, 999));
        assertRejected(player, "BAG_CHOICE_INVALID", new Request(ELEMENTAL_BOOK, 0, 1, id()));
        assertRejected(player, "BAG_CHOICE_INVALID", new Request(ELEMENTAL_BOOK, 2, 1, id()));
        assertRejected(player, "BAG_CHOICE_UNSUPPORTED", request(900002, 1));
        assertRejected(player, "BAG_CHOICE_INSUFFICIENT", request(LIGHT_DARK_BOOK, 22));

        int occupied = heroCount(player);
        jdbc.update("UPDATE game_role SET hero_capacity=? WHERE id=?", occupied, player.roleId());
        assertRejected(player, "BAG_CHOICE_CAPACITY_FULL", request(ELEMENTAL_BOOK, 1));
        assertEquals(occupied, heroCount(player));
        assertEquals(2, quantity(player, ELEMENTAL_BOOK));
        assertEquals(before, roles.revision(player.roleId()));
        assertEquals(0, receiptCount(player));
        assertTrue(notices().isEmpty());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
    }

    /** 同一配置通路支持普通奖励，名册满员不会拦截不产生英雄的选项。 */
    @Test
    void usesConfiguredStackRewardWithoutApplyingHeroCapacity() {
        var player = player();
        seed(player, 900505, 1);
        seedHero(player);
        int occupied = heroCount(player);
        jdbc.update("UPDATE game_role SET hero_capacity=? WHERE id=?", occupied, player.roleId());

        var receipt = choices.redeem(player.token(), request(900505, 105));
        assertEquals(List.of(new RewardFeedbackService.Item(908301, 16)), receipt.rewards().items());
        assertEquals(16, quantity(player, 908301));
        assertEquals(0, quantity(player, 900505));
        assertEquals(occupied, heroCount(player));
    }

    /** 在售周礼包的四个自选箱逐个兑换原始选项，核对堆叠或英雄实例的真实到账。 */
    @Test
    void redeemsEveryOptionInListedWeeklyPackBoxes() {
        assertListedOptions(905215, 64, 9, false);
        assertListedOptions(905311, 128, 5, false);
        assertListedOptions(908407, 181, 3, false);
        assertListedOptions(LIGHT_DARK_BOOK, 22, 19, true);
    }

    /** 两种触发礼包的 23 个选项分别购买、实际扣箱并生成策划表指定的五星英雄。 */
    @Test
    void buysAndOpensEveryFixedHeroCardThroughTheTriggerGift() {
        assertFixedBoxOptions(102, FIXED_ELEMENTAL_BOOK, 3000, 41, List.of(
                10104004, 10104005, 10104012, 10104016, 10104017,
                10204004, 10204005, 10204012, 10204016, 10204017,
                10304004, 10304005, 10304012, 10304016, 10304017));
        assertFixedBoxOptions(103, FIXED_LIGHT_DARK_BOOK, 6800, 56, List.of(
                10404002, 10404003, 10404012, 10404013,
                10504002, 10505008, 10504012, 10504013));
    }

    /** 固定星级选项满员时不扣箱、不发奖，扩容后可以用同一请求重新兑换。 */
    @Test
    void keepsPurchasedFixedHeroBoxWhenRosterIsFull() {
        var player = player();
        buyFixedBox(player, 102, FIXED_ELEMENTAL_BOOK, 3000);
        int occupied = heroCount(player);
        jdbc.update("UPDATE game_role SET hero_capacity=? WHERE id=?", occupied, player.roleId());
        long revision = roles.revision(player.roleId());
        long gold = roles.findById(player.roleId()).orElseThrow().gold();
        var request = request(FIXED_ELEMENTAL_BOOK, 41);
        events.clear();

        assertThrows(IllegalArgumentException.class, () -> new TransactionTemplate(transactions).executeWithoutResult(
                status -> grants.grant(player.roleId(), List.of(new RewardGrantService.Reward(900001, 12),
                        new RewardGrantService.Reward(30104004, 1)),
                        new RewardGrantService.Context(clock.epochSeconds(), 0), RandomGenerator.getDefault())));
        assertRejected(player, "BAG_CHOICE_CAPACITY_FULL", request);
        assertEquals(1, quantity(player, FIXED_ELEMENTAL_BOOK));
        assertEquals(occupied, heroCount(player));
        assertEquals(0, receiptCount(player));
        assertEquals(revision, roles.revision(player.roleId()));
        assertEquals(gold, roles.findById(player.roleId()).orElseThrow().gold());
        assertTrue(notices().isEmpty());

        jdbc.update("UPDATE game_role SET hero_capacity=? WHERE id=?", occupied + 1, player.roleId());
        assertHero(player, request, choices.redeem(player.token(), request), 10104004, revision + 1);
    }

    /** 混合计划的普通英雄和固定星级英雄共用剩余席位，普通英雄专属计划沿用原发放规则。 */
    @Test
    void checksTheWholeMixedHeroRewardBeforeGrantingInEitherOrder() {
        var player = player();
        seedHero(player);
        int occupied = heroCount(player);
        jdbc.update("UPDATE game_role SET hero_capacity=? WHERE id=?", occupied + 1, player.roleId());
        long revision = roles.revision(player.roleId());
        var tx = new TransactionTemplate(transactions);
        var context = new RewardGrantService.Context(clock.epochSeconds(), 0);
        var random = RandomGenerator.getDefault();
        var normal = new RewardGrantService.Reward(10105023, 1);
        var card = new RewardGrantService.Reward(30104004, 1);
        events.clear();

        for (var rewards : List.of(List.of(card, normal), List.of(normal, card))) {
            var rejection = assertThrows(IllegalArgumentException.class,
                    () -> tx.execute(status -> grants.grant(player.roleId(), rewards, context, random)));
            assertEquals("英雄名册剩余容量不足", rejection.getMessage());
            assertEquals(occupied, heroCount(player));
            assertEquals(revision, roles.revision(player.roleId()));
        }
        assertEquals(0, events.stream(GameplayTriggerFact.class).count());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());

        var actual = tx.execute(status -> grants.grant(player.roleId(),
                List.of(new RewardGrantService.Reward(normal.itemId(), 2)), context, random));
        assertEquals(2, actual.heroes().size());
        assertEquals(occupied + 2, heroCount(player));
        assertEquals(revision + 1, roles.revision(player.roleId()));
    }

    /** 并发同键通过角色行锁只占一次槽和扣一本，同一回执可由两个调用者恢复。 */
    @Test
    void serializesIdenticalConcurrentRequests() throws Exception {
        var player = player();
        seed(player, ELEMENTAL_BOOK, 2);
        long before = roles.revision(player.roleId());
        int occupied = heroCount(player);
        jdbc.update("UPDATE game_role SET hero_capacity=? WHERE id=?", occupied + 1, player.roleId());
        var request = request(ELEMENTAL_BOOK, 1);
        var gate = new CountDownLatch(1);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var first = executor.submit(() -> redeemAfter(player, request, gate));
            var second = executor.submit(() -> redeemAfter(player, request, gate));
            gate.countDown();
            assertEquals(first.get(), second.get());
        }
        assertRejected(player, "BAG_CHOICE_CAPACITY_FULL", request(ELEMENTAL_BOOK, 2));
        assertEquals(occupied + 1, heroCount(player));
        assertEquals(1, quantity(player, ELEMENTAL_BOOK));
        assertEquals(1, receiptCount(player));
        assertEquals(before + 1, roles.revision(player.roleId()));
    }

    /** 发奖后模拟外层撤销，库存、英雄、版本和回执一起回滚且无提交后通知。 */
    @Test
    void rollsBackGrantIfTransactionDoesNotCommit() {
        var player = player();
        seed(player, LIGHT_DARK_BOOK, 1);
        var request = request(LIGHT_DARK_BOOK, 22);
        long before = roles.revision(player.roleId());
        int occupied = heroCount(player);
        events.clear();
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            choices.redeem(player.token(), request);
            assertEquals(1, receiptCount(player));
            assertEquals(occupied + 1, heroCount(player));
            status.setRollbackOnly();
        });

        assertEquals(0, receiptCount(player));
        assertEquals(occupied, heroCount(player));
        assertEquals(1, quantity(player, LIGHT_DARK_BOOK));
        assertEquals(before, roles.revision(player.roleId()));
        assertTrue(notices().isEmpty());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        assertHero(player, request, choices.redeem(player.token(), request), 10405017, before + 1);
    }

    /** 回执英雄的身份和初始星级须能对应真实持久实例。 */
    private void assertHero(Player player, Request request, Receipt receipt, int heroId, long revision) {
        assertEquals(player.serverId(), receipt.serverId());
        assertEquals(player.roleId(), receipt.roleId());
        assertEquals(request.itemId(), receipt.itemId());
        assertEquals(request.quantity(), receipt.quantity());
        assertEquals(request.optionIndex(), receipt.optionIndex());
        assertEquals(revision, receipt.assetRevision());
        assertEquals(revision, receipt.rewards().assetRevision());
        assertEquals(request.requestId(), receipt.rewards().requestId());
        assertEquals(List.of(new RewardFeedbackService.Item(heroId, 1)), receipt.rewards().items());
        assertEquals(1, receipt.rewards().heroes().size());
        var hero = receipt.rewards().heroes().getFirst();
        assertEquals(heroId, hero.templateId());
        assertEquals(5, hero.star());
        assertEquals(1, hero.level());
        assertEquals(0, hero.stage());
        int found = jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_hero WHERE id=? AND role_id=? AND template_id=? AND star=5
                AND hero_level=1 AND stage=0
                """, Integer.class, hero.instanceId(), player.roleId(), heroId);
        assertEquals(1, found);
    }

    /** 对照原选项序号和同源规则，每次只兑换一本并核验持久到账。 */
    private void assertListedOptions(int box, int firstOption, int expectedOptions, boolean grantsHero) {
        var player = player();
        var options = rules.rewardOptions(box);
        assertEquals(expectedOptions, options.size());
        seed(player, box, expectedOptions);
        long revision = roles.revision(player.roleId());
        for (int index = 0; index < expectedOptions; index++) {
            var expected = options.get(index).getFirst();
            assertEquals(1, options.get(index).size());
            int item = expected.itemId();
            long before = grantsHero ? 0 : quantity(player, item);
            var request = request(box, firstOption + index);
            var receipt = choices.redeem(player.token(), request);
            if (grantsHero) {
                assertHero(player, request, receipt, item, revision + index + 1);
            } else {
                assertEquals(List.of(new RewardFeedbackService.Item(item, expected.quantity())),
                        receipt.rewards().items());
                assertEquals(before + expected.quantity(), quantity(player, item));
            }
        }
        assertEquals(0, quantity(player, box));
        assertEquals(expectedOptions, receiptCount(player));
        assertEquals(revision + expectedOptions, roles.revision(player.roleId()));
    }

    /** 每个选项用独立角色从真实五星事实触发商品，保留各自的日限和持久回执。 */
    private void assertFixedBoxOptions(int sku, int box, long priceMinor, int firstOption, List<Integer> templates) {
        var configuredOptions = rules.rewardOptions(box);
        assertEquals(templates.size(), configuredOptions.size());
        for (int index = 0; index < templates.size(); index++) {
            var player = player();
            buyFixedBox(player, sku, box, priceMinor);
            long revision = roles.revision(player.roleId());
            int occupied = heroCount(player);
            int cardItem = configuredOptions.get(index).getFirst().itemId();
            var request = request(box, firstOption + index);
            events.clear();

            var receipt = choices.redeem(player.token(), request);
            assertHero(player, request, receipt, templates.get(index), revision + 1);
            assertEquals(receipt, choices.redeem(player.token(), request));
            assertEquals(0, quantity(player, box));
            assertEquals(0, quantity(player, cardItem));
            assertEquals(occupied + 1, heroCount(player));
            assertEquals(1, receiptCount(player));
            assertEquals(revision + 1, roles.revision(player.roleId()));
            assertEquals(List.of(receipt.rewards()), notices());
            var hero = receipt.rewards().heroes().getFirst();
            assertEquals(List.of(new GameplayTriggerFact(player.roleId(), GameplayTriggerFact.Source.HERO_ACQUIRED,
                            hero.instanceId(), 0, 5)), events.stream(GameplayTriggerFact.class).toList());
            assertEquals(1, events.stream(AssetSyncService.Changed.class).count());
        }
    }

    /** 用真实购买和沙盒验付入口发放自选箱，校验持久奖励只需领取一次。 */
    private void buyFixedBox(Player player, int sku, int box, long priceMinor) {
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", clock.epochSeconds() - 86_400,
                player.serverId());
        jdbc.update("UPDATE game_role SET role_level=5 WHERE id=?", player.roleId());
        seedHero(player);
        var offer = triggerGifts.status(player.serverId(), player.roleId()).offers().stream()
                .filter(candidate -> candidate.skuId() == sku).findFirst().orElseThrow();
        assertEquals(0, quantity(player, box));
        var order = orders.createOrder(player.serverId(), player.roleId(), offer.productId(),
                orders.catalog(player.serverId(), player.roleId(), true).catalogVersion(), id(), true, offer.offerId());
        assertEquals(priceMinor, order.priceMinor());
        var context = new GameSocketContext("", player.roleId(), player.serverId(), id(), id(), null);
        var proof = mapper.<JsonNode>valueToTree(Map.of("orderId", order.orderId(),
                "sandboxToken", order.sandboxToken(), "outcome", "SUCCESS"));
        var paid = mapper.<JsonNode>valueToTree(sandbox.handle(context, "commerce.sandbox.confirm", proof));
        assertEquals("FULFILLED", paid.path("order").path("status").asString());
        assertEquals(paid, mapper.<JsonNode>valueToTree(sandbox.handle(context, "commerce.sandbox.confirm", proof)));
        assertEquals(1, quantity(player, box));
    }

    private void assertRejected(Player player, String code, Request request) {
        assertEquals(code, assertThrows(BagChoiceService.Rejected.class,
                () -> choices.redeem(player.token(), request)).code());
    }

    private Receipt redeemAfter(Player player, Request request, CountDownLatch gate) throws InterruptedException {
        gate.await();
        return choices.redeem(player.token(), request);
    }

    private static Request request(int item, int index) {
        return new Request(item, 1, index, id());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private Player player() {
        String account = "bag_choice_" + id().substring(0, 16);
        var created = login.login(account);
        return new Player(created.role().serverId(), created.role().id(),
                "Bearer " + created.session().accessToken(), account);
    }

    private void seed(Player player, int item, long quantity) {
        new TransactionTemplate(transactions).executeWithoutResult(status ->
                inventory.credit(player.roleId(), item, quantity));
    }

    /** 新角色的初始名册可以为空，写入真实英雄后才设为最小满员容量。 */
    private void seedHero(Player player) {
        new TransactionTemplate(transactions).executeWithoutResult(status ->
                heroes.grant(player.roleId(), 10105023, 1));
    }

    private long quantity(Player player, int item) {
        return inventory.find(player.roleId(), item).map(InventoryService.Item::quantity).orElse(0L);
    }

    private int heroCount(Player player) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_hero WHERE role_id=?", Integer.class, player.roleId());
    }

    private int receiptCount(Player player) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_bag_choice_receipt WHERE server_id=? AND role_id=?",
                Integer.class, player.serverId(), player.roleId());
    }

    private List<RewardFeedbackService.Notice> notices() {
        return events.stream(RewardFeedbackService.Committed.class)
                .map(RewardFeedbackService.Committed::notice).toList();
    }
}
