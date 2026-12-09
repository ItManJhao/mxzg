/** 礼包限购槽与每日首充账本。写入须由用例先锁认证角色；现金槽在交易流水之后访问。 */
package com.funsgamex.mxzg.commerce.packs;

import com.funsgamex.mxzg.reward.RewardReceiptPayloads.Frozen;
import java.time.LocalDate;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class CommercePacksRepository {
    record Purchase(String productId, int occupied, boolean inFlight) {}

    record Reservation(long startsAtMs, long endsAtMs, Frozen rewards) {}

    record Claim(LocalDate periodKey, int tierId, String receiptId, Frozen payload) {}

    private final JdbcTemplate jdbc;

    CommercePacksRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 首充和免费礼盒序列化到同一角色行；订单路径已持有此锁时只需读取等级。 */
    Integer roleLevel(String serverId, String roleId, boolean lock) {
        String sql = "SELECT role_level FROM game_role WHERE id=? AND server_id=?";
        return jdbc.query(sql + (lock ? " FOR UPDATE" : ""), (row, index) -> row.getInt(1), roleId, serverId)
                .stream().findFirst().orElse(null);
    }

    /** 同挂机开服维护使用 game_server 的持久开服秒，读取不触碰挂机活动控制。 */
    Long openingSeconds(String serverId) {
        return jdbc.queryForObject("SELECT opened_at_seconds FROM game_server WHERE id=?", Long.class, serverId);
    }

    /** 当前周期的槽同时包含已购买与在途订单；旧周期保留给迟到支付验真和履约。 */
    Map<String, Purchase> purchases(String serverId, String roleId, String periodType, LocalDate periodKey) {
        return jdbc.query("""
            SELECT product_id, COUNT(*), COUNT(active_slot) FROM game_commerce_pack_purchase
            WHERE server_id=? AND role_id=? AND period_type=? AND period_key=?
                AND (active_slot=TRUE OR fulfilled_at_ms IS NOT NULL)
            GROUP BY product_id
            """, (row, index) -> new Purchase(row.getString(1), row.getInt(2), row.getInt(3) > 0),
                serverId, roleId, periodType, periodKey)
                .stream().collect(java.util.stream.Collectors.toUnmodifiableMap(Purchase::productId, value -> value));
    }

    /** 槽到期即释放占用，冻结内容保留给周期内付款的迟到凭证。 */
    void expire(String serverId, String roleId, long nowMs) {
        jdbc.update("""
            UPDATE game_commerce_pack_purchase SET active_slot=NULL, expired_at_ms=period_end_ms
            WHERE server_id=? AND role_id=? AND active_slot=TRUE AND period_end_ms<=?
            """, serverId, roleId, nowMs);
    }

    /** 订单号和所属商品均需匹配，历史槽不能被其他订单结算。 */
    Reservation lockReservation(String serverId, String roleId, String productId, String orderId) {
        return jdbc.query("""
            SELECT period_start_ms, period_end_ms, reward_payload, reward_hash FROM game_commerce_pack_purchase
            WHERE server_id=? AND role_id=? AND product_id=? AND order_id=? FOR UPDATE
            """, (row, index) -> new Reservation(row.getLong(1), row.getLong(2),
                    new Frozen(row.getString(3), row.getString(4))), serverId, roleId, productId, orderId)
                .stream().findFirst().orElse(null);
    }

    /** 订单已写入后冻结原周期、规则版本和全部奖励；数据库唯一键守住同档单槽。 */
    void reserve(String serverId, String roleId, String productId, String orderId, String periodType,
                 LocalDate periodKey, long startsAtMs, long endsAtMs, int turnIndex, String rulesVersion,
                 Frozen rewards) {
        jdbc.update("""
            INSERT INTO game_commerce_pack_purchase (server_id, role_id, product_id, order_id, period_type,
                period_key, period_start_ms, period_end_ms, turn_index, rules_version, reward_payload, reward_hash)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
            """, serverId, roleId, productId, orderId, periodType, periodKey, startsAtMs, endsAtMs,
                turnIndex, rulesVersion, rewards.json(), rewards.hash());
    }

    /** 履约只转化原冻结槽，后置同一订单的失败事件无法释放已购买记录。 */
    void fulfill(String serverId, String roleId, String productId, String orderId, long fulfilledAtMs) {
        int updated = jdbc.update("""
            UPDATE game_commerce_pack_purchase SET fulfilled_at_ms=?, active_slot=NULL
            WHERE server_id=? AND role_id=? AND product_id=? AND order_id=? AND fulfilled_at_ms IS NULL
            """, fulfilledAtMs, serverId, roleId, productId, orderId);
        requireOne(updated);
    }

    /** 失败或取消释放待付槽，角色锁内允许同周期创建新单。 */
    void release(String serverId, String roleId, String productId, String orderId) {
        int updated = jdbc.update("""
            DELETE FROM game_commerce_pack_purchase
            WHERE server_id=? AND role_id=? AND product_id=? AND order_id=? AND fulfilled_at_ms IS NULL
            """, serverId, roleId, productId, orderId);
        requireOne(updated);
    }

    /** 账本仅按已验真付款当地日分组，首次记账不要求该角色已开放领取。 */
    long accruedMinor(String serverId, String roleId, LocalDate paidOn) {
        return jdbc.query("""
            SELECT accrued_minor FROM game_commerce_daily_progress WHERE server_id=? AND role_id=? AND paid_on=?
            """, (row, index) -> row.getLong(1), serverId, roleId, paidOn).stream().findFirst().orElse(0L);
    }

    /** 角色锁串行同日首次写入和更新，交易调用方在原订单履约事务内调用一次。 */
    void saveAccrued(String serverId, String roleId, LocalDate paidOn, long previous, long next) {
        if (previous == 0) {
            jdbc.update("""
                INSERT INTO game_commerce_daily_progress (server_id, role_id, paid_on, accrued_minor)
                VALUES (?,?,?,?)
                """, serverId, roleId, paidOn, next);
            return;
        }
        int updated = jdbc.update("""
            UPDATE game_commerce_daily_progress SET accrued_minor=?
            WHERE server_id=? AND role_id=? AND paid_on=? AND accrued_minor=?
            """, next, serverId, roleId, paidOn, previous);
        requireOne(updated);
    }

    /** 返回当日三个首充档及免费档的已领键，一次查询共同用于两种状态。 */
    Set<Integer> claimedTiers(String serverId, String roleId, LocalDate periodKey) {
        return Set.copyOf(jdbc.query("""
            SELECT tier_id FROM game_commerce_daily_claim WHERE server_id=? AND role_id=? AND period_key=?
            """, (row, index) -> row.getInt(1), serverId, roleId, periodKey));
    }

    /** 使用原请求键查找历史，重复请求先核对档位和日期再返回冻结回执。 */
    Claim claim(String serverId, String roleId, String requestId) {
        return jdbc.query("""
            SELECT period_key, tier_id, receipt_id, payload_json, payload_hash FROM game_commerce_daily_claim
            WHERE server_id=? AND role_id=? AND request_id=?
            """, (row, index) -> new Claim(row.getObject(1, LocalDate.class), row.getInt(2), row.getString(3),
                    new Frozen(row.getString(4), row.getString(5))), serverId, roleId, requestId)
                .stream().findFirst().orElse(null);
    }

    /** 同事务冻结原回执，角色日期档位和请求键分别唯一。 */
    void insertClaim(String serverId, String roleId, String requestId, LocalDate periodKey, int tierId,
                     String receiptId, Frozen payload) {
        jdbc.update("""
            INSERT INTO game_commerce_daily_claim (server_id, role_id, request_id, period_key, tier_id, receipt_id,
                payload_json, payload_hash)
            VALUES (?,?,?,?,?,?,?,?)
            """, serverId, roleId, requestId, periodKey, tierId, receiptId, payload.json(), payload.hash());
    }

    private static void requireOne(int updated) {
        if (updated != 1) {
            throw new IllegalStateException("礼包或每日首充的持久记录与当前事务不符");
        }
    }
}
