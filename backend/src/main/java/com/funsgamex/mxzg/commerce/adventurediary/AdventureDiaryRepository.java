/** 保存冒险日记轮次、当日进度、共享发奖账本和冻结回执。业务写入由调用方持角色行锁。 */
package com.funsgamex.mxzg.commerce.adventurediary;

import com.funsgamex.mxzg.reward.RewardReceiptPayloads.Frozen;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class AdventureDiaryRepository {
    record Actor(String serverId, int level) {}

    record Key(String serverId, String roleId, int roundId) {}

    record State(int xp, long accruedMinor, Long settledAtMs, boolean pendingSettlement) {
        static final State EMPTY = new State(0, 0, null, false);
    }

    record Progress(long amount, boolean claimed) {
        static final Progress EMPTY = new Progress(0, false);
    }

    record RewardKey(String kind, int tierId) {}

    record Receipt(String command, Frozen payload) {}

    private final JdbcTemplate jdbc;

    AdventureDiaryRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 与玩法、订单和邮件共用角色首锁，校验归属和随后读写均在当前事务中完成。 */
    Actor lockActor(String roleId) {
        return jdbc.query("SELECT server_id, role_level FROM game_role WHERE id=? FOR UPDATE",
                (row, index) -> new Actor(row.getString(1), row.getInt(2)), roleId).stream().findFirst().orElse(null);
    }

    /** 读取可信开服秒数，未配置的区服保持空值。 */
    Long openedAt(String serverId) {
        return jdbc.query("SELECT opened_at_seconds FROM game_server WHERE id=?",
                rows -> rows.next() ? rows.getObject(1, Long.class) : null, serverId);
    }

    /** 仅 V113 迁移时已有记录的轮次沿用高级召唤目标。 */
    boolean usesLegacySummon(Key key) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_commerce_legacy_summon
                WHERE server_id=? AND role_id=? AND activity_id=29 AND cycle_id=?
                """, Integer.class, key.serverId(), key.roleId(), key.roundId()) > 0;
    }

    State state(Key key) {
        return jdbc.query("""
                SELECT xp, accrued_minor, settled_at_ms, pending_settlement FROM game_commerce_diary_round
                WHERE server_id=? AND role_id=? AND round_id=?
                """, (row, index) -> readState(row), key.serverId(), key.roleId(), key.roundId())
                .stream().findFirst().orElse(State.EMPTY);
    }

    /** 仅列出实际产生状态的轮次，最早轮次优先获得补信机会。 */
    Map<Integer, State> states(String serverId, String roleId) {
        return jdbc.query("""
                SELECT round_id, xp, accrued_minor, settled_at_ms, pending_settlement FROM game_commerce_diary_round
                WHERE server_id=? AND role_id=? ORDER BY round_id
                """, rows -> {
                    var result = new LinkedHashMap<Integer, State>();
                    while (rows.next()) {
                        result.put(rows.getInt("round_id"), readState(rows));
                    }
                    return result;
                }, serverId, roleId);
    }

    /** 角色行锁保护整体覆写。迟到款可保留上次成功结算时间，同时重新标记待补。 */
    void saveState(Key key, State state) {
        jdbc.update("""
                INSERT INTO game_commerce_diary_round
                    (server_id, role_id, round_id, xp, accrued_minor, settled_at_ms, pending_settlement)
                VALUES (?,?,?,?,?,?,?)
                ON DUPLICATE KEY UPDATE xp=VALUES(xp), accrued_minor=VALUES(accrued_minor),
                    settled_at_ms=VALUES(settled_at_ms), pending_settlement=VALUES(pending_settlement)
                """, key.serverId(), key.roleId(), key.roundId(), state.xp(), state.accruedMinor(), state.settledAtMs(),
                state.pendingSettlement());
    }

    Map<Integer, Progress> progress(Key key, String periodKey) {
        return jdbc.query("""
                SELECT task_id, progress, claimed FROM game_commerce_diary_task
                WHERE server_id=? AND role_id=? AND round_id=? AND period_key=?
                """, rows -> {
                    var result = new HashMap<Integer, Progress>();
                    while (rows.next()) {
                        result.put(rows.getInt(1), new Progress(rows.getLong(2), rows.getBoolean(3)));
                    }
                    return result;
                }, key.serverId(), key.roleId(), key.roundId(), periodKey);
    }

    /** 保存当前任务累计值，已领任务的进度保持在手领时刻。 */
    void saveProgress(Key key, String periodKey, int taskId, long amount) {
        jdbc.update("""
                INSERT INTO game_commerce_diary_task
                    (server_id, role_id, round_id, period_key, task_id, progress, claimed)
                VALUES (?,?,?,?,?,?,FALSE)
                ON DUPLICATE KEY UPDATE progress=CASE WHEN claimed THEN progress ELSE VALUES(progress) END
                """, key.serverId(), key.roleId(), key.roundId(), periodKey, taskId, amount);
    }

    /** 在 XP 增加所在事务标记任务已领，同一日任务只允许完成一次领取。 */
    void claimTask(Key key, String periodKey, int taskId) {
        int updated = jdbc.update("""
                UPDATE game_commerce_diary_task SET claimed=TRUE
                WHERE server_id=? AND role_id=? AND round_id=? AND period_key=? AND task_id=? AND claimed=FALSE
                """, key.serverId(), key.roleId(), key.roundId(), periodKey, taskId);
        if (updated != 1) {
            throw new IllegalStateException("冒险日记任务领取行数异常");
        }
    }

    Set<RewardKey> claims(Key key) {
        return jdbc.query("""
                SELECT reward_kind, tier_id FROM game_commerce_diary_claim
                WHERE server_id=? AND role_id=? AND round_id=?
                """, rows -> {
                    var result = new HashSet<RewardKey>();
                    while (rows.next()) {
                        result.add(new RewardKey(rows.getString(1), rows.getInt(2)));
                    }
                    return result;
                }, key.serverId(), key.roleId(), key.roundId());
    }

    /** 手领奖励的邮件号为空，补信由投递事务填写；同档的任何第二次写入均失败。 */
    void saveClaim(Key key, RewardKey reward, String mailId) {
        jdbc.update("""
                INSERT INTO game_commerce_diary_claim (server_id, role_id, round_id, reward_kind, tier_id, mail_id)
                VALUES (?,?,?,?,?,?)
                """, key.serverId(), key.roleId(), key.roundId(), reward.kind(), reward.tierId(), mailId);
    }

    Receipt receipt(String serverId, String roleId, String requestId) {
        return jdbc.query("""
                SELECT command_key, receipt_json, receipt_hash FROM game_commerce_diary_receipt
                WHERE server_id=? AND role_id=? AND request_id=?
                """, (row, index) -> new Receipt(row.getString(1), new Frozen(row.getString(2), row.getString(3))),
                serverId, roleId, requestId).stream().findFirst().orElse(null);
    }

    /** 与成功领取一并持久化，重试读取原指令、正文及摘要。 */
    void saveReceipt(Key key, String requestId, String command, Frozen receipt) {
        jdbc.update("""
                INSERT INTO game_commerce_diary_receipt
                    (server_id, role_id, request_id, command_key, receipt_json, receipt_hash)
                VALUES (?,?,?,?,?,?)
                """, key.serverId(), key.roleId(), requestId, command, receipt.json(), receipt.hash());
    }

    private static State readState(ResultSet row) throws SQLException {
        return new State(row.getInt("xp"), row.getLong("accrued_minor"), row.getObject("settled_at_ms", Long.class),
                row.getBoolean("pending_settlement"));
    }
}
