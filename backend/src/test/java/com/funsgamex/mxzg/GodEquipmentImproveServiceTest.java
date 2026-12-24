/** 神装洗炼、保存、回收的隔离 H2 事务回归，覆盖跨请求的候选版本、穿戴投影、回执重放与级联。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.GodEquipmentImproveService;
import com.funsgamex.mxzg.hero.GodEquipmentImproveService.RecycleRequest;
import com.funsgamex.mxzg.hero.GodEquipmentImproveService.SaveRequest;
import com.funsgamex.mxzg.hero.GodEquipmentImproveService.WashRequest;
import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.hero.GodEquipmentRepository.Item;
import com.funsgamex.mxzg.hero.GodEquipmentRepository.Modifier;
import com.funsgamex.mxzg.hero.GodEquipmentRules;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroGodEquipmentService;
import com.funsgamex.mxzg.hero.HeroGodEquipmentService.AffixRef;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.smith.SmithUpgradeService;
import com.funsgamex.mxzg.video.HeroShareSnapshot;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:hero_god_equipment;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class GodEquipmentImproveServiceTest {
    private static final int COMMON = 1040101;
    private static final int EXCELLENT = 1041101;
    private static final int RARE = 1042101;

    @Autowired private DevelopmentLoginService login;
    @Autowired private RoleRepository roles;
    @Autowired private InventoryService inventory;
    @Autowired private GodEquipmentRepository equipment;
    @Autowired private GodEquipmentRules rules;
    @Autowired private GodEquipmentImproveService improve;
    @Autowired private HeroGodEquipmentService wear;
    @Autowired private SmithUpgradeService smith;
    @Autowired private MainFormationCommandService formations;
    @Autowired private HeroBattleInputService battle;
    @Autowired private HeroShareSnapshot sharing;
    @Autowired private PlatformTransactionManager transactions;
    @Autowired private JdbcTemplate jdbc;

    private record Player(String id, String token, String hero) {}
    private record State(long revision, long gold, long diamonds, long stones, long essence, long starStones,
                         List<Item> items, int receipts) {}

    /** 锁槽序号不能重复、越界或借用品质 2。三种业务都要核对角色门槛和实例归属。 */
    @Test
    void rejectsInvalidLocksOwnershipAndRoleLevelBeforeAnyWrite() {
        var player = player();
        var plain = create(player, COMMON);
        var rare = create(player, RARE);
        var stranger = player();
        var foreign = create(stranger, EXCELLENT);
        var before = state(player);
        var other = state(stranger);
        reject("GOD_EQUIPMENT_WASH_UNAVAILABLE", () -> wash(player, plain));
        reject("GOD_EQUIPMENT_WASH_LOCK_INVALID", () -> wash(player, rare, 1, 1));
        reject("GOD_EQUIPMENT_WASH_LOCK_INVALID", () -> wash(player, rare, 0));
        reject("GOD_EQUIPMENT_WASH_LOCK_INVALID", () -> wash(player, rare, 3));
        reject("GOD_EQUIPMENT_WASH_EMPTY", () -> save(player, rare, null));
        reject("GOD_EQUIPMENT_NOT_FOUND", () -> wash(player, foreign));
        reject("GOD_EQUIPMENT_NOT_FOUND", () -> save(player, foreign, null));
        reject("GOD_EQUIPMENT_NOT_FOUND", () -> recycle(player, List.of(foreign)));
        jdbc.update("UPDATE game_role SET role_level=69 WHERE id=?", player.id());
        reject("GOD_EQUIPMENT_ROLE_LEVEL", () -> wash(player, rare));
        reject("GOD_EQUIPMENT_ROLE_LEVEL", () -> save(player, rare, null));
        reject("GOD_EQUIPMENT_ROLE_LEVEL", () -> recycle(player, List.of(rare)));
        assertEquals(before, state(player));
        assertEquals(other, state(stranger));
    }

    /** 基础材料充足但钱包任一项不足也不得留下扣费、候选或回执。 */
    @Test
    void insufficientBalancesRollBackEveryCurrency() {
        var player = player();
        var rare = create(player, RARE);
        jdbc.update("UPDATE game_role SET diamonds=199 WHERE id=?", player.id());
        var before = state(player);
        reject("NOT_ENOUGH_DIAMONDS", () -> wash(player, rare, 1, 2));
        assertEquals(before, state(player));
        jdbc.update("UPDATE game_role SET gold=99999 WHERE id=?", player.id());
        var lowGold = state(player);
        reject("NOT_ENOUGH_GOLD", () -> wash(player, rare));
        assertEquals(lowGold, state(player));
        var empty = player(0);
        var single = create(empty, EXCELLENT);
        var noStone = state(empty);
        reject("GOD_EQUIPMENT_WASH_INSUFFICIENT", () -> wash(empty, single));
        assertEquals(noStone, state(empty));
    }

    /** 不锁、锁后一槽和双锁分别扣 0/50/200 钻。锁在后面的类型也不能被第一槽抽走。 */
    @Test
    void paidWashesReplaceOneCandidateAndKeepActiveTypesUntilSave() {
        var player = player();
        var rare = create(player, RARE);
        var before = state(player);
        var first = wash(player, rare);
        assertEquals(Map.of(901814, 4L, 900001, 100000L), first.consumed().stream()
                .collect(Collectors.toMap(cost -> cost.itemId(), cost -> cost.quantity())));
        assertEquals(1, first.washNum());
        assertEquals(1, first.candidateRevision());
        assertEquals(before.revision() + 1, first.assetRevision());
        assertTrue(first.washModifiers().stream().allMatch(m -> m.level() == 2 && !m.locked()));
        var second = wash(player, rare, 2);
        assertEquals(223, second.washModifiers().getLast().type());
        assertTrue(second.washModifiers().getLast().locked());
        assertNotEquals(223, second.washModifiers().getFirst().type());
        assertFalse(second.washModifiers().getFirst().locked());
        var third = wash(player, rare, 2, 1);
        assertEquals(List.of(new Modifier(220, 4, true), new Modifier(223, 4, true)), third.washModifiers());
        var after = state(player);
        var actual = item(player, rare);
        assertEquals(third.washModifiers(), actual.washModifiers());
        assertEquals(3, actual.washNum());
        assertEquals(3, actual.candidateRevision());
        assertEquals(before.revision() + 3, after.revision());
        assertEquals(before.gold() - 300000, after.gold());
        assertEquals(before.stones() - 12, after.stones());
        assertEquals(before.diamonds() - 250, after.diamonds());
        assertEquals(List.of(new Modifier(220, 1, true), new Modifier(223, 1, true)), actual.modifiers());
        assertEquals(2, candidateRows(rare));
        reject("GOD_EQUIPMENT_WASH_STALE", () -> save(player, rare, 2));
        assertEquals(after, state(player));
        var saved = save(player, rare, null);
        assertEquals(3, saved.candidateRevision());
        assertEquals(third.washModifiers(), item(player, rare).modifiers());
        assertEquals(0, candidateRows(rare));
    }

    /** 第 19 次才到 20 级。即使只有一槽封顶，完全锁定也不能洗，部分锁仍能洗。 */
    @Test
    void fullLockRejectsEitherCurrentOrPendingMaximumAndPartialLocksStillWork() {
        var player = player();
        var rare = create(player, RARE);
        for (int turn = 1; turn <= 19; turn++) {
            var receipt = wash(player, rare, 1, 2);
            assertEquals(turn, receipt.washNum());
            assertEquals(turn, receipt.candidateRevision());
            assertEquals(turn + 1, receipt.washModifiers().getFirst().level());
        }
        jdbc.update("UPDATE game_god_equipment_wash_candidate SET modifier_level=19 WHERE instance_id=? AND position=1", rare);
        var cappedCandidate = state(player);
        reject("GOD_EQUIPMENT_WASH_MAX_LEVEL", () -> wash(player, rare, 1, 2));
        assertEquals(cappedCandidate, state(player));
        save(player, rare, 19);
        var cappedCurrent = state(player);
        reject("GOD_EQUIPMENT_WASH_MAX_LEVEL", () -> wash(player, rare, 1, 2));
        assertEquals(cappedCurrent, state(player));
        var partial = wash(player, rare, 1);
        assertEquals(20, partial.washNum());
        assertTrue(partial.washModifiers().stream().allMatch(m -> m.level() == 20));
    }

    /** 穿戴状态只在保存后改变面板、战斗输入与新镜像。旧分享和已生成战斗输入保持冻结。 */
    @Test
    void wornCandidateIsInvisibleUntilAFreeSaveRecalculatesPower() {
        var player = player();
        var ring = create(player, EXCELLENT);
        formations.save(player.token(), new MainFormationCommandService.Save(id(), 0L, 1,
                List.of(new Lineup.Slot(2, player.hero()))));
        equip(player, ring);
        var input = battle.current(player.token()).units().getFirst();
        var mirror = sharing.freeze(player.id(), player.hero());
        long attack = input.hero().panelStats().values().atk();
        var before = state(player);
        var request = new WashRequest(id(), ring, List.of(1));
        var receipt = improve.wash(player.token(), request);
        var pending = state(player);
        assertEquals(before.gold() - 50_000, pending.gold());
        assertEquals(before.stones() - 2, pending.stones());
        assertEquals(before.diamonds() - 50, pending.diamonds());
        assertEquals(1, pending.receipts());
        assertEquals(receipt, improve.wash(player.token(), request));
        reject("IDEMPOTENCY_CONFLICT", () -> improve.wash(player.token(),
                new WashRequest(request.requestId(), ring, List.of())));
        assertEquals(pending, state(player));
        assertEquals(input.attributes(), battle.current(player.token()).units().getFirst().attributes());
        assertEquals(mirror, sharing.freeze(player.id(), player.hero()));
        assertEquals(List.of(new Modifier(220, 2, true)), item(player, ring).washModifiers());

        var save = new SaveRequest(id(), ring, 1);
        var saved = improve.save(player.token(), save);
        assertEquals(saved, improve.save(player.token(), save));
        reject("IDEMPOTENCY_CONFLICT", () -> improve.save(player.token(), new SaveRequest(save.requestId(), ring, 2)));
        var applied = state(player);
        assertEquals(pending.revision() + 1, saved.assetRevision());
        assertEquals(saved.assetRevision(), applied.revision());
        assertEquals(2, applied.receipts());
        assertEquals(pending.gold(), applied.gold());
        assertEquals(pending.diamonds(), applied.diamonds());
        assertEquals(pending.stones(), applied.stones());
        var changed = battle.current(player.token()).units().getFirst();
        assertEquals(attack + 7, changed.hero().panelStats().values().atk());
        assertTrue(changed.hero().panelStats().power() > input.hero().panelStats().power());
        var frozen = sharing.freeze(player.id(), player.hero());
        assertEquals(changed.hero().panelStats().power(), frozen.hero().panelStats().power());
        assertEquals(attack, mirror.hero().panelStats().values().atk());
        assertNotEquals(mirror.attributes(), frozen.attributes());
        assertEquals(attack, input.hero().panelStats().values().atk());
        assertTrue(item(player, ring).washModifiers().isEmpty());
        assertEquals(receipt, improve.wash(player.token(), request));
        assertEquals(applied, state(player));
    }

    /** 消耗三件带候选的旧实例后只继承已生效词条，原洗次不转移，新候选可低于继承等级。 */
    @Test
    void upgradeDiscardsAllCandidatesAndAFirstWashCanLowerAnInheritedLevel() {
        var player = player();
        var ids = List.of(create(player, EXCELLENT), create(player, EXCELLENT), create(player, EXCELLENT));
        var source = ids.getFirst();
        wash(player, source, 1);
        wash(player, source, 1);
        save(player, source, 2);
        for (String equipmentId : ids) {
            wash(player, equipmentId, 1);
            assertEquals(1, candidateRows(equipmentId));
        }
        var transaction = id();
        var selected = List.of(new AffixRef(source, 1));
        var receipt = smith.upgradeGodEquipment(player.token(), transaction, ids, selected);
        assertEquals(receipt, smith.upgradeGodEquipment(player.token(), transaction, ids, selected));
        var result = item(player, receipt.result().instanceId());
        assertEquals(2, result.star());
        assertEquals(3, result.modifiers().getFirst().level());
        assertEquals(0, result.washNum());
        assertEquals(0, result.candidateRevision());
        assertTrue(result.washModifiers().isEmpty());
        ids.forEach(this::assertRemoved);
        var pending = wash(player, result.instanceId(), 1);
        assertEquals(2, pending.washModifiers().getFirst().level());
        assertEquals(3, item(player, result.instanceId()).modifiers().getFirst().level());
    }

    /** 任一非法件终止整批，含前几件的旧词条、候选、资产与回执完整保留。 */
    @Test
    void invalidBatchAndForcedRollbackCannotPartiallyDisposeEquipment() {
        var player = player();
        var first = create(player, RARE);
        wash(player, first, 1, 2);
        var second = create(player, COMMON);
        var worn = create(player, EXCELLENT);
        equip(player, worn);
        var foreign = create(player(), COMMON);
        var fifth = create(player, 1082101);
        var before = state(player);
        reject("GOD_EQUIPMENT_RECYCLE_INVALID", () -> recycle(player, List.of()));
        reject("GOD_EQUIPMENT_RECYCLE_INVALID", () -> recycle(player, List.of(first, first)));
        reject("GOD_EQUIPMENT_RECYCLE_INVALID", () -> recycle(player,
                IntStream.range(0, 201).mapToObj(i -> id()).toList()));
        reject("GOD_EQUIPMENT_RECYCLE_WORN", () -> recycle(player, List.of(first, worn)));
        reject("GOD_EQUIPMENT_NOT_FOUND", () -> recycle(player, List.of(first, id())));
        reject("GOD_EQUIPMENT_NOT_FOUND", () -> recycle(player, List.of(first, foreign)));
        reject("GOD_EQUIPMENT_RECYCLE_STAR", () -> recycle(player, List.of(first, fifth)));
        assertEquals(before, state(player));
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            recycle(player, List.of(first, second));
            assertRemoved(first);
            assertRemoved(second);
            status.setRollbackOnly();
        });
        assertEquals(before, state(player));
        assertEquals(2, candidateRows(first));
    }

    /** 冻结回执在实例消失之后仍可重放。含未保存洗次，避免退锁钻、额外发碎片或错误计入新模板。 */
    @Test
    void refundsUncommittedWashesOnceAndAllowsSingleFiveStar() {
        var player = player();
        var fifth = create(player, 1082113);
        var before = state(player);
        for (int turn = 0; turn < 3; turn++) {
            wash(player, fifth, 1, 2);
        }
        var request = new RecycleRequest(id(), List.of(fifth));
        var receipt = improve.recycle(player.token(), request);
        assertEquals(Map.of(901814, 78L, 901813, 21L, 901816, 200L, 900001, 300_000L),
                receipt.rewards().stream().collect(Collectors.toMap(reward -> reward.itemId(), reward -> reward.quantity())));
        assertEquals(receipt, improve.recycle(player.token(), request));
        reject("IDEMPOTENCY_CONFLICT", () -> improve.recycle(player.token(), new RecycleRequest(request.requestId(), List.of(id()))));
        assertRemoved(fifth);
        var after = state(player);
        assertEquals(before.gold(), after.gold());
        assertEquals(before.diamonds() - 600, after.diamonds());
        assertEquals(before.stones() + 66, after.stones());
        assertEquals(before.essence() + 21, after.essence());
        assertEquals(before.starStones() + 200, after.starStones());
        assertEquals(before.revision() + 4, after.revision());
        assertEquals(4, after.receipts());
    }

    /** 验证合法上限并让两次请求同时抵达。洗炼与整批回收均只提交一份结果。 */
    @Test
    void concurrentReplaysSerializeAndTheMaximumBatchCreditsExactlyOnce() throws Exception {
        var player = player();
        var first = create(player, RARE);
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            roles.lock(player.id());
            for (int index = 0; index < 199; index++) {
                equipment.create(player.id(), rules.require(COMMON), List.of());
            }
        });
        var before = state(player);
        var wash = new WashRequest(id(), first, List.of(1));
        race(() -> improve.wash(player.token(), wash));
        assertEquals(1, item(player, first).washNum());
        var ids = before.items().stream().map(Item::instanceId).toList();
        assertEquals(200, ids.size());
        var request = new RecycleRequest(id(), ids);
        var receipt = race(() -> improve.recycle(player.token(), request));
        assertEquals(Map.of(901814, 199 * 4 + 9 + 4L, 900001, 100_000L),
                receipt.rewards().stream().collect(Collectors.toMap(reward -> reward.itemId(), reward -> reward.quantity())));
        var after = state(player);
        assertTrue(after.items().isEmpty());
        assertEquals(before.stones() + 199 * 4 + 9, after.stones());
        assertEquals(before.gold(), after.gold());
        assertEquals(before.diamonds() - 50, after.diamonds());
        assertEquals(before.revision() + 2, after.revision());
        assertEquals(2, after.receipts());
        assertRemoved(first);
    }

    private Player player() {
        return player(500);
    }

    /** 前置只有新建合成角色和固定钱包、英雄、石头，操作均走真实服务。 */
    private Player player(int stones) {
        var signed = login.login("improve_" + id().substring(0, 16));
        var player = new Player(signed.role().id(), "Bearer " + signed.session().accessToken(), id());
        jdbc.update("UPDATE game_role SET role_level=70,gold=5000000,diamonds=10000 WHERE id=?", player.id());
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105010,1,6,0)",
                player.hero(), player.id());
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            roles.lock(player.id());
            if (stones > 0) {
                inventory.credit(player.id(), 901814, stones);
            }
            inventory.credit(player.id(), 901813, 100);
            inventory.credit(player.id(), 901816, 100);
        });
        return player;
    }

    /** 戒指初始取固定攻击、生命词条，避免面板差异断言依赖随机结果。 */
    private String create(Player player, int template) {
        var definition = rules.require(template);
        var modifiers = List.of(new Modifier(220, 1), new Modifier(223, 1)).subList(0, definition.quality() - 2);
        return new TransactionTemplate(transactions).execute(status -> {
            roles.lock(player.id());
            return equipment.create(player.id(), definition, modifiers);
        });
    }

    private void equip(Player player, String instance) {
        wear.change(player.token(), new HeroGodEquipmentService.Request(id(), player.hero(), 1,
                HeroGodEquipmentService.Action.EQUIP, instance, null));
    }

    private GodEquipmentImproveService.WashReceipt wash(Player player, String instance, Integer... locks) {
        return improve.wash(player.token(), new WashRequest(id(), instance, List.of(locks)));
    }

    private GodEquipmentImproveService.SaveReceipt save(Player player, String instance, Integer revision) {
        return improve.save(player.token(), new SaveRequest(id(), instance, revision));
    }

    private void recycle(Player player, List<String> items) {
        improve.recycle(player.token(), new RecycleRequest(id(), items));
    }

    private Item item(Player player, String instance) {
        return wear.state(player.id()).items().stream().filter(it -> it.instanceId().equals(instance)).findFirst().orElseThrow();
    }

    private State state(Player player) {
        var role = roles.findById(player.id()).orElseThrow();
        return new State(roles.revision(player.id()), role.gold(), role.diamonds(),
                quantity(player, 901814), quantity(player, 901813), quantity(player, 901816),
                equipment.list(player.id()), jdbc.queryForObject(
                "SELECT COUNT(*) FROM game_god_equipment_improve_request WHERE role_id=?", Integer.class, player.id()));
    }

    private long quantity(Player player, int item) {
        return inventory.find(player.id(), item).map(InventoryService.Item::quantity).orElse(0L);
    }

    private int candidateRows(String instance) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_god_equipment_wash_candidate WHERE instance_id=?",
                Integer.class, instance);
    }

    private void assertRemoved(String instance) {
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_god_equipment WHERE id=?", Integer.class, instance));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_god_equipment_modifier WHERE equipment_id=?",
                Integer.class, instance));
        assertEquals(0, candidateRows(instance));
    }

    private static void reject(String code, Runnable attempt) {
        assertEquals(code, assertThrows(ResponseStatusException.class, attempt::run).getReason());
    }

    /** 两条调用线程经过同一屏障，以回执相等及外部库存断言验证真正的并发重试。 */
    private static <T> T race(Supplier<T> operation) throws Exception {
        var ready = new CountDownLatch(2);
        try (var executor = Executors.newFixedThreadPool(2)) {
            java.util.concurrent.Callable<T> task = () -> {
                ready.countDown();
                assertTrue(ready.await(5, TimeUnit.SECONDS));
                return operation.get();
            };
            var first = executor.submit(task);
            var second = executor.submit(task);
            var receipt = first.get(10, TimeUnit.SECONDS);
            assertEquals(receipt, second.get(10, TimeUnit.SECONDS));
            return receipt;
        }
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
