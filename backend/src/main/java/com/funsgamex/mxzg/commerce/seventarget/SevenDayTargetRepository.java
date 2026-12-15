/** 七日目标的轮次、任务、宝箱与冻结请求。所有写入共用调用方事务与角色首锁。 */
package com.funsgamex.mxzg.commerce.seventarget;

import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads.Frozen;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class SevenDayTargetRepository {
    record Actor(String server, String role, int level) {}
    record Round(String version, boolean initialized, long revision, long paid, int day, boolean unlocked) {}
    record Request(String command, Frozen receipt) {}
    record Entry(long progress, boolean claimed) {
        static final Entry EMPTY = new Entry(0, false);
    }

    private final JdbcTemplate jdbc;

    private final RewardReceiptPayloads payloads;

    SevenDayTargetRepository(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.payloads = payloads;
        this.jdbc = jdbc;
    }

    Actor lock(String role) {
        return jdbc.query("SELECT server_id, role_level FROM game_role WHERE id=? FOR UPDATE",
                (r, i) -> new Actor(r.getString(1), role, r.getInt(2)), role).stream().findFirst().orElse(null);
    }

    Long opened(String server) {
        return jdbc.query("SELECT opened_at_seconds FROM game_server WHERE id=?",
                rows -> rows.next() ? rows.getObject(1, Long.class) : null, server);
    }

    Round round(Actor a, int round) {
        return jdbc.query("""
                SELECT rules_version,initialized,revision,paid_minor,current_day,unlocked
                FROM game_seven_target_round WHERE server_id=? AND role_id=? AND round_id=?
                """, (r, i) -> new Round(r.getString(1), r.getBoolean(2), r.getLong(3), r.getLong(4),
                r.getInt(5), r.getBoolean(6)), a.server(), a.role(), round).stream().findFirst().orElse(null);
    }

    /** 同版本首次开轮才写入。已绑定旧版本时必须验摘要并使用原表，不以新表兜底。 */
    SevenDayTargetRules.Round plan(SevenDayTargetRules rules, int round, Round bound) {
        if (bound == null) {
            var present = jdbc.queryForList("""
                    SELECT rules_hash FROM game_seven_target_rules WHERE rules_version=? AND round_id=?
                    """, String.class, rules.version(), round);
            if (present.isEmpty()) {
                var snapshot = payloads.freeze(rules.round(round));
                jdbc.update("""
                        INSERT INTO game_seven_target_rules(rules_version,round_id,rules_json,rules_hash)
                        VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE rules_version=VALUES(rules_version)
                        """, rules.version(), round, snapshot.json(), snapshot.hash());
            }
        } else if (!bound.version().equals(rules.version())) {
            return jdbc.queryForObject("""
                    SELECT rules_json,rules_hash FROM game_seven_target_rules WHERE rules_version=? AND round_id=?
                    """, (r, i) -> payloads.read(r.getString(1), r.getString(2), SevenDayTargetRules.Round.class),
                    bound.version(), round);
        }
        return rules.round(round);
    }

    void save(Actor a, int round, Round state) {
        jdbc.update("""
                INSERT INTO game_seven_target_round
                    (server_id,role_id,round_id,rules_version,initialized,revision,paid_minor,current_day,unlocked)
                VALUES (?,?,?,?,TRUE,?,?,?,?)
                ON DUPLICATE KEY UPDATE initialized=TRUE,revision=VALUES(revision),paid_minor=VALUES(paid_minor),
                    current_day=VALUES(current_day),unlocked=VALUES(unlocked)
                """, a.server(), a.role(), round, state.version(), state.revision(), state.paid(),
                state.day(), state.unlocked());
    }

    Map<Integer, Entry> tasks(Actor a, int round) {
        var tasks = new HashMap<Integer, Entry>();
        jdbc.query("""
                SELECT task_id,progress,claimed FROM game_seven_target_task
                WHERE server_id=? AND role_id=? AND round_id=?
                """, row -> {
            tasks.put(row.getInt(1), new Entry(row.getLong(2), row.getBoolean(3)));
        }, a.server(), a.role(), round);
        return tasks;
    }

    /** 同批只写有增量的任务，进度写入不能抹除已领标记。 */
    void advance(Actor a, int round, Map<Integer, Long> amounts) {
        if (!amounts.isEmpty()) {
            jdbc.batchUpdate("""
                    INSERT INTO game_seven_target_task(server_id,role_id,round_id,task_id,progress,claimed)
                    VALUES (?,?,?,?,?,FALSE) ON DUPLICATE KEY UPDATE progress=VALUES(progress)
                    """, amounts.entrySet().stream().map(e -> new Object[]{
                    a.server(), a.role(), round, e.getKey(), e.getValue()}).toList());
        }
    }

    Set<Integer> boxes(Actor a, int round) {
        return new HashSet<>(jdbc.queryForList("""
                SELECT box_id FROM game_seven_target_box WHERE server_id=? AND role_id=? AND round_id=?
                """, Integer.class, a.server(), a.role(), round));
    }

    void claimTask(Actor a, int round, int task) {
        if (jdbc.update("""
                UPDATE game_seven_target_task SET claimed=TRUE
                WHERE server_id=? AND role_id=? AND round_id=? AND task_id=? AND claimed=FALSE
                """, a.server(), a.role(), round, task) != 1) {
            throw new IllegalStateException("任务进度缺失或已领取");
        }
    }

    void claimBox(Actor a, int round, int box) {
        jdbc.update("INSERT INTO game_seven_target_box(server_id,role_id,round_id,box_id) VALUES (?,?,?,?)",
                a.server(), a.role(), round, box);
    }

    Request request(Actor a, String id) {
        return jdbc.query("""
                SELECT command_key,receipt_json,receipt_hash FROM game_seven_target_request
                WHERE server_id=? AND role_id=? AND request_id=?
                """, (r, i) -> new Request(r.getString(1), new Frozen(r.getString(2), r.getString(3))),
                a.server(), a.role(), id).stream().findFirst().orElse(null);
    }

    void remember(Actor a, String id, String command, Frozen receipt) {
        jdbc.update("""
                INSERT INTO game_seven_target_request(server_id,role_id,request_id,command_key,receipt_json,receipt_hash)
                VALUES (?,?,?,?,?,?)
                """, a.server(), a.role(), id, command, receipt.json(), receipt.hash());
    }
}
