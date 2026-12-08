/** 基金权益、领取账本与补信状态的 SQL 持久化。所有写入在当前区服角色行锁内完成。 */
package com.funsgamex.mxzg.commerce.fund;

import com.funsgamex.mxzg.reward.RewardReceiptPayloads.Frozen;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class FundRepository {
    record GrowthPurchase(String pendingOrderId, String purchaseOrderId) {}

    record Cycle(long cycleId, long windowStartsAt, long windowEndsAt, Long settlesAt) {
        long endsAt() {
            return settlesAt == null ? windowEndsAt : settlesAt;
        }

        boolean purchaseOpen(long now) {
            return now >= windowStartsAt && now < windowEndsAt;
        }
    }

    record MonthPurchase(String productId, String pendingOrderId, String purchaseOrderId, LocalDate purchasedOn,
                         int claimedDays, boolean pendingSettlement, Long settledAt) {}

    record Claim(String productId, long cycleId, int tierId, String receiptId, long assetVersion, Frozen payload) {}

    private final JdbcTemplate jdbc;

    /** 使用业务库连接，调用方负责开启事务和取得角色锁。 */
    FundRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 同时验证角色归属并取得基金全用例共用的首个行锁。 */
    Integer roleLevel(String serverId, String roleId, boolean lock) {
        return jdbc.query("SELECT role_level FROM game_role WHERE server_id=? AND id=?" + (lock ? " FOR UPDATE" : ""),
                (row, index) -> row.getInt(1), serverId, roleId).stream().findFirst().orElse(null);
    }

    GrowthPurchase growth(String serverId, String roleId) {
        return jdbc.query("""
                SELECT pending_order_id,purchase_order_id FROM game_fund_growth_purchase
                WHERE server_id=? AND role_id=?
                """, (row, index) -> new GrowthPurchase(row.getString(1), row.getString(2)), serverId, roleId)
                .stream().findFirst().orElse(null);
    }

    void reserveGrowth(String serverId, String roleId, String orderId) {
        jdbc.update("INSERT INTO game_fund_growth_purchase (server_id,role_id,pending_order_id) VALUES (?,?,?)",
                serverId, roleId, orderId);
    }

    void releaseGrowth(String serverId, String roleId, String orderId) {
        requireUpdated(jdbc.update("""
                DELETE FROM game_fund_growth_purchase WHERE server_id=? AND role_id=? AND pending_order_id=?
                """, serverId, roleId, orderId));
    }

    void activateGrowth(String serverId, String roleId, String orderId, long now) {
        requireUpdated(jdbc.update("""
                UPDATE game_fund_growth_purchase SET pending_order_id=NULL,purchase_order_id=?,purchased_at=?
                WHERE server_id=? AND role_id=? AND pending_order_id=?
                """, orderId, now, serverId, roleId, orderId));
    }

    Set<Integer> growthClaims(String serverId, String roleId) {
        return new HashSet<>(jdbc.queryForList("""
                SELECT growth_tier_id FROM game_fund_claim WHERE server_id=? AND role_id=? AND growth_tier_id IS NOT NULL
                """, Integer.class, serverId, roleId));
    }

    Cycle latestCycle(String serverId, String roleId) {
        return jdbc.query("""
                SELECT cycle_id,window_starts_at,window_ends_at,settles_at FROM game_fund_cycle
                WHERE server_id=? AND role_id=? ORDER BY cycle_id DESC LIMIT 1
                """, (row, index) -> new Cycle(row.getLong(1), row.getLong(2), row.getLong(3),
                row.getObject(4, Long.class)), serverId, roleId).stream().findFirst().orElse(null);
    }

    void insertCycle(String serverId, String roleId, Cycle cycle) {
        jdbc.update("""
                INSERT INTO game_fund_cycle (server_id,role_id,cycle_id,window_starts_at,window_ends_at)
                VALUES (?,?,?,?,?)
                """, serverId, roleId, cycle.cycleId(), cycle.windowStartsAt(), cycle.windowEndsAt());
    }

    void extendSettlement(String serverId, String roleId, long cycleId, long settlesAt) {
        requireUpdated(jdbc.update("""
                UPDATE game_fund_cycle SET settles_at=? WHERE server_id=? AND role_id=? AND cycle_id=?
                """, settlesAt, serverId, roleId, cycleId));
    }

    List<MonthPurchase> months(String serverId, String roleId, long cycleId) {
        return jdbc.query("""
                SELECT product_id,pending_order_id,purchase_order_id,purchased_on,claimed_days,pending_settlement,settled_at
                FROM game_fund_month_purchase WHERE server_id=? AND role_id=? AND cycle_id=? ORDER BY product_id
                """, (row, index) -> new MonthPurchase(row.getString(1), row.getString(2), row.getString(3),
                row.getObject(4, LocalDate.class), row.getInt(5), row.getBoolean(6), row.getObject(7, Long.class)),
                serverId, roleId, cycleId);
    }

    void reserveMonth(String serverId, String roleId, long cycleId, String productId, String orderId) {
        jdbc.update("""
                INSERT INTO game_fund_month_purchase (server_id,role_id,cycle_id,product_id,pending_order_id)
                VALUES (?,?,?,?,?)
                """, serverId, roleId, cycleId, productId, orderId);
    }

    void releaseMonth(String serverId, String roleId, String productId, String orderId) {
        requireUpdated(jdbc.update("""
                DELETE FROM game_fund_month_purchase WHERE server_id=? AND role_id=? AND product_id=?
                  AND pending_order_id=?
                """, serverId, roleId, productId, orderId));
    }

    void activateMonth(String serverId, String roleId, long cycleId, String productId, String orderId, LocalDate today) {
        requireUpdated(jdbc.update("""
                UPDATE game_fund_month_purchase SET pending_order_id=NULL,purchase_order_id=?,purchased_on=?
                WHERE server_id=? AND role_id=? AND cycle_id=? AND product_id=? AND pending_order_id=?
                """, orderId, today, serverId, roleId, cycleId, productId, orderId));
    }

    void claimMonthDays(String serverId, String roleId, long cycleId, String productId, int day) {
        requireUpdated(jdbc.update("""
                UPDATE game_fund_month_purchase SET claimed_days=?
                WHERE server_id=? AND role_id=? AND cycle_id=? AND product_id=?
                """, day, serverId, roleId, cycleId, productId));
    }

    void markPendingSettlement(String serverId, String roleId, long cycleId, String productId) {
        requireUpdated(jdbc.update("""
                UPDATE game_fund_month_purchase SET pending_settlement=TRUE
                WHERE server_id=? AND role_id=? AND cycle_id=? AND product_id=?
                """, serverId, roleId, cycleId, productId));
    }

    void settleMonth(String serverId, String roleId, long cycleId, String productId, long now, String mailId) {
        requireUpdated(jdbc.update("""
                UPDATE game_fund_month_purchase SET pending_settlement=FALSE,settled_at=?,settlement_mail_id=?
                WHERE server_id=? AND role_id=? AND cycle_id=? AND product_id=?
                """, now, mailId, serverId, roleId, cycleId, productId));
    }

    Claim claim(String serverId, String roleId, String requestId) {
        return jdbc.query("""
                SELECT product_id,cycle_id,growth_tier_id,receipt_id,asset_revision,reward_payload,reward_hash
                FROM game_fund_claim WHERE server_id=? AND role_id=? AND request_id=?
                """, (row, index) -> new Claim(row.getString(1), row.getLong(2), row.getInt(3), row.getString(4),
                row.getLong(5), new Frozen(row.getString(6), row.getString(7))), serverId, roleId, requestId)
                .stream().findFirst().orElse(null);
    }

    void insertClaim(String serverId, String roleId, String requestId, String purchaseOrderId, Claim claim,
                     Integer daysThrough) {
        jdbc.update("""
                INSERT INTO game_fund_claim (server_id,role_id,request_id,product_id,purchase_order_id,growth_tier_id,
                    cycle_id,days_through,receipt_id,asset_revision,reward_payload,reward_hash)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                """, serverId, roleId, requestId, claim.productId(), purchaseOrderId,
                claim.tierId() == 0 ? null : claim.tierId(), claim.cycleId() == 0 ? null : claim.cycleId(),
                daysThrough, claim.receiptId(), claim.assetVersion(), claim.payload().json(), claim.payload().hash());
    }

    /** 只有现行且完全匹配的行可以推进；持锁后不满足表示权益数据不一致。 */
    private static void requireUpdated(int count) {
        if (count != 1) {
            throw new IllegalStateException("基金权益持久化更新未命中唯一记录");
        }
    }
}
