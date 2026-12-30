/** 时空魔塔进度仓储。调用方持有角色锁，查询按日、周投影，不覆盖待结算的历史数据。 */
package com.funsgamex.mxzg.timetower;

import com.funsgamex.mxzg.protocol.GameProtocol.TimeTowerRankEntry;
import com.funsgamex.mxzg.protocol.GameProtocol.TimeTowerRankState;
import com.funsgamex.mxzg.role.RoleProfile;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Repository
class TimeTowerRepository {
    record Progress(boolean exists, int layer, int maximum, long reachedAt, long power, int failures,
                    int weekPass, List<Integer> marks, long loginAt) {
        /** 败战只扣心，保留达到本层的原始排序依据和评分。 */
        Progress failed() {
            return new Progress(true, layer, maximum, reachedAt, power, failures + 1, weekPass, marks, loginAt);
        }

        /** 周内新增层数包含跳关。登录时间随突破留证，用于延迟结算。 */
        Progress advanced(TimeTowerRules.Progress result, long now, int score, long login) {
            int next = result.jumpedToMission();
            return new Progress(true, next, Math.max(maximum, next), now, score, failures, weekPass + next - layer,
                    result.marks(), login);
        }
    }

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    TimeTowerRepository(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    Progress load(RoleProfile role, TimeTowerSchedule phase) {
        return jdbc.query("""
                SELECT * FROM game_time_tower_role WHERE server_id=? AND role_id=?
                """, row -> {
            if (!row.next()) {
                return new Progress(false, 0, 0, 0, 0, 0, 0, List.of(), 0);
            }
            boolean today = phase.day().equals(row.getDate("fail_day").toLocalDate());
            boolean thisWeek = phase.week().equals(row.getDate("season_week").toLocalDate());
            return new Progress(true, row.getInt("current_layer"), row.getInt("max_layer"), row.getLong("reached_at"),
                    row.getLong("best_power"), today ? row.getInt("fail_count") : 0, thisWeek ? row.getInt("week_pass") : 0,
                    mapper.readValue(row.getString("marks_json"), new TypeReference<List<Integer>>() {}),
                    row.getLong("last_win_login_at"));
        }, role.serverId(), role.id());
    }

    /** 当天或本周首次挑战时才落库重置值，永不在周榜冻结之前覆写上一周。 */
    void save(RoleProfile role, TimeTowerSchedule phase, Progress before, Progress after) {
        String sql = before.exists() ? """
                UPDATE game_time_tower_role SET current_layer=?,max_layer=?,reached_at=?,best_power=?,fail_count=?,
                    fail_day=?,season_week=?,week_pass=?,marks_json=?,last_win_login_at=? WHERE server_id=? AND role_id=?
                """ : """
                INSERT INTO game_time_tower_role(current_layer,max_layer,reached_at,best_power,fail_count,fail_day,
                    season_week,week_pass,marks_json,last_win_login_at,server_id,role_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
                """;
        if (jdbc.update(sql, after.layer(), after.maximum(), after.reachedAt(), after.power(), after.failures(),
                phase.day(), phase.week(), after.weekPass(), mapper.writeValueAsString(after.marks()),
                after.loginAt(), role.serverId(), role.id()) != 1) {
            throw new IllegalStateException("时空魔塔进度写入失败");
        }
    }

    /** 先在本服永久进度上排出真实名次，再由同一个查询截取前五十和本人。 */
    TimeTowerRankState rank(RoleProfile role, TimeTowerSchedule phase) {
        var own = TimeTowerRankEntry.newBuilder().setRoleId(role.id()).setName(role.nickname()).setLevel(role.level())
                .setHeadId(role.basics().headId()).setBorderId(role.basics().borderId())
                .setRank(0).setCurrentLayer(0).setPower(0).setReachedAt(0);
        var board = TimeTowerRankState.newBuilder().setRoleId(role.id()).setSeasonWeek(phase.week().toString()).setOwn(own);
        return jdbc.query("""
                SELECT p.*,r.nickname,r.role_level,r.head_id,r.border_id FROM (
                    SELECT server_id,role_id,current_layer,reached_at,best_power,
                           ROW_NUMBER() OVER (ORDER BY current_layer DESC,reached_at,best_power DESC,role_id) AS place
                    FROM game_time_tower_role WHERE server_id=? AND current_layer>0
                ) p JOIN game_role r ON r.server_id=p.server_id AND r.id=p.role_id
                WHERE p.place<=50 OR p.role_id=? ORDER BY p.place
                """, row -> {
            while (row.next()) {
                var entry = TimeTowerRankEntry.newBuilder().setRoleId(row.getString("role_id"))
                        .setRank(row.getInt("place")).setName(row.getString("nickname")).setLevel(row.getInt("role_level"))
                        .setHeadId(row.getInt("head_id")).setBorderId(row.getInt("border_id"))
                        .setCurrentLayer(row.getInt("current_layer")).setReachedAt(row.getLong("reached_at"))
                        .setPower(row.getLong("best_power"));
                if (entry.getRank() <= 50) {
                    board.addEntries(entry);
                }
                if (role.id().equals(entry.getRoleId())) {
                    board.setOwn(entry);
                }
            }
            return board.build();
        }, role.serverId(), role.id());
    }
}
