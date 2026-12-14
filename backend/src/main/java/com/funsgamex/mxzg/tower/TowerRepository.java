/**
 * 持久化幻境进度、阵容和原结算。TowerService 在角色锁中写入，
 * 同一胜利事务覆盖本人战报，并按区服楼层竞争最低战力。
 */
package com.funsgamex.mxzg.tower;

import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.protocol.GameProtocol.TowerReportHero;
import com.funsgamex.mxzg.protocol.GameProtocol.TowerReportSummary;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.tower.TowerReport.Slot;
import com.google.protobuf.InvalidProtocolBufferException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.ObjectMapper;

@Repository
public class TowerRepository {
    /** 时间均为 Unix 秒。首通时间为空表示尚无记录，阵容版本 0 表示尚未保存阵容。 */
    record Progress(int highestCleared, Long highestClearedAtSeconds, int energy, long energyTimeSeconds, int sweepTimes,
                    long sweepResetAtSeconds, long formationVersion, int formationId) {}

    /** 记住本次目标是楼层或里程碑 ID，重发时核对原目标及确认报价。 */
    record Recorded(int targetId, long maxDiamonds, TowerService.Settlement result) {}

    /** 结算 JSON 与原战报分开冻结，供重连后按请求编号恢复。 */
    private record ReceiptData(String roleId, long assetRevision, TowerService.Action action, int targetId,
                               long maxDiamonds, int floor, boolean won, String replayHash,
                               TowerService.State state, RewardGrantResult actual) {}

    /** 共用角色锁所在的数据库连接。 */
    private final JdbcTemplate jdbc;
    /** 通用事务结果的冻结及完整性检查。 */
    private final RewardReceiptPayloads payloads;
    private final NamedParameterJdbcTemplate named;
    private final ObjectMapper mapper;

    /** 注入数据库和回执工具，不加载玩家副本。 */
    public TowerRepository(JdbcTemplate jdbc, RewardReceiptPayloads payloads, NamedParameterJdbcTemplate named,
                           ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.payloads = payloads;
        this.named = named;
        this.mapper = mapper;
    }

    /** 返回 VIP 等下游读取的权威最高通关，初次进入前为 0。 */
    public int highestCleared(String role) {
        return jdbc.query("SELECT highest_cleared FROM game_tower WHERE role_id=?",
                row -> row.next() ? row.getInt(1) : 0, role);
    }

    /** 查询当前幻境进度，尚未写入时返回 null。 */
    Progress progress(String role) {
        return jdbc.query("""
                SELECT highest_cleared,highest_cleared_at_seconds,energy,energy_time_seconds,sweep_times,sweep_reset_at_seconds,
                       formation_version,formation_id
                  FROM game_tower WHERE role_id=?
                """, row -> row.next() ? new Progress(row.getInt(1), row.getObject(2, Long.class),
                    row.getInt(3), row.getLong(4), row.getInt(5), row.getLong(6), row.getLong(7), row.getInt(8)) : null, role);
    }

    /** 仅在角色锁内初始化或写入进度，轮转日期和恢复精力也沿用本入口。 */
    void saveProgress(String role, Progress previous, Progress next) {
        if (previous == null) {
            jdbc.update("""
                    INSERT INTO game_tower(role_id,highest_cleared,highest_cleared_at_seconds,energy,energy_time_seconds,sweep_times,
                        sweep_reset_at_seconds,formation_version,formation_id)
                    VALUES (?,?,?,?,?,?,?,?,?)
                    """, role, next.highestCleared(), next.highestClearedAtSeconds(), next.energy(), next.energyTimeSeconds(),
                    next.sweepTimes(), next.sweepResetAtSeconds(), next.formationVersion(), next.formationId());
        } else if (!previous.equals(next)) {
            jdbc.update("""
                    UPDATE game_tower SET highest_cleared=?,highest_cleared_at_seconds=?,energy=?,energy_time_seconds=?,
                        sweep_times=?,sweep_reset_at_seconds=?,formation_version=?,formation_id=? WHERE role_id=?
                    """, next.highestCleared(), next.highestClearedAtSeconds(), next.energy(), next.energyTimeSeconds(),
                    next.sweepTimes(), next.sweepResetAtSeconds(), next.formationVersion(), next.formationId(), role);
        }
    }

    /** 读取角色已领取的配置编号，供状态查询与领奖事务共用。 */
    Set<Integer> claimedMilestones(String role) {
        return Set.copyOf(jdbc.queryForList(
                "SELECT milestone_id FROM game_tower_milestone_claim WHERE role_id=?", Integer.class, role));
    }

    /** 在角色锁内登记本档已领，发奖或回执失败时随事务回滚。 */
    void saveMilestoneClaim(String role, int milestoneId) {
        jdbc.update("INSERT INTO game_tower_milestone_claim(role_id,milestone_id) VALUES (?,?)", role, milestoneId);
    }

    /** 按固定位次读取同角色已提交的幻境专用阵容。 */
    List<Lineup.Slot> slots(String role) {
        return jdbc.query("SELECT position,hero_id FROM game_tower_formation_slot WHERE role_id=? ORDER BY position",
                (row, index) -> new Lineup.Slot(row.getInt(1), row.getString(2)), role);
    }

    /** 仅更新幻境站位，由调用方在同一事务递增幻境版本。 */
    void replaceSlots(String role, List<Lineup.Slot> slots) {
        jdbc.update("DELETE FROM game_tower_formation_slot WHERE role_id=?", role);
        for (var slot : slots) {
            jdbc.update("INSERT INTO game_tower_formation_slot(role_id,position,hero_id) VALUES (?,?,?)",
                    role, slot.position(), slot.heroId());
        }
    }

    /** 按同角色请求编号重读验证后的原结算，不用当前楼层或配置重算奖励。 */
    Recorded receipt(String role, String requestId) {
        return jdbc.query("""
                SELECT action_kind,target_id,max_diamonds,report_bytes,receipt_json,receipt_hash
                  FROM game_tower_request WHERE role_id=? AND request_id=?
                """, row -> {
                    if (!row.next()) {
                        return null;
                    }
                    var report = row.getBytes(4);
                    var saved = payloads.read(row.getString(5), row.getString(6), ReceiptData.class);
                    if (!role.equals(saved.roleId()) || !row.getString(1).equals(saved.action().name())
                            || row.getInt(2) != saved.targetId() || row.getLong(3) != saved.maxDiamonds()
                            || !Objects.equals(saved.replayHash(), replayHash(report))) {
                        throw new IllegalStateException("幻境之塔历史结算与原请求不一致");
                    }
                    return new Recorded(saved.targetId(), saved.maxDiamonds(),
                            new TowerService.Settlement(requestId, role, saved.assetRevision(), saved.action(),
                                saved.floor(), saved.won(), replay(report), saved.state(), saved.actual()));
                }, role, requestId);
    }

    /** 随结算冻结原账单及战报，损坏回执不会被识别成新请求。 */
    void saveReceipt(int targetId, long maxDiamonds, TowerService.Settlement result) {
        byte[] report = result.replay() == null ? null : result.replay().toByteArray();
        var frozen = payloads.freeze(new ReceiptData(result.roleId(), result.assetRevision(), result.action(),
                targetId, maxDiamonds, result.floor(), result.won(), replayHash(report), result.state(), result.actual()));
        jdbc.update("""
                INSERT INTO game_tower_request(role_id,request_id,action_kind,target_id,max_diamonds,
                    report_bytes,receipt_json,receipt_hash) VALUES (?,?,?,?,?,?,?,?)
                """, result.roleId(), result.requestId(), result.action().name(), targetId, maxDiamonds,
                report, frozen.json(), frozen.hash());
    }

    /**
     * 已持有角色锁，先覆盖本人槽，最后只竞争本服本层主键。重复键走空更新直接取排他锁，
     * 避免多个 INSERT IGNORE 都取得共享锁后再争抢升级。条件更新不依赖驱动返回的影响行数。
     */
    void saveReport(RoleProfile role, TowerReport report) {
        var fields = new MapSqlParameterSource("server", role.serverId()).addValue("role", role.id())
                .addValue("floor", report.floor()).addValue("id", report.id()).addValue("name", role.nickname())
                .addValue("avatar", role.basics().headId()).addValue("frame", role.basics().borderId())
                .addValue("level", role.level()).addValue("power", report.combatPower())
                .addValue("cleared", report.clearedAtSeconds()).addValue("formation", report.formationId())
                .addValue("heroes", mapper.writeValueAsString(report.heroes()))
                .addValue("replay", report.replay().toByteArray());
        named.update("""
                INSERT INTO game_tower_self_report(role_id,floor,report_id,role_name,avatar_id,avatar_frame_id,
                    role_level,combat_power,cleared_at_seconds,formation_id,heroes_json,replay_blob)
                VALUES (:role,:floor,:id,:name,:avatar,:frame,:level,:power,:cleared,:formation,:heroes,:replay)
                ON DUPLICATE KEY UPDATE floor=:floor,report_id=:id,role_name=:name,avatar_id=:avatar,
                    avatar_frame_id=:frame,role_level=:level,combat_power=:power,cleared_at_seconds=:cleared,
                    formation_id=:formation,heroes_json=:heroes,replay_blob=:replay
                """, fields);
        named.update("""
                INSERT IGNORE INTO game_tower_lowest_report(server_id,role_id,floor,report_id,role_name,avatar_id,
                    avatar_frame_id,role_level,combat_power,cleared_at_seconds,formation_id,heroes_json,replay_blob)
                VALUES (:server,:role,:floor,:id,:name,:avatar,:frame,:level,:power,:cleared,:formation,:heroes,:replay)
                ON DUPLICATE KEY UPDATE floor=floor
                """, fields);
        named.update("""
                UPDATE game_tower_lowest_report
                   SET role_id=:role,report_id=:id,role_name=:name,avatar_id=:avatar,avatar_frame_id=:frame,
                       role_level=:level,combat_power=:power,cleared_at_seconds=:cleared,formation_id=:formation,
                       heroes_json=:heroes,replay_blob=:replay
                 WHERE server_id=:server AND floor=:floor AND combat_power>:power
                """, fields);
    }

    /** 在一条查询中取两个可见槽位的摘要，不读取回放或重新计算当前角色属性。 */
    List<TowerReportSummary> summaries(RoleProfile role, int floor) {
        return jdbc.query("""
                SELECT 'LOWEST_POWER' AS slot,report_id,role_name,avatar_id,avatar_frame_id,role_level,
                       combat_power,cleared_at_seconds,formation_id,heroes_json
                  FROM game_tower_lowest_report WHERE server_id=? AND floor=?
                UNION ALL
                SELECT 'SELF_RECENT' AS slot,report_id,role_name,avatar_id,avatar_frame_id,role_level,
                       combat_power,cleared_at_seconds,formation_id,heroes_json
                  FROM game_tower_self_report WHERE role_id=? AND floor=?
                ORDER BY slot
                """, (row, index) -> {
                    var summary = TowerReportSummary.newBuilder().setSlot(row.getString("slot"))
                            .setReportId(row.getString("report_id")).setRoleName(row.getString("role_name"))
                            .setAvatarId(row.getInt("avatar_id")).setAvatarFrameId(row.getInt("avatar_frame_id"))
                            .setLevel(row.getInt("role_level")).setCombatPower(row.getLong("combat_power"))
                            .setClearedAtSeconds(row.getLong("cleared_at_seconds"))
                            .setFormationId(row.getInt("formation_id"));
                    for (var hero : mapper.readValue(row.getString("heroes_json"), TowerReport.Hero[].class)) {
                        summary.addHeroes(TowerReportHero.newBuilder().setPosition(hero.position())
                                .setTemplateId(hero.templateId()).setLevel(hero.level()).setStar(hero.star()));
                    }
                    return summary.build();
                }, role.serverId(), floor, role.id(), floor);
    }

    /** 超限行只返回编号，调用者可先判断列表是否已过期。 */
    record ReportReplay(String id, BattleReplay replay) {}

    /** 只按鉴权身份和楼层查当前槽位。编号仅供比对，不能用于检索历史或其他角色的回放。 */
    ReportReplay report(RoleProfile role, int floor, Slot slot) {
        String scope = switch (slot) {
            case LOWEST_POWER -> "game_tower_lowest_report WHERE server_id=? AND floor=?";
            case SELF_RECENT -> "game_tower_self_report WHERE role_id=? AND floor=?";
        };
        return jdbc.query("""
                SELECT report_id,CASE WHEN OCTET_LENGTH(replay_blob)<=? THEN replay_blob END
                  FROM """ + " " + scope,
                row -> row.next() ? new ReportReplay(row.getString(1), replay(row.getBytes(2))) : null,
                GameProtocolCodec.FRAME_LIMIT, slot == Slot.LOWEST_POWER ? role.serverId() : role.id(), floor);
    }

    /** 按原协议恢复挑战战报，扫荡和里程碑没有战报。 */
    private static BattleReplay replay(byte[] report) {
        if (report == null) {
            return null;
        }
        try {
            return BattleReplay.parseFrom(report);
        } catch (InvalidProtocolBufferException failure) {
            throw new IllegalStateException("幻境之塔原战报无法读取", failure);
        }
    }

    /** 将挑战的二进制战报绑定到原结算数据。 */
    private static String replayHash(byte[] report) {
        if (report == null) {
            return null;
        }
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(report));
        } catch (NoSuchAlgorithmException failure) {
            throw new IllegalStateException("缺少幻境之塔战报摘要算法", failure);
        }
    }
}
