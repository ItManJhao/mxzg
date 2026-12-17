/** 羁绊女神的隔离数据库验收，覆盖 VIP 持有、养成扣费、同号恢复和冻结战斗取值。 */
package com.funsgamex.mxzg.goddess;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.goddess.GoddessService.Cost;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:goddess_training_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.websocket.enabled=false",
        "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
@RecordApplicationEvents
class GoddessServiceTest {
    @Autowired private ApplicationEvents events;
    /** 正常开发登录为每个测试生成独立的持久角色。 */
    @Autowired private DevelopmentLoginService login;
    /** 测试角色 VIP 前置和金币余额的夹具。 */
    @Autowired private JdbcTemplate jdbc;
    /** 生产女神状态与事务服务。 */
    @Autowired private GoddessService service;
    /** 读取实际提交的资产版本。 */
    @Autowired private RoleRepository roles;
    /** 通过生产库存服务为夹具准备和查询成本物品。 */
    @Autowired private InventoryService inventory;
    /** 给夹具准备真实库存的事务入口。 */
    @Autowired private PlatformTransactionManager transactions;

    /** 原 VIP 到档自动取得女神，默认被动与选择主动出战有不同返回值。 */
    @Test
    void derivesOwnershipAndBattleInputFromVipWithoutWritingTraining() {
        String role = player();
        assertFalse(service.current(role).goddesses().stream().anyMatch(GoddessService.Goddess::unlocked));
        assertEquals(0, service.current(role).maxHp());
        assertEquals(new GoddessService.BattleEntry(null, Map.of()), service.battleEntry(role, 0));
        rejected("GODDESS_NOT_UNLOCKED", () -> service.battleEntry(role, 10101));

        prepareWallet(role, 1, 0);
        assertEquals(List.of(10101), unlocked(role));
        assertEquals(0, service.current(role).version());
        assertEquals(476, service.current(role).maxHp());
        assertEquals(56, service.current(role).attack());
        var inactive = service.battleEntry(role, 0);
        assertNull(inactive.goddess());
        assertEquals(Map.of(), inactive.attributes());
        var active = service.battleEntry(role, 10101);
        assertEquals(200010001, active.goddess().skillId());
        assertEquals(4000, active.goddess().attack());
        assertEquals(inactive.attributes(), active.attributes());
        rejected("GODDESS_TRAINING_VIP", () -> service.train(role, id(), 0, 10101, "LEVEL"));

        prepareWallet(role, 8, 0);
        assertEquals(List.of(10101, 10201, 10301), unlocked(role));
        rejected("GODDESS_NOT_UNLOCKED", () -> service.battleEntry(role, 10501));
        prepareWallet(role, 13, 0);
        assertEquals(List.of(10101, 10201, 10301, 10401, 10501), unlocked(role));
        assertEquals(200050001, service.battleEntry(role, 10501).goddess().skillId());
    }

    /** VIP0 可读全部解锁条件，带足材料仍不能培养或指定出战，拒绝不产生持久副作用。 */
    @Test
    void vipZeroPreviewsAllGoddessesWithoutTrainingOrBattlePrivileges() {
        String role = player();
        prepareWallet(role, 0, 2_000_000);
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            inventory.credit(role, 901501, 200);
            inventory.credit(role, 901502, 1);
            inventory.credit(role, 901503, 10);
            inventory.credit(role, 901504, 50_000);
        });
        long before = roles.revision(role);
        var state = service.current(role);
        assertEquals(0, state.vipLevel());
        assertEquals(13, state.requiredTrainingVip());
        assertEquals(List.of(10101, 10201, 10301, 10401, 10501),
                state.goddesses().stream().map(GoddessService.Goddess::type).toList());
        assertEquals(List.of(1, 6, 8, 10, 13),
                state.goddesses().stream().map(GoddessService.Goddess::requiredVip).toList());
        assertEquals(List.of(), unlocked(role));
        assertEquals(List.of("VIP", "VIP", "VIP", "VIP", "VIP", "VIP"),
                state.training().stream().map(GoddessService.Training::blocked).toList());

        for (var entry : state.goddesses()) {
            rejected("GODDESS_NOT_UNLOCKED", () -> service.battleEntry(role, entry.type()));
        }
        for (var training : state.training()) {
            rejected("GODDESS_NOT_UNLOCKED", () -> service.train(role, id(), state.version(), 10101, training.operation()));
        }
        assertEquals(state, service.current(role));
        assertEquals(2_000_000, gold(role));
        assertEquals(200, quantity(role, 901501));
        assertEquals(1, quantity(role, 901502));
        assertEquals(10, quantity(role, 901503));
        assertEquals(50_000, quantity(role, 901504));
        assertEquals(before, roles.revision(role));
        assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM game_goddess_training WHERE role_id=?", Long.class, role));
        assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM game_goddess_training_receipt WHERE role_id=?", Long.class, role));
    }

    /** 钱包不足原子回滚，培养按原表扣除并共享，重试不会重复扣费。 */
    @Test
    void trainsSharedProgressAndKeepsWalletAndRetryAtomic() {
        String role = player();
        prepareWallet(role, 13, 100);
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            inventory.credit(role, 901501, 200);
            inventory.credit(role, 901502, 1);
            inventory.credit(role, 901503, 10);
            inventory.credit(role, 901504, 50_000);
        });
        long before = roles.revision(role);
        String request = id();
        rejected("GODDESS_COST_INSUFFICIENT", () -> service.train(role, request, 0, 10101, "LEVEL"));
        assertEquals(200, quantity(role, 901501));
        assertEquals(100, gold(role));
        assertEquals(before, roles.revision(role));
        assertEquals(0, service.current(role).version());

        prepareWallet(role, 13, 2_000_000);
        var first = service.train(role, request, 0, 10101, "LEVEL");
        assertEquals(before + 1, first.assetRevision());
        assertEquals(10, first.state().experience());
        assertEquals(584, first.state().maxHp());
        assertEquals(69, first.state().attack());
        assertEquals(198, quantity(role, 901501));
        assertEquals(1_995_100, gold(role));
        assertEquals(first, service.train(role, request, 0, 10101, "LEVEL"));
        rejected("GODDESS_REQUEST_CONFLICT", () -> service.train(role, request, 0, 10201, "LEVEL"));
        rejected("GODDESS_VERSION_CHANGED", () -> service.train(role, id(), 0, 10101, "LEVEL"));
        rejected("GODDESS_TRAINING_LEVEL", () -> service.train(role, id(), 1, 10101, "SKILL"));

        // 连续使用不同类型培养，第四级后可升级任一已拥有女神的共享技能。
        for (int version = 1; version < 42; version++) {
            service.train(role, id(), version, version % 2 == 0 ? 10101 : 10201, "LEVEL");
        }
        assertEquals(4, service.current(role).level());
        assertEquals(0, service.current(role).experience());
        assertEquals(4, quantity(role, 901501));
        assertEquals(1_458_060, gold(role));
        service.train(role, id(), 42, 10301, "SKILL");
        assertEquals(2, service.battleEntry(role, 10101).goddess().skillLevel());
        assertEquals(6000, service.battleEntry(role, 10101).goddess().attack());

        service.train(role, id(), 43, 10401, "REFINE");
        assertEquals(6500, service.battleEntry(role, 10101).goddess().attack());
        service.train(role, id(), 44, 10501, "BREAK");
        assertEquals(5470, service.current(role).maxHp());
        assertEquals(647, service.current(role).attack());
        assertEquals(1, service.battleEntry(role, 10101).goddess().breakLevel());
        assertEquals(0, quantity(role, 901502));
        assertEquals(0, quantity(role, 901503));
        assertEquals(0, quantity(role, 901504));
        assertEquals(1_162_060, gold(role));
        assertEquals(before + 45, roles.revision(role));
        var retry = service.train(role, request, 0, 10101, "LEVEL");
        assertEquals(first.assetRevision(), retry.assetRevision());
        assertEquals(45, retry.state().version());
    }

    /** 仅可整批提交；超限、冲突或库存不足都不改变版本和资产。 */
    @Test
    void validatesSoulQuantityAndCapacityUnderRoleLock() {
        String role = player();
        prepareWallet(role, 12, 0);
        for (String operation : List.of("SOUL", "WASH", "RESET")) {
            rejected("GODDESS_TRAINING_VIP", () -> service.train(role, id(), 0, 10101, operation));
        }
        prepareWallet(role, 13, 0);
        for (int quantity : List.of(-1, 0)) {
            invalid(() -> service.train(role, id(), 0, 10101, "SOUL", quantity));
        }
        for (String operation : List.of("LEVEL", "BREAK", "REFINE", "SKILL", "RESET", "WASH")) {
            invalid(() -> service.train(role, id(), 0, 10101, operation, 2));
        }
        var initial = service.current(role);
        assertEquals(List.of("LEVEL", "SKILL", "BREAK", "REFINE", "SOUL", "WASH"),
                initial.training().stream().map(GoddessService.Training::operation).toList());
        assertEquals(500, initial.soulHpPerPoint());
        assertEquals(50, initial.soulAttackPerPoint());
        assertEquals(30, initial.soulLimit());
        assertEquals("INITIAL", initial.reset().blocked());
        rejected("GODDESS_TRAINING_INITIAL", () -> service.train(role, id(), 0, 10101, "RESET"));
        rejected("GODDESS_TRAINING_LEVEL", () -> service.train(role, id(), 0, 10101, "WASH"));
        long before = roles.revision(role);
        rejected("GODDESS_COST_INSUFFICIENT", () -> service.train(role, id(), 0, 10101, "SOUL"));
        assertEquals(before, roles.revision(role));

        credit(role, 901811, 4930);
        long stocked = roles.revision(role);
        assertEquals(before + 1, stocked);
        String request = id();
        var first = service.train(role, request, 0, 10101, "SOUL");
        assertNull(first.actual());
        assertEquals(first, service.train(role, request, 0, 10101, "SOUL", 1));
        rejected("GODDESS_REQUEST_CONFLICT", () -> service.train(role, request, 0, 10101, "SOUL", 2));
        rejected("GODDESS_TRAINING_MAX", () -> service.train(role, id(), 1, 10101, "SOUL", Integer.MAX_VALUE));
        rejected("GODDESS_TRAINING_MAX", () -> service.train(role, id(), 1, 10101, "SOUL", 30));
        assertEquals(4929, quantity(role, 901811));
        var full = service.train(role, id(), 1, 10101, "SOUL", 29).state();
        assertEquals(30, full.soulCount());
        assertEquals("MAX", full.training().get(4).blocked());
        rejected("GODDESS_TRAINING_MAX", () -> service.train(role, id(), 2, 10101, "SOUL"));
        for (int level : List.of(2, 50)) {
            jdbc.update("UPDATE game_goddess_training SET goddess_level=? WHERE role_id=?", level, role);
            var current = service.current(role);
            int limit = level == 2 ? 130 : 4930;
            assertEquals(limit, current.soulLimit());
            var filled = service.train(role, id(), current.version(), 10101, "SOUL", limit - current.soulCount());
            assertEquals(limit, filled.state().soulCount());
            rejected("GODDESS_TRAINING_MAX", () -> service.train(role, id(), filled.state().version(), 10101, "SOUL"));
        }
        assertEquals(0, quantity(role, 901811));
        assertEquals(stocked + 4, roles.revision(role));
    }

    /** 真实逐级洗炼直至末档，首笔第二种材料不足时不能吞掉第一种。 */
    @Test
    void washesThroughEveryStepAndKeepsCumulativeAttributesAfterReset() {
        String role = player();
        prepareWallet(role, 13, 0);
        jdbc.update("UPDATE game_role SET diamonds=100 WHERE id=?", role);
        jdbc.update("INSERT INTO game_goddess_training(role_id,version,goddess_level,goddess_experience,"
                + "skill_level,break_level,refine_level) VALUES (?,1,21,0,1,0,0)", role);
        var quote = service.current(role);
        assertEquals(2, quote.training().get(5).requiredLevel());
        assertEquals(List.of(new GoddessService.Attribute(201, 100)), quote.nextWashAddAttributes());
        credit(role, 901506, 5980);
        rejected("GODDESS_COST_INSUFFICIENT", () -> service.train(role, id(), 1, 10101, "WASH"));
        assertEquals(5980, quantity(role, 901506));
        credit(role, 901505, 17980);
        var state = service.train(role, id(), 1, 10101, "WASH").state();
        assertEquals(5979, quantity(role, 901506));
        assertEquals(17976, quantity(role, 901505));
        assertEquals(quote.nextWashAddAttributes(), state.washAttributes());
        for (int level = 2; level <= 200; level++) {
            state = service.train(role, id(), level, 10101, "WASH").state();
            assertEquals(level, state.washLevel());
        }
        assertEquals(0, quantity(role, 901505));
        assertEquals(0, quantity(role, 901506));
        assertEquals("MAX", state.training().get(5).blocked());
        assertEquals(List.of(), state.nextWashAddAttributes());
        assertEquals(List.of(160L, 2000L, 2000L, 2000L, 2000L, 2000L, 2000L, 4000L, 2000L, 2000L),
                state.washAttributes().stream().map(GoddessService.Attribute::value).toList());
        rejected("GODDESS_TRAINING_MAX", () -> service.train(role, id(), 201, 10101, "WASH"));
        var reset = service.train(role, id(), 201, 10101, "RESET").state();
        assertEquals(state.washAttributes(), reset.washAttributes());
        assertEquals(200, reset.washLevel());
        assertEquals("INITIAL", reset.reset().blocked());
        rejected("GODDESS_TRAINING_INITIAL", () -> service.train(role, id(), 202, 10101, "RESET"));
    }

    /** 累计付费档跨界，失败不前移次数；仅铸魂仍能返还。 */
    @Test
    void resetsSoulAloneAtEveryPriceBoundary() {
        String role = player();
        prepareWallet(role, 13, 0);
        credit(role, 901811, 1);
        for (int count : List.of(0, 4, 5, 9, 10, 99999)) {
            long version = service.current(role).version();
            service.train(role, id(), version, 10101, "SOUL");
            int cost = count < 5 ? 100 : count < 10 ? 200 : 500;
            jdbc.update("UPDATE game_goddess_training SET reset_count=? WHERE role_id=?", count, role);
            jdbc.update("UPDATE game_role SET diamonds=? WHERE id=?", cost - 1, role);
            assertEquals(List.of(new Cost(900002, cost)), service.current(role).reset().costs());
            String request = id();
            rejected("GODDESS_COST_INSUFFICIENT", () -> service.train(role, request, version + 1, 10101, "RESET"));
            assertEquals(count, service.current(role).resetCount());
            assertEquals(0, quantity(role, 901811));
            jdbc.update("UPDATE game_role SET diamonds=? WHERE id=?", cost, role);
            var receipt = service.train(role, request, version + 1, 10101, "RESET");
            assertEquals(count + 1, receipt.state().resetCount());
            assertEquals(0, receipt.actual().wallet().diamondsAfter());
            assertEquals(1, quantity(role, 901811));
        }
    }

    /** 满级返还金币超过 int32，按实际物品与钱包变化逐项比对；回执不重发。 */
    @Test
    void refundsAllPaidInputsAndFreezesTheReceipt() {
        String role = player();
        prepareWallet(role, 13, 0);
        jdbc.update("UPDATE game_role SET diamonds=100 WHERE id=?", role);
        jdbc.update("""
                INSERT INTO game_goddess_training(role_id,version,goddess_level,goddess_experience,
                    skill_level,break_level,refine_level,soul_count,wash_level)
                VALUES (?,1,50,0,12,60,25,4930,1)
                """, role);
        long before = roles.revision(role);
        rejected("GODDESS_TRAINING_MAX", () -> service.train(role, id(), 1, 10101, "SKILL"));
        assertEquals(before, roles.revision(role));
        assertEquals(12, service.current(role).skillLevel());
        var quote = service.current(role).reset();
        String request = id();
        var receipt = service.train(role, request, 1, 10101, "RESET");
        var state = receipt.state();
        assertEquals(List.of(1, 0, 1, 0, 0, 0, 1, 1), List.of(state.level(), state.experience(), state.skillLevel(),
                state.breakLevel(), state.refineLevel(), state.soulCount(), state.washLevel(), state.resetCount()));
        assertEquals(quote.refunds(), receipt.actual().items().stream().map(i -> new Cost(i.itemId(), i.credited())).toList());
        assertEquals(11_166_086_860L, gold(role));
        assertEquals(4930, quantity(role, 901811));
        assertEquals(receipt, service.train(role, request, 1, 10101, "RESET"));
        rejected("GODDESS_REQUEST_CONFLICT", () -> service.train(role, request, 1, 10101, "LEVEL"));
        rejected("GODDESS_REQUEST_CONFLICT", () -> service.train(role, request, 2, 10101, "RESET"));
        assertEquals(receipt.assetRevision(), roles.revision(role));
        var notices = events.stream(RewardFeedbackService.Committed.class).map(RewardFeedbackService.Committed::notice)
                .filter(n -> request.equals(n.requestId())).toList();
        assertEquals(1, notices.size());
        assertEquals(request, notices.getFirst().receiptId());
        assertEquals(RewardFeedbackService.Mode.POPUP, notices.getFirst().mode());
    }

    /** 持久明细缺失或错绑角色时拒绝重放，不能重新发放弥补坏数据。 */
    @Test
    void rejectsMissingOrForeignResetPayloadWithoutRegranting() {
        String role = player();
        prepareWallet(role, 13, 0);
        credit(role, 901811, 1);
        jdbc.update("UPDATE game_role SET diamonds=500 WHERE id=?", role);
        service.train(role, id(), 0, 10101, "SOUL");
        String request = id();
        var reset = service.train(role, request, 1, 10101, "RESET");
        String update = "UPDATE game_goddess_training_receipt SET reward_payload=? WHERE role_id=? AND request_id=?";
        String payload = jdbc.queryForObject("SELECT reward_payload FROM game_goddess_training_receipt "
                + "WHERE role_id=? AND request_id=?", String.class, role, request);
        jdbc.update(update, payload.replace(role, id()), role, request);
        assertThrows(IllegalStateException.class, () -> service.train(role, request, 1, 10101, "RESET"));
        jdbc.update(update, null, role, request);
        assertThrows(IllegalStateException.class, () -> service.train(role, request, 1, 10101, "RESET"));
        assertEquals(1, quantity(role, 901811));
        assertEquals(reset.assetRevision(), roles.revision(role));
    }

    private void credit(String role, int itemId, long quantity) {
        new TransactionTemplate(transactions).executeWithoutResult(tx -> inventory.credit(role, itemId, quantity));
    }

    private void invalid(Runnable action) {
        var failure = assertThrows(ResponseStatusException.class, action::run);
        assertEquals(400, failure.getStatusCode().value());
        assertEquals("GODDESS_REQUEST_INVALID", failure.getReason());
    }

    /** 返回该角色已经实际持有的女神类型。 */
    private List<Integer> unlocked(String role) {
        return service.current(role).goddesses().stream().filter(GoddessService.Goddess::unlocked)
                .map(GoddessService.Goddess::type).toList();
    }

    /** 只在专用测试库准备对应 VIP 前置和成本余额。 */
    private void prepareWallet(String role, int vip, long gold) {
        jdbc.update("UPDATE game_role SET goddess_vip=?,gold=? WHERE id=?", vip, gold, role);
    }

    /** 普通库存扣至零仍应表现为零，不绕过生产库存读口。 */
    private long quantity(String role, int itemId) {
        return inventory.find(role, itemId).map(InventoryService.Item::quantity).orElse(0L);
    }

    /** 读取已实际提交的金币余额。 */
    private long gold(String role) {
        return jdbc.queryForObject("SELECT gold FROM game_role WHERE id=?", Long.class, role);
    }

    /** 创建合法的隔离账号并返回实际角色标识。 */
    private String player() {
        return login.login("goddess_" + id().substring(0, 8), "local-1").role().id();
    }

    /** 生成独立的幂等操作标识。 */
    private String id() {
        return UUID.randomUUID().toString();
    }

    /** 核对拒绝原因保留原有网络业务错误语义。 */
    private void rejected(String reason, Runnable action) {
        assertEquals(reason, assertThrows(ResponseStatusException.class, action::run).getReason());
    }
}
