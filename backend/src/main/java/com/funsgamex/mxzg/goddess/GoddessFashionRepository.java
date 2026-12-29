/** 羁绊幻化的角色级读写与回执。所有写入由服务在持有角色锁的事务内调用。 */
package com.funsgamex.mxzg.goddess;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.goddess.GoddessFashionService.Receipt;
import com.funsgamex.mxzg.goddess.GoddessFashionService.Task;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class GoddessFashionRepository {
    private final JdbcTemplate jdbc;
    private final GoddessFashionRules rules;
    private final RewardReceiptPayloads payloads;

    GoddessFashionRepository(JdbcTemplate jdbc, GoddessFashionRules rules, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.rules = rules;
        this.payloads = payloads;
    }

    /** 穿戴以本人已激活的记录为准，缺行和卸下都不提供战场外观。 */
    int equippedType(String role) {
        return jdbc.query("""
                SELECT f.equipped_type FROM game_goddess_fashion f JOIN game_goddess_fashion_unlock u
                  ON f.role_id=u.role_id AND f.equipped_type=u.fashion_type WHERE f.role_id=?
                """, rs -> rs.next() ? rs.getInt(1) : 0, role);
    }

    /** 仅供当前状态或新战斗冻结使用，历史回放不查当前穿戴。 */
    public Integer equippedId(String roleId) {
        int type = equippedType(roleId);
        return type == 0 ? null : rules.fashion(type).fashionId();
    }

    List<Integer> activeTypes(String role) {
        return jdbc.queryForList("""
                SELECT fashion_type FROM game_goddess_fashion_unlock WHERE role_id=? ORDER BY fashion_type
                """, Integer.class, role);
    }

    /** 塔最高层、历史升星回执、先知抽数均随老号保留，不读取名册或置换记录。 */
    List<Task> tasks(String role) {
        Map<Integer, Long> history = jdbc.queryForObject("""
                SELECT r.role_level, COALESCE(t.highest_cleared,0), COALESCE(p.total_draws,0),
                       (SELECT COUNT(*) FROM game_hero_star_request s WHERE s.role_id=r.id AND s.to_star=10)
                FROM game_role r LEFT JOIN game_tower t ON t.role_id=r.id
                LEFT JOIN game_prophet_state p ON p.role_id=r.id WHERE r.id=?
                """, (rs, row) -> Map.of(100100, rs.getLong(1), 100200, rs.getLong(2),
                        100300, rs.getLong(4), 100400, rs.getLong(3)), role);
        var claimed = jdbc.queryForList("SELECT task_id FROM game_goddess_fashion_task WHERE role_id=?",
                Integer.class, role);
        return rules.tasks().stream().map(task -> new Task(task.taskId(),
                Math.clamp(history.get(task.taskId()), 0, task.target()), task.target(),
                claimed.contains(task.taskId()))).toList();
    }

    void claim(String role, int task) {
        jdbc.update("INSERT INTO game_goddess_fashion_task(role_id,task_id) VALUES (?,?)", role, task);
    }

    void activate(String role, int type) {
        jdbc.update("INSERT INTO game_goddess_fashion_unlock(role_id,fashion_type) VALUES (?,?)", role, type);
    }

    void equip(String role, int type) {
        if (jdbc.update("UPDATE game_goddess_fashion SET equipped_type=? WHERE role_id=?", type, role) == 0) {
            jdbc.update("INSERT INTO game_goddess_fashion(role_id,equipped_type) VALUES (?,?)", role, type);
        }
    }

    /** 回执绑定原操作、请求号、角色和版本，损坏时拒绝重新扣发。 */
    Receipt replay(String role, String id, String operation, String fingerprint) {
        return jdbc.query("""
                SELECT request_fingerprint,receipt_json,receipt_hash FROM game_goddess_fashion_request
                WHERE role_id=? AND request_id=?
                """, rs -> {
            if (!rs.next()) {
                return null;
            }
            if (!fingerprint.equals(rs.getString(1))) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            var saved = payloads.read(rs.getString(2), rs.getString(3), Receipt.class);
            if (!role.equals(saved.roleId()) || !id.equals(saved.requestId()) || !operation.equals(saved.operation())
                    || !role.equals(saved.state().roleId()) || saved.assetRevision() != saved.state().assetRevision()
                    || (saved.actual() != null && !role.equals(saved.actual().roleId()))) {
                throw new IllegalStateException("羁绊幻化回执归属或版本异常");
            }
            return saved;
        }, role, id);
    }

    void record(Receipt result, String fingerprint, long now) {
        var frozen = payloads.freeze(result);
        jdbc.update("""
                INSERT INTO game_goddess_fashion_request(role_id,request_id,request_fingerprint,
                    receipt_json,receipt_hash,created_at) VALUES (?,?,?,?,?,?)
                """, result.roleId(), result.requestId(), fingerprint, frozen.json(), frozen.hash(), now);
    }
}
