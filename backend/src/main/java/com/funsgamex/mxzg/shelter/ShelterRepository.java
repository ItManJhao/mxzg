/** 庇护所持久化。角色行锁由服务统一取得，轮次仅在建轮或过期时争用区服行。 */
package com.funsgamex.mxzg.shelter;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.hero.HeroOccupancy;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.rank.RankService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.shelter.ShelterService.Command;
import com.funsgamex.mxzg.shelter.ShelterService.Receipt;
import com.google.protobuf.InvalidProtocolBufferException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.ZoneId;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.TreeMap;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Repository
class ShelterRepository implements HeroOccupancy.PersistentLineup {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final RewardReceiptPayloads payloads;

    record Round(long start, long end) {}
    private record Frozen(String commandHash, Receipt receipt, String reportHash) {}

    ShelterRepository(JdbcTemplate jdbc, ObjectMapper mapper, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.payloads = payloads;
    }

    /** 首次以当天零点开轮。跨多轮空窗按原边界推进，时间回拨不重开旧轮。 */
    Round currentRound(String server, long now, int days) {
        var round = readRound(server);
        if (round == null) {
            var day = Instant.ofEpochSecond(now).atZone(ZONE).toLocalDate();
            long start = day.atStartOfDay(ZONE).toEpochSecond();
            long end = day.plusDays(days).atStartOfDay(ZONE).toEpochSecond();
            try {
                jdbc.update("""
                        INSERT INTO game_shelter_round(server_id,round_id,started_at_seconds,ends_at_seconds)
                        VALUES (?,?,?,?)
                        """, server, start, start, end);
                return new Round(start, end);
            } catch (DuplicateKeyException concurrentCreation) {
                round = readRound(server);
            }
        }
        if (now >= round.end()) {
            long period = days * 86400L;
            long start = round.end() + (now - round.end()) / period * period;
            jdbc.update("""
                    UPDATE game_shelter_round SET round_id=?,started_at_seconds=?,ends_at_seconds=?
                    WHERE server_id=? AND round_id=?
                    """, start, start, start + period, server, round.start());
            round = readRound(server);
        }
        if (now < round.start() || now >= round.end()) {
            throw rejected("SHELTER_ROUND_CHANGED");
        }
        return round;
    }

    private Round readRound(String server) {
        return jdbc.query("SELECT started_at_seconds,ends_at_seconds FROM game_shelter_round WHERE server_id=?",
                row -> row.next() ? new Round(row.getLong(1), row.getLong(2)) : null, server);
    }

    /** 只保护当前轮已锁定的队伍。过期秒即放行，不触发懒换轮。 */
    @Override
    public boolean usesAnyHero(String roleId, Set<String> heroIds, long nowSeconds) {
        return jdbc.query("""
                SELECT p.team_json FROM game_shelter_progress p
                JOIN game_shelter_round r ON r.server_id=p.server_id AND r.round_id=p.current_round_id
                WHERE p.role_id=? AND p.team_locked=TRUE AND r.started_at_seconds<=? AND r.ends_at_seconds>?
                """, row -> {
            if (!row.next()) {
                return false;
            }
            List<ShelterCombat.Fighter> team = mapper.readValue(row.getString(1), new TypeReference<>() {});
            return team.stream().anyMatch(fighter -> heroIds.contains(fighter.heroId()));
        }, roleId, nowSeconds, nowSeconds);
    }

    /** 登录只预取已有且到期的角色，不为未进入过的角色开图。 */
    boolean expired(String role, long now) {
        return jdbc.query("""
                SELECT p.current_round_id,r.round_id,r.ends_at_seconds FROM game_shelter_progress p
                JOIN game_shelter_round r ON r.server_id=p.server_id WHERE p.role_id=?
                """, row -> row.next() && (row.getLong(1) != row.getLong(2) || now >= row.getLong(3)), role);
    }

    /** 冻结阵容不反查当前英雄。新轮只读历史和剩余库存，旧轮战斗快照不参与恢复。 */
    ShelterProgress load(String role, String server, long round) {
        var progress = jdbc.query("""
                SELECT * FROM game_shelter_progress WHERE role_id=? AND server_id=?
                """, row -> {
            var p = new ShelterProgress(role, server);
            if (!row.next()) {
                return p;
            }
            p.best = row.getInt("max_cleared_floor");
            p.bestAt = row.getLong("max_cleared_at_seconds");
            p.revision = row.getLong("revision");
            p.roundId = row.getLong("current_round_id");
            if (p.roundId != round) {
                return p;
            }
            p.start = row.getInt("start_floor");
            p.floor = row.getInt("current_floor");
            p.wins = row.getInt("win_times");
            p.team = mapper.readValue(row.getString("team_json"), new TypeReference<>() {});
            p.bosses = mapper.readValue(row.getString("bosses_json"), new TypeReference<>() {});
            p.cells = mapper.readValue(row.getString("grids_json"), new TypeReference<>() {});
            p.misses = mapper.readValue(row.getString("misses_json"), new TypeReference<>() {});
            p.buffs = mapper.readValue(row.getString("buffs_json"), new TypeReference<TreeMap<Integer, Long>>() {});
            p.shop = mapper.readValue(row.getString("shop_json"), new TypeReference<>() {});
            p.claimed = mapper.readValue(row.getString("claimed_json"), new TypeReference<>() {});
            p.earnings = mapper.readValue(row.getString("earnings_json"), new TypeReference<TreeMap<Integer, Long>>() {});
            if (p.team.size() > 6 || p.team.isEmpty() == row.getBoolean("team_locked")
                    || p.bosses.size() != 5 || p.cells.size() != 20) {
                throw new IllegalStateException("庇护所战斗或地图快照损坏");
            }
            return p;
        }, role, server);
        if (progress.roundId != 0) {
            jdbc.query("""
                    SELECT item_id,quantity,used_round_id,used_in_round FROM game_shelter_inventory
                    WHERE role_id=? ORDER BY item_id
                    """, row -> {
                if (row.getLong(3) != progress.roundId) {
                    throw new IllegalStateException("庇护所库存轮次不符");
                }
                int item = row.getInt(1);
                progress.inventory.put(item, new ShelterState.Stock(item, row.getLong(2), row.getInt(4)));
            }, role);
            if (progress.inventory.size() != 4) {
                throw new IllegalStateException("庇护所库存缺失");
            }
        }
        return progress;
    }

    /** 角色进度和四项专属道具与发奖、回执同事务，异常时整笔回滚。 */
    void save(ShelterProgress p, boolean create) {
        String sql = create ? """
                INSERT INTO game_shelter_progress
                    (max_cleared_floor,max_cleared_at_seconds,current_round_id,start_floor,current_floor,revision,
                     win_times,team_locked,team_json,bosses_json,grids_json,misses_json,buffs_json,shop_json,
                     claimed_json,earnings_json,role_id,server_id)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """ : """
                UPDATE game_shelter_progress SET max_cleared_floor=?,max_cleared_at_seconds=?,current_round_id=?,
                    start_floor=?,current_floor=?,revision=?,win_times=?,team_locked=?,team_json=?,bosses_json=?,
                    grids_json=?,misses_json=?,buffs_json=?,shop_json=?,claimed_json=?,earnings_json=?
                WHERE role_id=? AND server_id=?
                """;
        if (jdbc.update(sql, p.best, p.bestAt, p.roundId, p.start, p.floor, p.revision, p.wins, !p.team.isEmpty(),
                mapper.writeValueAsString(p.team), mapper.writeValueAsString(p.bosses),
                mapper.writeValueAsString(p.cells), mapper.writeValueAsString(p.misses),
                mapper.writeValueAsString(p.buffs), mapper.writeValueAsString(p.shop),
                mapper.writeValueAsString(p.claimed), mapper.writeValueAsString(p.earnings), p.role, p.server) != 1) {
            throw new IllegalStateException("庇护所进度写入失败");
        }
        for (var stock : p.inventory.values()) {
            jdbc.update(create ? """
                    INSERT INTO game_shelter_inventory(quantity,used_round_id,used_in_round,role_id,item_id)
                    VALUES (?,?,?,?,?)
                    """ : """
                    UPDATE game_shelter_inventory SET quantity=?,used_round_id=?,used_in_round=?
                    WHERE role_id=? AND item_id=?
                    """, stock.quantity(), p.roundId, stock.usedInRound(), p.role, stock.itemId());
        }
    }

    /** 按最高已通关层取本服前五十，个人行保留五十名以外的真实名次。 */
    List<RankService.Entry> rank(String server, String role) {
        return jdbc.query("""
                WITH ranked AS (
                    SELECT role_id,max_cleared_floor,
                        ROW_NUMBER() OVER (ORDER BY max_cleared_floor DESC,max_cleared_at_seconds,role_id) AS pos
                    FROM game_shelter_progress WHERE server_id=? AND max_cleared_floor>0
                )
                SELECT r.id,r.nickname,r.role_level,r.head_id,r.border_id,s.max_cleared_floor,s.pos
                FROM game_role r LEFT JOIN ranked s ON s.role_id=r.id
                WHERE r.server_id=? AND (s.pos<=50 OR r.id=?)
                ORDER BY s.pos,r.id
                """, (row, index) -> new RankService.Entry(row.getInt("pos"), row.getString("id"), server,
                row.getString("nickname"), row.getLong("max_cleared_floor"), row.getInt("role_level"),
                row.getInt("head_id"), row.getInt("border_id"), 0, ""), server, server, role);
    }

    /** 发奖回执与战报各保留原始摘要，重试无需重新战斗、开箱或创建新奖励。 */
    void record(Command command, Receipt receipt, long now) {
        String fingerprint = payloads.freeze(command).hash();
        byte[] bytes = receipt.battleReport() == null ? null : receipt.battleReport().toByteArray();
        var frozen = payloads.freeze(new Frozen(fingerprint, receipt, reportHash(bytes)));
        jdbc.update("""
                INSERT INTO game_shelter_receipt(role_id,request_id,receipt_id,operation,command_hash,
                    payload_json,payload_hash,report_bytes,created_at_seconds) VALUES(?,?,?,?,?,?,?,?,?)
                """, receipt.roleId(), receipt.requestId(), receipt.receiptId(), receipt.operation(),
                fingerprint, frozen.json(), frozen.hash(), bytes, now);
    }

    /** 角色锁内先查冻结回执，跨轮或等级变化均不得阻断原请求重放。 */
    Receipt replay(String role, Command command) {
        return jdbc.query("""
                SELECT * FROM game_shelter_receipt WHERE role_id=? AND request_id=?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            var stored = payloads.read(row.getString("payload_json"), row.getString("payload_hash"), Frozen.class);
            var r = stored.receipt();
            var bytes = row.getBytes("report_bytes");
            if (!stored.commandHash().equals(row.getString("command_hash"))
                    || !stored.reportHash().equals(reportHash(bytes))
                    || !role.equals(r.roleId()) || !role.equals(r.state().roleId())
                    || !command.requestId().equals(r.requestId()) || !row.getString("receipt_id").equals(r.receiptId())
                    || !row.getString("operation").equals(r.operation())
                    || (r.actual() != null && !role.equals(r.actual().roleId()))
                    || (bytes != null) != "CHALLENGE".equals(r.operation())) {
                throw new IllegalStateException("庇护所冻结回执与原交易不符");
            }
            if (!stored.commandHash().equals(payloads.freeze(command).hash())) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            try {
                return bytes == null ? r : r.withReport(BattleReplay.parseFrom(bytes));
            } catch (InvalidProtocolBufferException e) {
                throw new IllegalStateException("庇护所原始战报损坏", e);
            }
        }, role, command.requestId());
    }

    private static String reportHash(byte[] bytes) {
        if (bytes == null) {
            return "";
        }
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
