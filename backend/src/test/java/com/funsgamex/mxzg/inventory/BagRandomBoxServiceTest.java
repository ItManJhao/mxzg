/** 随机箱回归入口。使用真实 H2 库存与发奖，固定权重位置以覆盖每个可能产物。 */
package com.funsgamex.mxzg.inventory;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroFragmentCombineService;
import com.funsgamex.mxzg.inventory.BagRandomBoxService.Receipt;
import com.funsgamex.mxzg.inventory.BagRandomBoxService.Request;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Item;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:bag_random_box;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
@RecordApplicationEvents
class BagRandomBoxServiceTest {
    private static final int HERO_PROOF_BOX = 905211;
    private static final int PROOF = 901802;
    private static final int FRAGMENT = 20005000;
    private static final int ALL_REWARDS_BOX = 900508;
    private static final int UNSUPPORTED_SPIRIT_BOX = 905214;

    @Autowired private BagRandomBoxService boxes;
    @Autowired private BagRandomBoxRules rules;
    @Autowired private DevelopmentLoginService login;
    @Autowired private HeroFragmentCombineService fragments;
    @Autowired private InventoryService inventory;
    @Autowired private RoleRepository roles;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PlatformTransactionManager transactions;
    @Autowired private ApplicationEvents events;

    private record Player(String roleId, String token, String account) {}

    /** 核对累计权重的每个边界，重复物品的三个独立权重不能提前合并。 */
    @Test
    void matchesAllOriginalWeightRanges() {
        var options = List.of(List.of(new Reward(PROOF, 1)), List.of(new Reward(PROOF, 2)),
                List.of(new Reward(PROOF, 3)), List.of(new Reward(FRAGMENT, 5)));
        assertEquals(options, rules.rewardOptions(HERO_PROOF_BOX));
        int[] endpoints = {85, 94, 95, 100};
        var box = rules.box(HERO_PROOF_BOX);
        for (int offset = 0, option = 0; offset < 100; offset++) {
            if (offset == endpoints[option]) {
                option++;
            }
            assertEquals(options.get(option), box.draw(1, drawAt(offset)), Integer.toString(offset));
        }
    }

    /** 一批内所有四种产物真实到库存，合计数量与版本准确，碎片可继续走既有合成。 */
    @Test
    void opensAllOutcomesThroughRealGrantsAndCombinesFragments() {
        var player = player();
        String instance = seed(player, HERO_PROOF_BOX, 4);
        seed(player, FRAGMENT, 45);
        long before = roles.revision(player.roleId());
        events.clear();
        var request = new Request(HERO_PROOF_BOX, instance, 4, id());
        var receipt = new TransactionTemplate(transactions).execute(status ->
                boxes.use(player.token(), request, drawAt(84, 93L, 94L, 99L)));
        assertEquals(List.of(new Item(PROOF, 6), new Item(FRAGMENT, 5)), receipt.notice().items());
        assertEquals(before + 1, receipt.notice().assetRevision());
        assertEquals(0, quantity(player, HERO_PROOF_BOX));
        assertEquals(6, quantity(player, PROOF));
        assertEquals(50, quantity(player, FRAGMENT));
        assertEquals(1, receiptCount(player));
        assertEquals(List.of(receipt.notice()), notices());
        assertEquals(1, events.stream(AssetSyncService.Changed.class).count());

        String reconnected = "Bearer " + login.login(player.account()).session().accessToken();
        events.clear();
        assertEquals(receipt, boxes.use(reconnected, request));
        assertTrue(notices().isEmpty());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        var combined = fragments.combine(reconnected, new HeroFragmentCombineService.Request(id(), FRAGMENT, 1));
        assertEquals(1, combined.actual().heroes().size());
        assertEquals(50, combined.costQuantity());
        assertEquals(0, quantity(player, FRAGMENT));
    }

    /** 原表全出模式在单次开启时发放所有配置奖励，批量按箱数放大。 */
    @Test
    void grantsAllConfiguredRewardsWithoutSampling() {
        var player = player();
        seed(player, ALL_REWARDS_BOX, 2);
        var random = mock(RandomGenerator.class);
        var receipt = new TransactionTemplate(transactions).execute(status ->
                boxes.use(player.token(), new Request(ALL_REWARDS_BOX, null, 2, id()), random));
        assertEquals(List.of(List.of(new Reward(908302, 5), new Reward(908301, 2))),
                rules.rewardOptions(ALL_REWARDS_BOX));
        assertEquals(List.of(new Item(908302, 10), new Item(908301, 4)), receipt.notice().items());
        assertEquals(0, quantity(player, ALL_REWARDS_BOX));
        verifyNoInteractions(random);
    }

    /** 验证实例、配置类型和全部可能产物，任何非法请求都不会扣箱或登记回执。 */
    @Test
    void rejectsForeignAndMismatchedInstancesInvalidInputsAndUnsupportedPools() {
        var player = player();
        var other = player();
        String otherInstance = seed(other, HERO_PROOF_BOX, 1);
        String ownedInstance = seed(player, HERO_PROOF_BOX, 1);
        seed(player, UNSUPPORTED_SPIRIT_BOX, 1);
        long before = roles.revision(player.roleId());
        events.clear();
        rejects(player, "BAG_RANDOM_BOX_INSTANCE_MISMATCH", new Request(null, otherInstance, 1, id()));
        rejects(player, "BAG_RANDOM_BOX_INSTANCE_MISMATCH", new Request(ALL_REWARDS_BOX, ownedInstance, 1, id()));
        rejects(player, "BAG_RANDOM_BOX_INVALID", new Request(null, null, 1, id()));
        rejects(player, "BAG_RANDOM_BOX_INVALID", new Request(HERO_PROOF_BOX, "", 1, id()));
        rejects(player, "BAG_RANDOM_BOX_INVALID", new Request(HERO_PROOF_BOX, null, 0, id()));
        rejects(player, "BAG_RANDOM_BOX_INVALID", new Request(HERO_PROOF_BOX, null, 1001, id()));
        rejects(player, "BAG_RANDOM_BOX_INVALID", new Request(HERO_PROOF_BOX, null, 1, "invalid"));
        rejects(player, "BAG_RANDOM_BOX_INSUFFICIENT", new Request(HERO_PROOF_BOX, null, 2, id()));
        rejects(player, "BAG_RANDOM_BOX_UNSUPPORTED", new Request(900002, null, 1, id()));
        rejects(player, "BAG_RANDOM_BOX_UNSUPPORTED", new Request(UNSUPPORTED_SPIRIT_BOX, null, 1, id()));
        assertEquals(1, quantity(player, HERO_PROOF_BOX));
        assertEquals(1, quantity(player, UNSUPPORTED_SPIRIT_BOX));
        assertEquals(before, roles.revision(player.roleId()));
        assertEquals(0, receiptCount(player));
        assertTrue(notices().isEmpty());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
    }

    /** 同一角色的并发重放得同一回执。同键在另一角色仍可独立使用。 */
    @Test
    void serializesConcurrentDuplicatesAndIsolatesRoles() throws Exception {
        var player = player();
        var other = player();
        String instance = seed(player, HERO_PROOF_BOX, 1);
        seed(other, HERO_PROOF_BOX, 1);
        long before = roles.revision(player.roleId());
        var request = new Request(null, instance, 1, id());
        var gate = new CountDownLatch(1);
        Receipt result;
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var first = executor.submit(() -> useAfter(player, request, gate));
            var second = executor.submit(() -> useAfter(player, request, gate));
            gate.countDown();
            result = first.get(10, TimeUnit.SECONDS);
            assertEquals(result, second.get(10, TimeUnit.SECONDS));
        }
        rejects(player, "BAG_RANDOM_BOX_REQUEST_CONFLICT", new Request(null, instance, 2, request.requestId()));
        assertEquals(0, quantity(player, HERO_PROOF_BOX));
        assertEquals(1, receiptCount(player));
        assertEquals(before + 1, roles.revision(player.roleId()));

        var distinct = boxes.use(other.token(), new Request(HERO_PROOF_BOX, null, 1, request.requestId()));
        assertEquals(other.roleId(), distinct.notice().roleId());
        assertNotEquals(result.notice().receiptId(), distinct.notice().receiptId());
        assertEquals(0, quantity(other, HERO_PROOF_BOX));
        assertEquals(1, receiptCount(other));
    }

    /** 回滚撤销扣箱、奖励、资产版本和回执，原业务键可重新完整处理。 */
    @Test
    void rollsBackInventoryRevisionAndReceiptWithoutPublishing() {
        var player = player();
        seed(player, HERO_PROOF_BOX, 1);
        long before = roles.revision(player.roleId());
        var request = new Request(HERO_PROOF_BOX, null, 1, id());
        events.clear();
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            boxes.use(player.token(), request, drawAt(0));
            assertEquals(1, quantity(player, PROOF));
            assertEquals(1, receiptCount(player));
            status.setRollbackOnly();
        });
        assertEquals(0, quantity(player, PROOF));
        assertEquals(1, quantity(player, HERO_PROOF_BOX));
        assertEquals(0, receiptCount(player));
        assertEquals(before, roles.revision(player.roleId()));
        assertTrue(notices().isEmpty());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        assertEquals(before + 1, boxes.use(player.token(), request).notice().assetRevision());
    }

    private Receipt useAfter(Player player, Request request, CountDownLatch gate) throws InterruptedException {
        gate.await();
        return boxes.use(player.token(), request);
    }

    private void rejects(Player player, String code, Request request) {
        assertEquals(code, assertThrows(BagRandomBoxService.Rejected.class,
                () -> boxes.use(player.token(), request)).code());
    }

    /** 测试随机源只接受原池总权重，调用越界会导致结果断言立即失败。 */
    private static RandomGenerator drawAt(long first, Long... remaining) {
        var random = mock(RandomGenerator.class);
        when(random.nextLong(100L)).thenReturn(first, remaining);
        return random;
    }

    private String seed(Player player, int item, long quantity) {
        return new TransactionTemplate(transactions).execute(status ->
                inventory.credit(player.roleId(), item, quantity).instanceId());
    }

    private long quantity(Player player, int item) {
        return inventory.find(player.roleId(), item).map(InventoryService.Item::quantity).orElse(0L);
    }

    private int receiptCount(Player player) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_bag_random_box_receipt WHERE role_id=?", Integer.class,
                player.roleId());
    }

    private List<RewardFeedbackService.Notice> notices() {
        return events.stream(RewardFeedbackService.Committed.class)
                .map(RewardFeedbackService.Committed::notice).toList();
    }

    private Player player() {
        String account = "bag_random_" + id().substring(0, 13);
        var result = login.login(account);
        return new Player(result.role().id(), "Bearer " + result.session().accessToken(), account);
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
