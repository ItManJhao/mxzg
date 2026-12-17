/**
 * 女神 VIP 读口、共享养成进度和成功回执。持有依赖游戏角色的原女神 VIP，
 * 进度及回执只允许女神服务在持有角色锁的资产事务内写入。
 */
package com.funsgamex.mxzg.goddess;

import com.funsgamex.mxzg.reward.RewardGrantResult;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.ObjectMapper;

@Repository
class GoddessRepository {
    /** 查询得到的持久 VIP 与全女神共享养成，版本随成功培养递增。 */
    record Progress(int vip, long version, int level, int experience, int skillLevel, int breakLevel, int refineLevel,
                    int soulCount, int washLevel, int resetCount) {}

    /** 原请求参数与已提交资产版本，用于重试时识别同一培养操作。 */
    record Stored(int type, String operation, long previousVersion, long assetRevision, int quantity,
                  RewardGrantResult actual) {}

    /** 角色、库存和女神修改共用的数据库事务资源。 */
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    /** 注入当前数据源的 JDBC 访问入口。 */
    GoddessRepository(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.mapper = mapper;
        this.jdbc = jdbc;
    }

    /** 通过同一次查询观察女神持有来源和持久进度。没有培养记录时使用原初始档。 */
    Progress progress(String roleId) {
        return jdbc.queryForObject("""
                SELECT game_role.goddess_vip, COALESCE(g.version,0), COALESCE(g.goddess_level,1),
                       COALESCE(g.goddess_experience,0), COALESCE(g.skill_level,1),
                       COALESCE(g.break_level,0), COALESCE(g.refine_level,0),
                       COALESCE(g.soul_count,0), COALESCE(g.wash_level,0), COALESCE(g.reset_count,0)
                  FROM game_role LEFT JOIN game_goddess_training g ON game_role.id=g.role_id
                 WHERE game_role.id=?
                """, (row, index) -> new Progress(row.getInt(1), row.getLong(2), row.getInt(3), row.getInt(4),
                row.getInt(5), row.getInt(6), row.getInt(7), row.getInt(8), row.getInt(9), row.getInt(10)), roleId);
    }

    /** 版本 0 代表首次培养，创建进度行。后续只覆盖本角色已存在的记录。 */
    void saveProgress(String roleId, Progress updated) {
        if (updated.version() == 1) {
            jdbc.update("""
                    INSERT INTO game_goddess_training(role_id,version,goddess_level,goddess_experience,skill_level,
                        break_level,refine_level,soul_count,wash_level,reset_count) VALUES (?,?,?,?,?,?,?,?,?,?)
                    """, roleId, updated.version(), updated.level(), updated.experience(), updated.skillLevel(),
                    updated.breakLevel(), updated.refineLevel(), updated.soulCount(), updated.washLevel(),
                    updated.resetCount());
            return;
        }
        int rows = jdbc.update("""
                UPDATE game_goddess_training SET version=?,goddess_level=?,goddess_experience=?,skill_level=?,
                    break_level=?,refine_level=?,soul_count=?,wash_level=?,reset_count=?
                 WHERE role_id=? AND version=?
                """, updated.version(), updated.level(), updated.experience(), updated.skillLevel(),
                updated.breakLevel(), updated.refineLevel(), updated.soulCount(), updated.washLevel(),
                updated.resetCount(), roleId, updated.version() - 1);
        if (rows != 1) {
            throw new IllegalStateException("女神养成版本在角色锁内发生变化");
        }
    }

    /** 查找已成功提交且属于该角色的请求，没有成功记录时返回空。 */
    Stored receipt(String roleId, String requestId) {
        return jdbc.query("""
                SELECT goddess_type,action_type,previous_version,asset_revision,action_quantity,reward_payload
                  FROM game_goddess_training_receipt WHERE role_id=? AND request_id=?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            String operation = row.getString(2);
            String payload = row.getString(6);
            var actual = payload == null ? null : mapper.readValue(payload, RewardGrantResult.class);
            if ("RESET".equals(operation) != (actual != null) || actual != null && !roleId.equals(actual.roleId())) {
                throw new IllegalStateException("女神培养回执的返还明细缺失或归属不符");
            }
            return new Stored(row.getInt(1), operation, row.getLong(3), row.getLong(4), row.getInt(5), actual);
        }, roleId, requestId);
    }

    /** 保存成功请求的确认参数及原提交版本，重复请求用同一记录恢复。 */
    void saveReceipt(String roleId, String requestId, Stored stored) {
        jdbc.update("""
                INSERT INTO game_goddess_training_receipt(role_id,request_id,goddess_type,action_type,previous_version,
                    asset_revision,action_quantity,reward_payload) VALUES (?,?,?,?,?,?,?,?)
                """, roleId, requestId, stored.type(), stored.operation(), stored.previousVersion(),
                stored.assetRevision(), stored.quantity(),
                stored.actual() == null ? null : mapper.writeValueAsString(stored.actual()));
    }
}
