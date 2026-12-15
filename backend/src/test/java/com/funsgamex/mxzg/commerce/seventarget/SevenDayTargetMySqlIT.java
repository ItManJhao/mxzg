/** 使用 MySqlIT 的独占数据库、锁等待探针和真实重启流程验证七日目标交易。 */
package com.funsgamex.mxzg.commerce.seventarget;

import static com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetFixture.SERVER;
import static com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetFixture.id;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetService.ClaimReceipt;
import java.sql.SQLException;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.Callable;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.web.server.ResponseStatusException;

public final class SevenDayTargetMySqlIT {
    public interface IOverlap {
        <T> List<T> run(String label, List<Callable<T>> tasks) throws Exception;
    }

    private SevenDayTargetMySqlIT() {}

    /** 同角色异号抢购、抢箱，随后支付和手领重叠。重启数据库后验证新轮不受旧回执影响。 */
    public static void verify(ConfigurableApplicationContext app, IOverlap overlap,
                              Callable<ConfigurableApplicationContext> restart) throws Exception {
        var f = new SevenDayTargetFixture(app);
        Long opened = f.jdbc.queryForObject("SELECT opened_at_seconds FROM game_server WHERE id=?", Long.class, SERVER);
        f.open();
        String role = f.player(20);
        assertEquals(1, f.number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='115' AND success=1"));
        assertThrows(DuplicateKeyException.class, () -> f.jdbc.update("""
                INSERT INTO game_seven_target_round SELECT * FROM game_seven_target_round WHERE role_id=?
                """, role));
        var error = assertThrows(DataAccessException.class, () -> f.jdbc.update(
                "UPDATE game_seven_target_round SET current_day=8 WHERE role_id=?", role));
        assertEquals(3819, assertInstanceOf(SQLException.class, error.getMostSpecificCause()).getErrorCode());

        long before = f.diamonds(role);
        long revision = f.revision(role);
        var deal = race(overlap, "target deal", () -> f.task(role, 17, 150, id()));
        assertEquals(before - 150, f.diamonds(role));
        assertEquals(revision + 1, f.revision(role));
        assertEquals(30, f.inventory(role, 20104005));
        f.day(2);
        f.received(role, 2, 21);
        long item = f.inventory(role, 900402);
        var box = race(overlap, "target box", () -> f.box(role, 1, id()));
        assertEquals(item + 5, f.inventory(role, 900402));
        assertEquals(20, box.status().score());
        assertEquals(revision + 2, f.revision(role));

        var order = f.order(role, 1);
        Callable<Long> pay = () -> f.pay(role, order).receipt().assetRevision();
        Callable<Long> claim = () -> f.task(role, 1, 0, id()).assetRevision();
        var results = overlap.run("target payment + claim", List.of(pay, claim));
        assertEquals(List.of(revision + 3, revision + 4), results.stream().sorted().toList());
        assertEquals(21, f.status(role).score());
        assertEquals(600, f.number("SELECT paid_minor FROM game_seven_target_round WHERE role_id=?", role));

        var restored = new SevenDayTargetFixture(restart.call());
        try {
            restored.day(22);
            assertEquals(0, restored.status(role).score());
            assertEquals(deal, restored.task(role, 17, 150, deal.requestId()));
            assertEquals(box, restored.box(role, 1, box.requestId()));
            assertEquals(revision + 4, restored.revision(role));
            assertEquals(3, restored.number("SELECT COUNT(*) FROM game_seven_target_request WHERE role_id=?", role));
            assertEquals(0, restored.number("SELECT paid_minor FROM game_seven_target_round WHERE role_id=? AND round_id=2", role));
        } finally {
            restored.clock.reset();
            restored.jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", opened, SERVER);
        }
    }

    private static ClaimReceipt race(IOverlap overlap, String label, Callable<ClaimReceipt> request) throws Exception {
        Callable<ClaimReceipt> contestant = () -> {
            try {
                return request.call();
            } catch (ResponseStatusException failure) {
                assertEquals("SEVEN_DAY_TARGET_ALREADY_CLAIMED", failure.getReason());
                return null;
            }
        };
        var success = overlap.run(label, List.of(contestant, contestant)).stream().filter(Objects::nonNull).toList();
        assertEquals(1, success.size());
        return success.getFirst();
    }
}
