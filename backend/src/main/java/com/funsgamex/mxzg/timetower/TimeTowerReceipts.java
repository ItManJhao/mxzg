/** 时空魔塔挑战的永久幂等键。战报只存一份二进制，独立摘要和回执摘要共同校验。 */
package com.funsgamex.mxzg.timetower;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.timetower.TimeTowerService.Command;
import com.funsgamex.mxzg.timetower.TimeTowerService.Receipt;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class TimeTowerReceipts {
    private record Frozen(Receipt result, String reportHash) {}

    private final JdbcTemplate jdbc;
    private final RewardReceiptPayloads payloads;

    TimeTowerReceipts(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    void record(Receipt result, long seconds) {
        var command = result.command();
        byte[] report = result.report().toByteArray();
        var hash = digest(report);
        var data = payloads.freeze(new Frozen(result, hash));
        jdbc.update("""
                INSERT INTO game_time_tower_request(role_id,request_id,request_fingerprint,asset_revision,
                    receipt_json,receipt_hash,report_bytes,report_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?)
                """, result.state().roleId(), command.requestId(), payloads.freeze(command).hash(),
                result.state().assetRevision(), data.json(), data.hash(), report, hash, seconds);
    }

    /** 只接受原指纹。损坏的历史记录必须中止操作，不能退回新请求流程。 */
    Receipt replay(String role, Command command) {
        return jdbc.query("""
                SELECT * FROM game_time_tower_request WHERE role_id=? AND request_id=?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            var frozen = payloads.read(row.getString("receipt_json"), row.getString("receipt_hash"), Frozen.class);
            var result = frozen.result();
            var bytes = row.getBytes("report_bytes");
            if (!role.equals(result.state().roleId()) || result.state().assetRevision() != row.getLong("asset_revision")
                    || !command.requestId().equals(result.command().requestId())
                    || !row.getString("request_fingerprint").equals(payloads.freeze(result.command()).hash())
                    || !frozen.reportHash().equals(row.getString("report_hash"))
                    || !frozen.reportHash().equals(digest(bytes))) {
                throw new IllegalStateException("时空魔塔历史回执或战报损坏");
            }
            if (!command.equals(result.command())) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            try {
                var report = BattleReplay.parseFrom(bytes);
                if (!report.getScenario().equals("timetower:" + command.mission())) {
                    throw new IllegalStateException("时空魔塔战报关卡不符");
                }
                return new Receipt(command, result.state(), result.won(), result.mark(), result.jumped(),
                        result.rewards(), result.jumpRewards(), report);
            } catch (IOException error) {
                throw new IllegalStateException("时空魔塔战报解析失败", error);
            }
        }, role, command.requestId());
    }

    private static String digest(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }
}
