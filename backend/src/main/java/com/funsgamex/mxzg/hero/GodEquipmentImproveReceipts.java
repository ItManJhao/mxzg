/**
 * 神装洗炼、保存和回收的持久回执。仅由操作服务在角色行锁内调用，
 * 按角色、操作和请求号查询，保留原始成交以及合并奖励，旧装备消失后仍可重放。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
class GodEquipmentImproveReceipts {
    enum Action { WASH, SAVE, RECYCLE }

    interface Receipt {
        String requestId();
        String roleId();
        long assetRevision();
    }

    private final JdbcTemplate jdbc;
    private final RewardReceiptPayloads payloads;

    GodEquipmentImproveReceipts(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    /** 仅对规范化后的真实请求参数计算摘要，无序集合先排序。 */
    String fingerprint(Object request) {
        return payloads.freeze(request).hash();
    }

    /** 同号异参拒绝，响应损坏或错属时绝不重新执行扣发。 */
    <T extends Receipt> T replay(String roleId, Action action, String requestId, String fingerprint, Class<T> type) {
        return jdbc.query("""
                SELECT request_fingerprint,asset_revision,receipt_json,receipt_hash
                FROM game_god_equipment_improve_request WHERE role_id=? AND action=? AND request_id=?
                """, rows -> {
            if (!rows.next()) {
                return null;
            }
            if (!rows.getString("request_fingerprint").equals(fingerprint)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "IDEMPOTENCY_CONFLICT");
            }
            var receipt = payloads.read(rows.getString("receipt_json"), rows.getString("receipt_hash"), type);
            if (!receipt.roleId().equals(roleId) || !receipt.requestId().equals(requestId)
                    || receipt.assetRevision() != rows.getLong("asset_revision")) {
                throw new IllegalStateException("神装历史回执归属或版本异常");
            }
            return receipt;
        }, roleId, action.name(), requestId);
    }

    /** 冻结原操作的实际返回值，与扣发及资产版本同事务提交。 */
    void save(Action action, String fingerprint, Receipt receipt) {
        var frozen = payloads.freeze(receipt);
        jdbc.update("""
                INSERT INTO game_god_equipment_improve_request
                    (role_id,action,request_id,request_fingerprint,asset_revision,receipt_json,receipt_hash)
                VALUES (?,?,?,?,?,?,?)
                """, receipt.roleId(), action.name(), receipt.requestId(), fingerprint, receipt.assetRevision(),
                frozen.json(), frozen.hash());
    }
}
