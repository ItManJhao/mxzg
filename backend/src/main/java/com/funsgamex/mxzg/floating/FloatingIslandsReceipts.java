/** 浮空岛挑战与购次的永久幂等键。战报只存一份二进制，独立摘要和回执摘要共同校验。 */
package com.funsgamex.mxzg.floating;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.floating.FloatingIslandsService.Action;
import com.funsgamex.mxzg.floating.FloatingIslandsService.Command;
import com.funsgamex.mxzg.floating.FloatingIslandsService.Receipt;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Objects;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class FloatingIslandsReceipts {
    private record Frozen(Receipt result, String reportHash) {}

    private final JdbcTemplate jdbc;
    private final RewardReceiptPayloads payloads;

    FloatingIslandsReceipts(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    void record(Receipt result, long seconds) {
        var command = result.command();
        byte[] report = result.report() == null ? null : result.report().toByteArray();
        var hash = digest(report);
        var data = payloads.freeze(new Frozen(result, hash));
        jdbc.update("""
                INSERT INTO game_floating_request(role_id,action,request_id,request_fingerprint,asset_revision,
                    receipt_json,receipt_hash,report_bytes,report_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)
                """, result.state().roleId(), command.action().name(), command.requestId(), payloads.freeze(command).hash(),
                result.state().assetRevision(), data.json(), data.hash(), report, hash, seconds);
    }

    /** 只接受原指纹。损坏的历史记录必须中止操作，不能退回新请求流程。 */
    Receipt replay(String role, Command command) {
        return jdbc.query("""
                SELECT * FROM game_floating_request WHERE role_id=? AND action=? AND request_id=?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            var frozen = payloads.read(row.getString("receipt_json"), row.getString("receipt_hash"), Frozen.class);
            var result = frozen.result();
            var bytes = row.getBytes("report_bytes");
            if (!role.equals(result.state().roleId()) || result.state().assetRevision() != row.getLong("asset_revision")
                    || !command.requestId().equals(result.command().requestId())
                    || command.action() != result.command().action()
                    || !row.getString("request_fingerprint").equals(payloads.freeze(result.command()).hash())
                    || (bytes != null) != (command.action() == Action.CHALLENGE)
                    || !Objects.equals(row.getString("report_hash"), frozen.reportHash())
                    || !Objects.equals(digest(bytes), frozen.reportHash())) {
                throw new IllegalStateException("浮空岛历史回执或战报损坏");
            }
            if (!command.equals(result.command())) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            try {
                return bytes == null ? result : new Receipt(command, result.state(), result.damage(),
                        result.rewards(), BattleReplay.parseFrom(bytes));
            } catch (IOException error) {
                throw new IllegalStateException("浮空岛战报解析失败", error);
            }
        }, role, command.action().name(), command.requestId());
    }

    private static String digest(byte[] bytes) {
        if (bytes == null) {
            return null;
        }
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }
}
