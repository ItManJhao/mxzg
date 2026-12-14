/** 读写战令赛季状态、当前任务与冻结回执。所有变更由角色行锁串行。 */
package com.funsgamex.mxzg.commerce.heropass;

import com.funsgamex.mxzg.reward.RewardReceiptPayloads.Frozen;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class HeroPassRepository {
    record Actor(String serverId, int level) {}
    record Key(String serverId, String roleId, long seasonId) {}
    record State(int xp, boolean premium, LocalDate lastDaily) {
        static final State EMPTY = new State(0, false, null);
    }
    record TaskKey(String periodKey, int taskId) {}
    record Progress(long amount, boolean claimed) {
        static final Progress EMPTY = new Progress(0, false);
    }
    record RewardKey(int level, HeroPassService.Track track) {}
    record Receipt(String command, Frozen payload) {}

    private final JdbcTemplate jdbc;

    HeroPassRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 先锁角色，再读活动与订单行，避免将同区服其他角色串行化。 */
    Actor lockActor(String roleId) {
        return jdbc.query("SELECT server_id, role_level FROM game_role WHERE id=? FOR UPDATE",
                (row, index) -> new Actor(row.getString(1), row.getInt(2)), roleId).stream().findFirst().orElse(null);
    }

    Long openedAt(String serverId) {
        return jdbc.queryForObject("SELECT opened_at_seconds FROM game_server WHERE id=?", Long.class, serverId);
    }

    /** V113 仅冻结升级前已有账目的角色赛季，复用第二轮规则的后续赛季仍各自独立。 */
    boolean usesLegacySummon(Key key) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_commerce_legacy_summon
                WHERE server_id=? AND role_id=? AND activity_id=53 AND cycle_id=?
                """, Integer.class, key.serverId(), key.roleId(), key.seasonId()) > 0;
    }

    State state(Key key) {
        return jdbc.query("""
                SELECT xp, premium_enabled, premium_daily_on FROM game_commerce_hero_pass_state
                WHERE server_id=? AND role_id=? AND season_id=?
                """, (row, index) -> new State(row.getInt(1), row.getBoolean(2), row.getObject(3, LocalDate.class)),
                key.serverId(), key.roleId(), key.seasonId()).stream().findFirst().orElse(State.EMPTY);
    }

    void saveState(Key key, State state) {
        int updated = jdbc.update("""
                UPDATE game_commerce_hero_pass_state SET xp=?, premium_enabled=?, premium_daily_on=?
                WHERE server_id=? AND role_id=? AND season_id=?
                """, state.xp(), state.premium(), state.lastDaily(), key.serverId(), key.roleId(), key.seasonId());
        if (updated == 0) {
            jdbc.update("""
                    INSERT INTO game_commerce_hero_pass_state (server_id, role_id, season_id, xp, premium_enabled,
                        premium_daily_on) VALUES (?,?,?,?,?,?)
                    """, key.serverId(), key.roleId(), key.seasonId(), state.xp(), state.premium(), state.lastDaily());
        }
    }

    Map<TaskKey, Progress> progress(Key key, HeroPassCalendar calendar) {
        return jdbc.query("""
                SELECT period_key, task_id, progress, claimed FROM game_commerce_hero_pass_task
                WHERE server_id=? AND role_id=? AND season_id=? AND period_key IN (?,?,?)
                """, rows -> {
                    var result = new HashMap<TaskKey, Progress>();
                    while (rows.next()) {
                        result.put(new TaskKey(rows.getString(1), rows.getInt(2)),
                                new Progress(rows.getLong(3), rows.getBoolean(4)));
                    }
                    return result;
                }, key.serverId(), key.roleId(), key.seasonId(), calendar.dailyKey(), calendar.weeklyKey(),
                calendar.seasonKey());
    }

    void saveProgress(Key key, TaskKey task, long amount) {
        int updated = jdbc.update("""
                UPDATE game_commerce_hero_pass_task SET progress=?
                WHERE server_id=? AND role_id=? AND season_id=? AND period_key=? AND task_id=? AND claimed=FALSE
                """, amount, key.serverId(), key.roleId(), key.seasonId(), task.periodKey(), task.taskId());
        if (updated == 0) {
            jdbc.update("""
                    INSERT INTO game_commerce_hero_pass_task
                    (server_id, role_id, season_id, period_key, task_id, progress, claimed) VALUES (?,?,?,?,?,?,FALSE)
                    """, key.serverId(), key.roleId(), key.seasonId(), task.periodKey(), task.taskId(), amount);
        }
    }

    void claimTask(Key key, TaskKey task) {
        int updated = jdbc.update("""
                UPDATE game_commerce_hero_pass_task SET claimed=TRUE
                WHERE server_id=? AND role_id=? AND season_id=? AND period_key=? AND task_id=? AND claimed=FALSE
                """, key.serverId(), key.roleId(), key.seasonId(), task.periodKey(), task.taskId());
        if (updated != 1) {
            throw new IllegalStateException("英雄战令任务领取行数异常");
        }
    }

    Set<RewardKey> claims(Key key) {
        return jdbc.query("""
                SELECT tier_level, track FROM game_commerce_hero_pass_reward
                WHERE server_id=? AND role_id=? AND season_id=?
                """, rows -> {
                    var result = new HashSet<RewardKey>();
                    while (rows.next()) {
                        result.add(new RewardKey(rows.getInt(1), HeroPassService.Track.valueOf(rows.getString(2))));
                    }
                    return result;
                }, key.serverId(), key.roleId(), key.seasonId());
    }

    void claimReward(Key key, RewardKey reward) {
        jdbc.update("""
                INSERT INTO game_commerce_hero_pass_reward (server_id, role_id, season_id, tier_level, track)
                VALUES (?,?,?,?,?)
                """, key.serverId(), key.roleId(), key.seasonId(), reward.level(), reward.track().name());
    }

    Receipt receipt(String serverId, String roleId, String requestId) {
        return jdbc.query("""
                SELECT command_key, receipt_json, receipt_hash FROM game_commerce_hero_pass_receipt
                WHERE server_id=? AND role_id=? AND request_id=?
                """, (row, index) -> new Receipt(row.getString(1), new Frozen(row.getString(2), row.getString(3))),
                serverId, roleId, requestId).stream().findFirst().orElse(null);
    }

    void saveReceipt(Key key, String requestId, String command, Frozen receipt) {
        jdbc.update("""
                INSERT INTO game_commerce_hero_pass_receipt
                (server_id, role_id, request_id, command_key, receipt_json, receipt_hash) VALUES (?,?,?,?,?,?)
                """, key.serverId(), key.roleId(), requestId, command, receipt.json(), receipt.hash());
    }
}
