/** 特权持有指针、支付预留和虚拟交易回执。写入口复用调用者先持有的角色行锁。 */
package com.funsgamex.mxzg.privilege;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class PrivilegeShopRepository {
    record Slot(String giftRecordId, String pendingOrderId) {}
    record Saved(String digest, int giftId, String receiptId, long diamondCost,
                 long assetRevision, String json, String hash) {}

    private final JdbcTemplate jdbc;

    PrivilegeShopRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 认证角色必须来自同一区服；锁只在独立操作入口获取。 */
    int roleLevel(String serverId, String roleId, boolean lock) {
        String query = "SELECT role_level FROM game_role WHERE server_id=? AND id=?";
        return jdbc.query(query + (lock ? " FOR UPDATE" : ""), (row, index) -> row.getInt(1),
                serverId, roleId).stream().findFirst().orElse(0);
    }

    Slot slot(String serverId, String roleId, int giftId, boolean lock) {
        String query = """
            SELECT gift_record_id,pending_order_id FROM game_privilege_shop_slot
            WHERE server_id=? AND role_id=? AND gift_id=?
            """;
        return jdbc.query(query + (lock ? " FOR UPDATE" : ""), (row, index) ->
                new Slot(row.getString(1), row.getString(2)), serverId, roleId, giftId).stream().findFirst().orElse(null);
    }

    /** 已有到期持有行时保留指针，直到获准订单实际到账。 */
    void reserve(String serverId, String roleId, int giftId, Slot slot, String orderId) {
        if (slot == null) {
            jdbc.update("""
                INSERT INTO game_privilege_shop_slot(server_id,role_id,gift_id,pending_order_id) VALUES (?,?,?,?)
                """, serverId, roleId, giftId, orderId);
        } else {
            requireOne(jdbc.update("""
                UPDATE game_privilege_shop_slot SET pending_order_id=?
                WHERE server_id=? AND role_id=? AND gift_id=? AND pending_order_id IS NULL
                """, orderId, serverId, roleId, giftId));
        }
    }

    /** 只释放当前订单的预留；已存在的历史指针继续服务状态查询和报价锁。 */
    void release(String serverId, String roleId, int giftId, Slot slot) {
        if (slot.giftRecordId() == null) {
            requireOne(jdbc.update("""
                DELETE FROM game_privilege_shop_slot WHERE server_id=? AND role_id=? AND gift_id=? AND pending_order_id=?
                """, serverId, roleId, giftId, slot.pendingOrderId()));
        } else {
            requireOne(jdbc.update("""
                UPDATE game_privilege_shop_slot SET pending_order_id=NULL
                WHERE server_id=? AND role_id=? AND gift_id=? AND pending_order_id=?
                """, serverId, roleId, giftId, slot.pendingOrderId()));
        }
    }

    /** 每次限时发货形成独立 V20 周期记录，旧周期仍可补信。 */
    String grant(String serverId, String roleId, int giftId, Slot slot, long purchasedAt, long endsAt) {
        String recordId = UUID.randomUUID().toString();
        requireOne(jdbc.update("""
            INSERT INTO game_privilege_gift(id,role_id,gift_id,purchased_at_seconds,ends_at_seconds,purchase_count,active)
            VALUES (?,?,?,?,?,1,1)
            """, recordId, roleId, giftId, purchasedAt, endsAt));
        if (slot == null) {
            requireOne(jdbc.update("""
                INSERT INTO game_privilege_shop_slot(server_id,role_id,gift_id,gift_record_id) VALUES (?,?,?,?)
                """, serverId, roleId, giftId, recordId));
        } else {
            requireOne(jdbc.update("""
                UPDATE game_privilege_shop_slot SET gift_record_id=?,pending_order_id=NULL
                WHERE server_id=? AND role_id=? AND gift_id=?
                """, recordId, serverId, roleId, giftId));
        }
        return recordId;
    }

    Saved receipt(String serverId, String roleId, String requestId) {
        return jdbc.query("""
            SELECT request_digest,gift_id,receipt_id,diamond_cost,asset_revision,reward_payload,reward_hash
            FROM game_privilege_diamond_receipt WHERE server_id=? AND role_id=? AND request_id=?
            """, (row, index) -> new Saved(row.getString(1), row.getInt(2), row.getString(3), row.getLong(4),
                row.getLong(5), row.getString(6), row.getString(7)), serverId, roleId, requestId)
                .stream().findFirst().orElse(null);
    }

    void save(String serverId, String roleId, String requestId, Saved receipt) {
        requireOne(jdbc.update("""
            INSERT INTO game_privilege_diamond_receipt(server_id,role_id,request_id,request_digest,gift_id,
                receipt_id,diamond_cost,asset_revision,reward_payload,reward_hash) VALUES (?,?,?,?,?,?,?,?,?,?)
            """, serverId, roleId, requestId, receipt.digest(), receipt.giftId(), receipt.receiptId(),
                receipt.diamondCost(), receipt.assetRevision(), receipt.json(), receipt.hash()));
    }

    private static void requireOne(int changed) {
        if (changed != 1) {
            throw new IllegalStateException("特权记录在当前事务中状态不一致");
        }
    }
}
