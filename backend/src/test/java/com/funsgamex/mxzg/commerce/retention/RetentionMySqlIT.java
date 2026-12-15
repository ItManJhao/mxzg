/** MySqlIT 提供独占数据库、真实请求重叠和重启能力，福利专项只操作本次新建角色。 */
package com.funsgamex.mxzg.commerce.retention;

import static com.funsgamex.mxzg.commerce.retention.RetentionFixture.EIGHTEEN_YUAN;
import static com.funsgamex.mxzg.commerce.retention.RetentionFixture.SERVER;
import static com.funsgamex.mxzg.commerce.retention.RetentionFixture.SIX_YUAN;
import static com.funsgamex.mxzg.commerce.retention.RetentionFixture.id;
import static com.funsgamex.mxzg.commerce.retention.RetentionService.Kind.MONTHLY_SIGN_IN;
import static com.funsgamex.mxzg.commerce.retention.RetentionService.Kind.RECHARGE_DAYS_LOW;
import static com.funsgamex.mxzg.commerce.retention.RetentionService.Slot.BONUS;
import static com.funsgamex.mxzg.commerce.retention.RetentionService.Slot.PRIMARY;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.funsgamex.mxzg.commerce.retention.RetentionService.ClaimReceipt;
import com.funsgamex.mxzg.commerce.retention.RetentionService.Slot;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.Callable;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.web.server.ResponseStatusException;

public final class RetentionMySqlIT {
    private static final LocalDate DATE = LocalDate.of(2032, 1, 31);

    /** 复用 MySqlIT 中对两个真实连接同时等锁的观察。 */
    public interface IOverlap {
        <T> List<T> run(String label, List<Callable<T>> tasks) throws Exception;
    }

    private RetentionMySqlIT() {}

    /** 先核对迁移与真实并发写入，再重启数据库与应用，跨月重放两笔原始回执。 */
    public static void verify(ConfigurableApplicationContext app, IOverlap overlap,
            Callable<ConfigurableApplicationContext> restart) throws Exception {
        var before = new RetentionFixture(app);
        before.at(DATE);
        String role = before.player(13);
        before.pay(role, before.create(role, SIX_YUAN));
        assertMigration(before, role);
        var first = contest(before, role, PRIMARY, overlap);
        var bonus = contest(before, role, BONUS, overlap);
        assertEquals(2, before.status(role).monthlySignIn().signedToday());

        var second = before.create(role, EIGHTEEN_YUAN);
        long revision = before.revision(role);
        Callable<Long> pay = () -> before.pay(role, second).receipt().assetRevision();
        Callable<Long> claim = () -> before.retention.claim(SERVER, role, RECHARGE_DAYS_LOW,
                "R1", 1, PRIMARY, id()).assetRevision();
        var versions = overlap.run("retention payment + manual claim", List.of(pay, claim));
        assertEquals(List.of(revision + 1, revision + 2), versions.stream().sorted().toList());
        var state = before.status(role);
        assertEquals(2400, state.paidMinor());
        assertEquals(1, state.rechargeDaysLow().progress());
        assertEquals("CLAIMED", state.rechargeDaysLow().tiers().getFirst().state());
        assertEquals("CLAIMABLE", state.rechargeDaysHigh().tiers().getFirst().state());
        long items = before.inventory(role, 900102);

        var after = new RetentionFixture(restart.call());
        try {
            after.at(DATE.plusDays(1));
            assertEquals(first, sign(after, role, PRIMARY, first.requestId()));
            assertEquals(bonus, sign(after, role, BONUS, bonus.requestId()));
            after.pay(role, second);
            var next = after.status(role);
            assertEquals(0, next.paidMinor());
            assertEquals(0, next.monthlySignIn().progress());
            assertEquals("MAILED", next.rechargeDaysHigh().tiers().getFirst().state());
            assertEquals("CLAIMED", next.rechargeDaysLow().tiers().getFirst().state());
            assertEquals(items, after.inventory(role, 900102));
            assertEquals(revision + 2, after.revision(role));
            assertEquals(3, after.number("SELECT COUNT(*) FROM game_retention_request WHERE role_id=?", role));
            assertEquals(1, after.number("""
                    SELECT COUNT(*) FROM game_retention_entitlement e JOIN game_mail m
                    ON m.id=e.mail_id AND m.role_id=e.role_id WHERE e.role_id=? AND e.state='MAIL_SENT'
                    """, role));
        } finally {
            after.clock.reset();
        }
    }

    /** 在本批迁移后的真实 MySQL 核对版本、主键和轨道 CHECK 约束。 */
    private static void assertMigration(RetentionFixture test, String role) {
        assertEquals(1, test.number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='114' AND success=1"));
        assertThrows(DuplicateKeyException.class, () -> test.jdbc.update("""
                INSERT INTO game_retention_entitlement SELECT * FROM game_retention_entitlement
                WHERE role_id=? AND kind='RECHARGE_DAYS_LOW'
                """, role));
        var failure = assertThrows(DataAccessException.class, () -> test.jdbc.update("""
                UPDATE game_retention_recharge_track SET track='NONE' WHERE role_id=? AND track='LOW'
                """, role));
        assertEquals(3819, assertInstanceOf(SQLException.class, failure.getMostSpecificCause()).getErrorCode());
    }

    /** 两个不同请求争抢同一个签到槽，失败方只能得到已领拒绝，实际物品和资产版本各增长一次。 */
    private static ClaimReceipt contest(RetentionFixture test, String role, Slot slot, IOverlap overlap) throws Exception {
        long revision = test.revision(role);
        long items = test.inventory(role, 900102);
        Callable<ClaimReceipt> claim = () -> {
            try {
                return sign(test, role, slot, id());
            } catch (ResponseStatusException rejected) {
                assertEquals("RETENTION_ALREADY_CLAIMED", rejected.getReason());
                return null;
            }
        };
        var results = overlap.run("retention sign " + slot, List.of(claim, claim));
        var winners = results.stream().filter(Objects::nonNull).toList();
        assertEquals(1, winners.size());
        assertEquals(items + 100, test.inventory(role, 900102));
        assertEquals(revision + 1, test.revision(role));
        return winners.getFirst();
    }

    private static ClaimReceipt sign(RetentionFixture test, String role, Slot slot, String request) {
        return test.retention.claim(SERVER, role, MONTHLY_SIGN_IN, DATE.toString(), 1, slot, request);
    }
}
