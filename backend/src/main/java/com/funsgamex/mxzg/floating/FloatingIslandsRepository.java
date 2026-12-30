/** 浮空岛本服计分与榜单。角色档案在角色行锁下修改，总伤变化另由场次锁与未结条件保护。 */
package com.funsgamex.mxzg.floating;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.protocol.GameProtocol.FloatingIslandsRankEntry;
import com.funsgamex.mxzg.role.RoleProfile;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class FloatingIslandsRepository {
    record Progress(long total, long best, long reachedAt, int used, int bought) {
        int remaining(FloatingIslandsRules rules) {
            return rules.freeAttempts() + bought - used;
        }
    }

    record Entry(String roleId, String name, int level, int headId, int borderId, long total,
                 long best, long reachedAt, int rank) {
        FloatingIslandsRankEntry message() {
            return FloatingIslandsRankEntry.newBuilder().setRoleId(roleId).setName(name).setLevel(level)
                    .setHeadId(headId).setBorderId(borderId).setTotalDamage(total).setBestDamage(best)
                    .setLastDamageAt(reachedAt).setRank(rank).build();
        }
    }

    record Board(long total, List<Entry> entries, Entry own, boolean settled) {}

    private final JdbcTemplate jdbc;

    FloatingIslandsRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 关闭期优先选本服最后一场实际归档，长时间停服也能回看。 */
    LocalDate latestSettled(String server, LocalDate previous) {
        LocalDate day = jdbc.queryForObject("""
                SELECT MAX(session_day) FROM game_floating_session
                WHERE server_id=? AND session_day<=? AND settled_at IS NOT NULL
                """, (row, index) -> row.getObject(1, LocalDate.class), server, previous);
        return day == null ? previous : day;
    }

    Progress load(RoleProfile role, LocalDate day) {
        return jdbc.query("""
                SELECT total_damage,best_damage,last_damage_at,used_count,bought_count FROM game_floating_role
                WHERE server_id=? AND session_day=? AND role_id=?
                """, row -> row.next() ? new Progress(row.getLong(1), row.getLong(2), row.getLong(3),
                        row.getInt(4), row.getInt(5)) : new Progress(0, 0, 0, 0, 0), role.serverId(), day, role.id());
    }

    /** 先写场次再写角色。零伤仍消耗次数，不能刷新之前的同分达成时间。 */
    void score(RoleProfile role, LocalDate day, Progress before, long damage, long now) {
        if (damage < 0) {
            throw new IllegalStateException("浮空岛伤害为负数");
        }
        int changed = jdbc.update("""
                UPDATE game_floating_session SET total_damage=total_damage+?
                WHERE server_id=? AND session_day=? AND settled_at IS NULL
                """, damage, role.serverId(), day);
        if (changed != 1) {
            throw rejected("FLOATING_NOT_OPEN");
        }
        var after = new Progress(Math.addExact(before.total(), damage), Math.max(before.best(), damage),
                damage > 0 || before.used() == 0 ? now : before.reachedAt(), before.used() + 1, before.bought());
        save(role, day, before, after);
    }

    void purchase(RoleProfile role, LocalDate day, Progress before) {
        save(role, day, before, new Progress(before.total(), before.best(), before.reachedAt(),
                before.used(), before.bought() + 1));
    }

    /** 初始记录只可能由一次购买或一次挑战产生，未操作的读请求不建档。 */
    private void save(RoleProfile role, LocalDate day, Progress before, Progress after) {
        if (before.used() == 0 && before.bought() == 0) {
            jdbc.update("""
                    INSERT INTO game_floating_role(total_damage,best_damage,last_damage_at,used_count,bought_count,
                        server_id,session_day,role_id) VALUES (?,?,?,?,?,?,?,?)
                    """, after.total(), after.best(), after.reachedAt(), after.used(), after.bought(),
                    role.serverId(), day, role.id());
        } else if (jdbc.update("""
                UPDATE game_floating_role SET total_damage=?,best_damage=?,last_damage_at=?,used_count=?,bought_count=?
                WHERE server_id=? AND session_day=? AND role_id=? AND used_count=? AND bought_count=?
                """, after.total(), after.best(), after.reachedAt(), after.used(), after.bought(),
                role.serverId(), day, role.id(), before.used(), before.bought()) != 1) {
            throw new IllegalStateException("浮空岛角色场次记录已变化");
        }
    }

    /** 总伤、前排和本人从同一条语句的快照读取。首页仅取前三，完整榜才计算窗口外名次。 */
    Board board(RoleProfile role, LocalDate day, boolean ranking) {
        String leaders = """
                SELECT role_id,total_damage,best_damage,last_damage_at,%s AS place
                FROM game_floating_role WHERE server_id=? AND session_day=? AND total_damage>0
                ORDER BY total_damage DESC,last_damage_at,role_id %s
                """.formatted(ranking ? "ROW_NUMBER() OVER (ORDER BY total_damage DESC,last_damage_at,role_id)" : "0",
                        ranking ? "" : "LIMIT 3");
        String query = """
                SELECT s.total_damage,p.role_id,r.nickname,r.role_level,r.head_id,r.border_id,
                       p.total_damage,p.best_damage,p.last_damage_at,p.place,s.settled_at
                FROM game_floating_session s LEFT JOIN (%s) p ON (p.place<=50 OR p.role_id=?)
                LEFT JOIN game_role r ON r.id=p.role_id AND r.server_id=s.server_id
                WHERE s.server_id=? AND s.session_day=?
                ORDER BY p.total_damage DESC,p.last_damage_at,p.role_id
                """.formatted(leaders);
        return jdbc.query(query, row -> {
            long total = 0;
            boolean settled = false;
            var leadersList = new ArrayList<Entry>();
            var own = new Entry(role.id(), role.nickname(), role.level(), role.basics().headId(),
                    role.basics().borderId(), 0, 0, 0, 0);
            while (row.next()) {
                total = row.getLong(1);
                settled = row.getObject(11) != null;
                if (row.getString(2) == null) {
                    continue;
                }
                var entry = new Entry(row.getString(2), row.getString(3), row.getInt(4), row.getInt(5),
                        row.getInt(6), row.getLong(7), row.getLong(8), row.getLong(9),
                        ranking ? row.getInt(10) : leadersList.size() + 1);
                if (entry.rank() <= 50) {
                    leadersList.add(entry);
                }
                if (entry.roleId().equals(role.id())) {
                    own = entry;
                }
            }
            return new Board(total, List.copyOf(leadersList), own, settled);
        }, role.serverId(), day, role.id(), role.serverId(), day);
    }
}
