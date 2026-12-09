/** 独立 H2 库验证背包自选箱的真实扣除、英雄实例、请求回执和提交后通知。 */
package com.funsgamex.mxzg;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroGrantService;
import com.funsgamex.mxzg.inventory.BagChoiceRules;
import com.funsgamex.mxzg.inventory.BagChoiceService;
import com.funsgamex.mxzg.inventory.BagChoiceService.Receipt;
import com.funsgamex.mxzg.inventory.BagChoiceService.Request;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:bag_choice;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
@RecordApplicationEvents
class BagChoiceServiceTest {
    private static final int ELEMENTAL_BOOK = 905301;
    private static final int LIGHT_DARK_BOOK = 905302;

    @Autowired private BagChoiceService choices;
    @Autowired private BagChoiceRules rules;
    @Autowired private DevelopmentLoginService login;
    @Autowired private RoleRepository roles;
    @Autowired private InventoryService inventory;
    @Autowired private HeroGrantService heroes;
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
        int found = jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_hero WHERE id=? AND role_id=? AND template_id=? AND star=5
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
