/** 诸神遗迹进度和原始回执持久化。所有读写均在服务已持有角色行锁的事务内完成。 */
package com.funsgamex.mxzg.ruins;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.rank.RankService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.ruins.GodRelicRules.Mission;
import com.funsgamex.mxzg.ruins.GodRelicService.Action;
import com.funsgamex.mxzg.ruins.GodRelicService.Command;
import com.funsgamex.mxzg.ruins.GodRelicService.Receipt;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.ObjectMapper;

@Repository
class GodRelicRepository {
    private record Frozen(Receipt receipt, String reportHash) {}

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final RewardReceiptPayloads payloads;

    GodRelicRepository(JdbcTemplate jdbc, ObjectMapper mapper, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.payloads = payloads;
    }

    /** 只在建档或跨日时写入日次，不覆盖永久进度。 */
    void resetDay(String role, LocalDate today, int free) {
        var days = jdbc.query("SELECT reset_day FROM game_god_relic_role WHERE role_id=?",
                (row, i) -> row.getObject(1, LocalDate.class), role);
        if (days.isEmpty()) {
            jdbc.update("INSERT INTO game_god_relic_role(role_id,reset_day,challenge_count) VALUES(?,?,?)",
                    role, today, free);
        } else if (!days.getFirst().equals(today)) {
            jdbc.update("UPDATE game_god_relic_role SET reset_day=?,challenge_count=?,buy_count=0 WHERE role_id=?",
                    today, free, role);
        }
    }

    /** 关卡和星箱按编号有序投影，回执重放无需读取当前配置。 */
    GodRelicProgress load(String role) {
        var p = jdbc.queryForObject("SELECT * FROM game_god_relic_role WHERE role_id=?", (row, i) ->
                new GodRelicProgress(role, row.getObject("reset_day", LocalDate.class), row.getInt("max_chapter"),
                        row.getInt("max_level"), row.getInt("sum_star"), row.getInt("challenge_count"),
                        row.getInt("buy_count"), row.getLong("updated_at")), role);
        jdbc.query("SELECT * FROM game_god_relic_level WHERE role_id=?", row -> {
            var targets = List.of(mapper.readValue(row.getString("best_targets_json"), Integer[].class));
            if (targets.size() != row.getInt("best_star_count")) {
                throw new IllegalStateException("遗迹历史目标与星数不符");
            }
            p.best.put((row.getInt("chapter") - 1) * 10 + row.getInt("level"), targets);
        }, role);
        p.claimed.addAll(jdbc.queryForList("SELECT reward_id FROM game_god_relic_star_reward WHERE role_id=?",
                Integer.class, role));
        return p;
    }

    void save(GodRelicProgress p) {
        jdbc.update("""
                UPDATE game_god_relic_role SET max_chapter=?,max_level=?,sum_star=?,challenge_count=?,
                    buy_count=?,updated_at=? WHERE role_id=?
                """, p.chapter, p.level, p.stars, p.remaining, p.bought, p.reachedAt, p.roleId);
    }

    /** 同星整组替换。首通插入和重打更新分开，避免依赖 MySQL 独有的 UPSERT 语法。 */
    void saveBest(String role, Mission mission, List<Integer> targets, boolean first) {
        String json = mapper.writeValueAsString(targets);
        if (first) {
            jdbc.update("""
                    INSERT INTO game_god_relic_level(role_id,chapter,level,best_targets_json,best_star_count)
                    VALUES (?,?,?,?,?)
                    """, role, mission.chapter(), mission.level(), json, targets.size());
        } else {
            jdbc.update("""
                    UPDATE game_god_relic_level SET best_targets_json=?,best_star_count=?
                    WHERE role_id=? AND chapter=? AND level=?
                    """, json, targets.size(), role, mission.chapter(), mission.level());
        }
    }

    void claim(String role, int rewardId, long seconds) {
        jdbc.update("INSERT INTO game_god_relic_star_reward(role_id,reward_id,claimed_at) VALUES(?,?,?)",
                role, rewardId, seconds);
    }

    /** 以角色实际归属区服限定排名窗口。榜外个人行保留真实名次，零星不占名额。 */
    List<RankService.Entry> rank(String server, String role) {
        return jdbc.query("""
                WITH ranked AS (
                    SELECT p.role_id,p.sum_star,
                        ROW_NUMBER() OVER (ORDER BY p.sum_star DESC,p.updated_at,p.role_id) AS pos
                    FROM game_god_relic_role p JOIN game_role owner ON owner.id=p.role_id
                    WHERE owner.server_id=? AND p.sum_star>0
                )
                SELECT r.id,r.nickname,r.role_level,r.head_id,r.border_id,s.sum_star,s.pos
                FROM game_role r LEFT JOIN ranked s ON s.role_id=r.id
                WHERE r.server_id=? AND (s.pos<=50 OR r.id=?)
                ORDER BY s.pos,r.id
                """, (row, index) -> new RankService.Entry(row.getInt("pos"), row.getString("id"), server,
                row.getString("nickname"), row.getLong("sum_star"), row.getInt("role_level"),
                row.getInt("head_id"), row.getInt("border_id"), 0, ""), server, server, role);
    }

    /** 回执与战报同事务冻结，原始 Protobuf 战报以长度分隔保存，不丢失双波顺序。 */
    void record(Receipt receipt) {
        var command = receipt.command();
        byte[] reports = encode(receipt.battleReports());
        var frozen = payloads.freeze(new Frozen(receipt, digest(reports)));
        jdbc.update("""
                INSERT INTO game_god_relic_request(role_id,action,request_id,request_fingerprint,
                    asset_revision,receipt_json,receipt_hash,report_bytes) VALUES(?,?,?,?,?,?,?,?)
                """, receipt.state().roleId(), command.action().name(), command.requestId(),
                payloads.freeze(command).hash(), receipt.state().assetRevision(), frozen.json(), frozen.hash(), reports);
    }

    /** 已存在回执时从不重算；异参冲突或历史数据损坏均终止本次请求。 */
    Receipt replay(String role, Command command) {
        return jdbc.query("SELECT * FROM game_god_relic_request WHERE role_id=? AND action=? AND request_id=?", row -> {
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
                throw new IllegalStateException("遗迹回执或战报损坏");
            }
            if (!command.equals(r.command())) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            return r.withReports(decode(bytes));
        }, role, command.action().name(), command.requestId());
    }

    private static byte[] encode(List<BattleReplay> reports) {
        if (reports.isEmpty()) {
            return null;
        }
        var output = new ByteArrayOutputStream();
        try {
            for (var report : reports) {
                report.writeDelimitedTo(output);
            }
            return output.toByteArray();
        } catch (IOException error) {
            throw new IllegalStateException("遗迹战报保存失败", error);
        }
    }

    private static List<BattleReplay> decode(byte[] bytes) {
        if (bytes == null) {
            return List.of();
        }
        var input = new ByteArrayInputStream(bytes);
        var reports = new ArrayList<BattleReplay>();
        try {
            while (input.available() > 0) {
                reports.add(BattleReplay.parseDelimitedFrom(input));
            }
            return List.copyOf(reports);
        } catch (IOException error) {
            throw new IllegalStateException("遗迹战报读取失败", error);
        }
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
