/** 羁绊女神的隔离数据库验收，覆盖 VIP 持有、养成扣费、同号恢复和冻结战斗取值。 */
package com.funsgamex.mxzg.goddess;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:goddess_training_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.websocket.enabled=false",
        "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class GoddessServiceTest {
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
        assertEquals(Map.of(223, 476L, 220, 56L), inactive.attributes());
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
        assertEquals(List.of("VIP", "VIP", "VIP", "VIP"),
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
