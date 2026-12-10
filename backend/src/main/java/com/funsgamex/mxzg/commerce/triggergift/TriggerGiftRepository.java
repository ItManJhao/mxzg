/** 限时触发礼包的货架、事实与订单冻结记录。所有写入由调用者先锁角色。 */
package com.funsgamex.mxzg.commerce.triggergift;

import com.funsgamex.mxzg.reward.RewardReceiptPayloads.Frozen;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class TriggerGiftRepository {
    record Actor(String serverId, int level) {}

    record Shelf(String productId, String offerId, long generation, long startsAt, long endsAt, int available,
                 LocalDate purchasedOn, int purchasesOnDay, long lifetimePurchases, String rulesVersion) {}

    record Reservation(String offerId, long generation, long startsAt, long endsAt, LocalDate paidOn,
                       Frozen rewards) {}

    private final JdbcTemplate jdbc;

    TriggerGiftRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 在玩法或交易的同一事务中串行化角色写入，不锁区服和其他角色。 */
    Actor lockActor(String roleId) {
        return jdbc.query("SELECT server_id, role_level FROM game_role WHERE id=? FOR UPDATE",
                (row, index) -> new Actor(row.getString(1), row.getInt(2)), roleId).stream().findFirst().orElse(null);
    }

    Long openedAt(String serverId) {
        return jdbc.queryForObject("SELECT opened_at_seconds FROM game_server WHERE id=?", Long.class, serverId);
    }

    boolean knownFact(String server, String role, String product, String source, String factId) {
        return !jdbc.queryForList("""
                SELECT 1 FROM game_commerce_trigger_fact
                WHERE server_id=? AND role_id=? AND product_id=? AND source=? AND source_event_id=?
                """, Integer.class, server, role, product, source, factId).isEmpty();
    }

    void insertFact(String server, String role, String product, String source, String factId) {
        jdbc.update("""
                INSERT INTO game_commerce_trigger_fact (server_id, role_id, product_id, source, source_event_id)
                VALUES (?,?,?,?,?)
                """, server, role, product, source, factId);
    }

    List<Shelf> active(String server, String role, long now) {
        return jdbc.query("""
                SELECT * FROM game_commerce_trigger_offer
                WHERE server_id=? AND role_id=? AND expires_at_ms>? AND available_count>0
                """, this::shelf, server, role, now);
    }

    Shelf lockShelf(String server, String role, String product) {
        return jdbc.query("""
                SELECT * FROM game_commerce_trigger_offer WHERE server_id=? AND role_id=? AND product_id=? FOR UPDATE
                """, this::shelf, server, role, product).stream().findFirst().orElse(null);
    }

    void insertShelf(String server, String role, Shelf shelf) {
        jdbc.update("""
                INSERT INTO game_commerce_trigger_offer
                (server_id, role_id, product_id, offer_id, generation, triggered_at_ms, expires_at_ms,
                    available_count, rules_version)
                VALUES (?,?,?,?,?,?,?,?,?)
                """, server, role, shelf.productId(), shelf.offerId(), shelf.generation(), shelf.startsAt(),
                shelf.endsAt(), shelf.available(), shelf.rulesVersion());
    }

    void updateShelf(String server, String role, Shelf shelf) {
        jdbc.update("""
                UPDATE game_commerce_trigger_offer SET offer_id=?, generation=?, triggered_at_ms=?,
                    expires_at_ms=?, available_count=?, rules_version=?
                WHERE server_id=? AND role_id=? AND product_id=?
                """, shelf.offerId(), shelf.generation(), shelf.startsAt(), shelf.endsAt(), shelf.available(),
                shelf.rulesVersion(), server, role, shelf.productId());
    }

    void setAvailable(String server, String role, Shelf shelf, int available) {
        jdbc.update("""
                UPDATE game_commerce_trigger_offer SET available_count=?
                WHERE server_id=? AND role_id=? AND product_id=? AND offer_id=?
                """, available, server, role, shelf.productId(), shelf.offerId());
    }

    /** 无法确认未付款的旧预约仍占原支付日配额，防止同日的新报价把额度抢走。 */
    long dailyCommitments(String server, String role, String product, LocalDate day, long start, long end) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_commerce_trigger_reservation
                WHERE server_id=? AND role_id=? AND product_id=?
                    AND (paid_on=? OR (active_slot=TRUE AND paid_on IS NULL AND created_at_ms<? AND expires_at_ms>?))
                """, Long.class, server, role, product, day, end, start);
    }

    void reserve(String server, String role, String order, Shelf shelf, String rulesVersion, long now, Frozen reward) {
        jdbc.update("""
                INSERT INTO game_commerce_trigger_reservation
                (order_id, server_id, role_id, product_id, offer_id, generation, triggered_at_ms, created_at_ms,
                    expires_at_ms, rules_version, reward_payload, reward_hash)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                """, order, server, role, shelf.productId(), shelf.offerId(), shelf.generation(),
                shelf.startsAt(), now, shelf.endsAt(), rulesVersion, reward.json(), reward.hash());
    }

    Reservation lockReservation(String server, String role, String product, String order) {
        return jdbc.query("""
                SELECT offer_id, generation, triggered_at_ms, expires_at_ms, paid_on, reward_payload, reward_hash
                FROM game_commerce_trigger_reservation
                WHERE order_id=? AND server_id=? AND role_id=? AND product_id=? AND active_slot=TRUE FOR UPDATE
                """, (row, index) -> new Reservation(row.getString(1), row.getLong(2), row.getLong(3), row.getLong(4),
                        row.getObject(5, LocalDate.class), new Frozen(row.getString(6), row.getString(7))),
                order, server, role, product).stream().findFirst().orElse(null);
    }

    void markPaid(String order, LocalDate paidOn) {
        jdbc.update("UPDATE game_commerce_trigger_reservation SET paid_on=? WHERE order_id=?", paidOn, order);
    }

    void finish(String order, Long fulfilledAt) {
        jdbc.update("""
                UPDATE game_commerce_trigger_reservation SET active_slot=FALSE, fulfilled_at_ms=? WHERE order_id=?
                """, fulfilledAt, order);
    }

    /** 迟到付款归其付款日。历史订单可累计终身销量，不能改变当前一代的剩余库存。 */
    void countPurchase(String server, String role, Shelf shelf, LocalDate paidOn) {
        boolean older = shelf.purchasedOn() != null && paidOn.isBefore(shelf.purchasedOn());
        LocalDate latest = older ? shelf.purchasedOn() : paidOn;
        int count = older || paidOn.equals(shelf.purchasedOn()) ? shelf.purchasesOnDay() : 0;
        jdbc.update("""
                UPDATE game_commerce_trigger_offer
                SET daily_purchased_on=?, daily_purchased_count=?, lifetime_purchased_count=lifetime_purchased_count+1
                WHERE server_id=? AND role_id=? AND product_id=?
                """, latest, older ? count : count + 1, server, role, shelf.productId());
    }

    private Shelf shelf(ResultSet row, int index) throws SQLException {
        return new Shelf(row.getString("product_id"), row.getString("offer_id"), row.getLong("generation"),
                row.getLong("triggered_at_ms"), row.getLong("expires_at_ms"), row.getInt("available_count"),
                row.getObject("daily_purchased_on", LocalDate.class), row.getInt("daily_purchased_count"),
                row.getLong("lifetime_purchased_count"), row.getString("rules_version"));
    }
}
