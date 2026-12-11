/** 铁匠铺两条升阶命令的持久化回执，在调用方持有角色行锁的事务内读写。 */
package com.funsgamex.mxzg.smith;

import com.funsgamex.mxzg.network.SocketRejectedException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.ObjectMapper;

@Repository
class SmithUpgradeReceipts {
    enum Operation { SPIRIT_COMBINE, GOD_EQUIP_UPGRADE }

    private record Saved(Operation operation, String fingerprint, long assetRevision, String json) {}

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    SmithUpgradeReceipts(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    /** 对已经校验及规范化的命令计算稳定指纹，不保存大批量实例列表。 */
    String fingerprint(Object arguments) {
        try {
            byte[] bytes = mapper.writeValueAsBytes(arguments);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("无法计算铁匠铺请求指纹", error);
        }
    }

    /** 返回原结算，拒绝更改参数或跨操作复用成功编号。 */
    <T extends SmithUpgradeService.Receipt> T replay(String roleId, String requestId, Operation operation,
                                                      String fingerprint, Class<T> type) {
        var saved = jdbc.query("""
                SELECT operation,request_fingerprint,asset_revision,receipt_json
                FROM game_smith_upgrade_request WHERE role_id=? AND request_id=?
                """, rows -> rows.next() ? new Saved(Operation.valueOf(rows.getString("operation")),
                rows.getString("request_fingerprint"), rows.getLong("asset_revision"),
                rows.getString("receipt_json")) : null, roleId, requestId);
        if (saved == null) {
            return null;
        }
        if (saved.operation() != operation || !saved.fingerprint().equals(fingerprint)) {
            throw new SocketRejectedException(
                    "SMITH_REQUEST_CONFLICT", "该请求编号已用于其他铁匠铺结算", false);
        }
        var receipt = mapper.readValue(saved.json(), type);
        if (!roleId.equals(receipt.roleId()) || !requestId.equals(receipt.requestId())
                || saved.assetRevision() != receipt.assetRevision()) {
            throw new IllegalStateException("铁匠铺升阶历史回执归属或版本异常");
        }
        return receipt;
    }

    /** 将本次实际产物、扣返和资产版本随原事务冻结。 */
    void save(Operation operation, String fingerprint, SmithUpgradeService.Receipt receipt) {
        int written = jdbc.update("""
                INSERT INTO game_smith_upgrade_request
                    (role_id,request_id,operation,request_fingerprint,asset_revision,receipt_json)
                VALUES (?,?,?,?,?,?)
                """, receipt.roleId(), receipt.requestId(), operation.name(), fingerprint,
                receipt.assetRevision(), mapper.writeValueAsString(receipt));
        if (written != 1) {
            throw new IllegalStateException("铁匠铺升阶回执写入行数异常");
        }
    }
}
