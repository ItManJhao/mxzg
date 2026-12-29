/** 冥域进度、分域榜与冻结回执。所有读写均在服务已持有角色行锁的事务内完成。 */
package com.funsgamex.mxzg.hades;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.protocol.GameProtocol.HadesRankEntry;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.hades.HadesService.Action;
import com.funsgamex.mxzg.hades.HadesService.Command;
import com.funsgamex.mxzg.hades.HadesService.Receipt;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.HexFormat;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class HadesRepository {
    record Progress(int floor, long reachedAt, long power) {}
    record Archive(Progress first, Progress second, int sweeps) {
        Progress domain(int domain) {
            return domain == 1 ? first : second;
        }
    }
    private record Frozen(Receipt receipt, String reportHash) {}

    private final JdbcTemplate jdbc;
    private final RewardReceiptPayloads payloads;

    HadesRepository(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    /** 首次访问才建档，跨日懒重置不动任一域的达成记录。 */
    Archive load(String role, LocalDate today) {
        var days = jdbc.query("SELECT reset_day FROM game_hades_role WHERE role_id=?",
                (row, index) -> row.getObject(1, LocalDate.class), role);
        if (days.isEmpty()) {
            jdbc.update("INSERT INTO game_hades_role(role_id,reset_day) VALUES (?,?)", role, today);
        } else if (!days.getFirst().equals(today)) {
            jdbc.update("UPDATE game_hades_role SET reset_day=?,sweep_count=0 WHERE role_id=?", today, role);
        }
        return jdbc.queryForObject("SELECT * FROM game_hades_role WHERE role_id=?", (row, index) ->
                new Archive(new Progress(row.getInt("domain1_floor"), row.getLong("domain1_reached_at"),
                        row.getLong("domain1_power")), new Progress(row.getInt("domain2_floor"),
                        row.getLong("domain2_reached_at"), row.getLong("domain2_power")),
                        row.getInt("sweep_count")), role);
    }

    /** 只在首通更新对应域。字段前缀仅由服务端二选一。 */
    void advance(String role, int domain, Progress win) {
        jdbc.update("""
                UPDATE game_hades_role SET %1$s_floor=?,%1$s_reached_at=?,%1$s_power=? WHERE role_id=?
                """.formatted(domain == 1 ? "domain1" : "domain2"), win.floor(), win.reachedAt(), win.power(), role);
    }

    void sweep(String role) {
        jdbc.update("UPDATE game_hades_role SET sweep_count=sweep_count+1 WHERE role_id=?", role);
    }

    /** 以角色当前区服过滤后取有成绩的前百，战力固定为通关时主队值。 */
    List<HadesRankEntry> rank(String server, int domain) {
        return jdbc.query("""
                SELECT r.id,r.nickname,r.role_level,r.head_id,r.border_id,
                    p.%1$s_floor,p.%1$s_reached_at,p.%1$s_power
                FROM game_hades_role p JOIN game_role r ON r.id=p.role_id
                WHERE r.server_id=? AND p.%1$s_floor>0
                ORDER BY p.%1$s_floor DESC,p.%1$s_reached_at,p.%1$s_power DESC,p.role_id LIMIT 100
                """.formatted(domain == 1 ? "domain1" : "domain2"), (row, index) -> HadesRankEntry.newBuilder()
                .setRank(index + 1).setRoleId(row.getString(1)).setName(row.getString(2)).setLevel(row.getInt(3))
                .setHeadId(row.getInt(4)).setBorderId(row.getInt(5)).setFloor(row.getInt(6))
                .setReachedAt(row.getLong(7)).setPower(row.getLong(8)).build(), server);
    }

    /** 回执与战报同事务冻结，原始 Protobuf 战报单波独立保存，失败亦记录。 */
    void record(Receipt receipt, long seconds) {
        var command = receipt.command();
        byte[] reports = receipt.report() == null ? null : receipt.report().toByteArray();
        var frozen = payloads.freeze(new Frozen(receipt, digest(reports)));
        jdbc.update("""
                INSERT INTO game_hades_request(role_id,action,request_id,request_fingerprint,
                    asset_revision,receipt_json,receipt_hash,report_bytes,created_at) VALUES(?,?,?,?,?,?,?,?,?)
                """, receipt.state().roleId(), command.action().name(), command.requestId(),
                payloads.freeze(command).hash(), receipt.state().assetRevision(), frozen.json(), frozen.hash(), reports, seconds);
    }

    /** 已存在回执时从不重算；异参冲突或历史数据损坏均终止本次请求。 */
    Receipt replay(String role, Command command) {
        return jdbc.query("SELECT * FROM game_hades_request WHERE role_id=? AND action=? AND request_id=?", row -> {
            if (!row.next()) {
                return null;
            }
            var frozen = payloads.read(row.getString("receipt_json"), row.getString("receipt_hash"), Frozen.class);
            var r = frozen.receipt();
            var bytes = row.getBytes("report_bytes");
            if (!role.equals(r.state().roleId()) || r.state().assetRevision() != row.getLong("asset_revision")
                    || !r.command().requestId().equals(command.requestId()) || r.command().action() != command.action()
                    || !row.getString("request_fingerprint").equals(payloads.freeze(r.command()).hash())
                    || (bytes != null) != (command.action() == Action.CHALLENGE)
                    || !frozen.reportHash().equals(digest(bytes))) {
                throw new IllegalStateException("冥域回执或战报损坏");
            }
            if (!command.equals(r.command())) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            try {
                return bytes == null ? r : new Receipt(command, r.state(), r.floor(), r.won(),
                        r.rewards(), BattleReplay.parseFrom(bytes));
            } catch (IOException error) {
                throw new IllegalStateException("冥域战报解析失败", error);
            }
        }, role, command.action().name(), command.requestId());
    }

    private static String digest(byte[] bytes) {
        if (bytes == null) {
            return "";
        }
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }
}
