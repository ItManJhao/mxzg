/**
 * 公会战阵容、路线顺序和操作回执的持久化入口。
 * 写入由同轮本方对阵行串行，页面查询仅返回所需的队伍摘要。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.guild.GuildWarLineupService.RoadMember;
import com.funsgamex.mxzg.guild.GuildWarRepository.RoundKey;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads.Frozen;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class GuildWarLineupRepository {
    /** 玩家下一次编辑时复用的独立阵型和原站位。 */
    record Preset(int formationId, String slotsJson) {}

    /** 编辑预设和已报名的冻结队伍共行保存，使用轮次主键精确修改预设。 */
    record SavedPreset(String groupId, long startAt, String guildId, String slotsJson) {}

    /** 对阵元数据查询获得的当前版本与是否配对。 */
    record Entry(long revision, String status) {}

    /** 角色在同一请求编号下已提交的原命令摘要和版本。 */
    record Receipt(String commandHash, long revision) {}

    /** 对阵与公会成员、角色资产共用的数据库事务。 */
    private final JdbcTemplate jdbc;

    /** 注入统一数据源，由业务事务持有角色及对阵锁。 */
    GuildWarLineupRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 读取本方对阵版本，仅写操作请求行锁。 */
    Entry entry(RoundKey key, String guildId, boolean lock) {
        String sql = """
                SELECT lineup_revision,match_status FROM game_guild_war_entry
                WHERE group_id=? AND start_at=? AND guild_id=?
                """;
        return jdbc.query(lock ? sql + " FOR UPDATE" : sql,
                row -> row.next() ? new Entry(row.getLong(1), row.getString(2)) : null,
                key.groupId(), key.startAt(), guildId);
    }

    /** 查询本方三路已布阵成员，队列从位置一开始连续排列。 */
    List<RoadMember> members(RoundKey key, String guildId) {
        return jdbc.query("""
                SELECT role_id,nickname,role_level,avatar_id,frame_id,road,road_sort,power,
                       template_id,hero_level,hero_star
                FROM game_guild_war_lineup WHERE group_id=? AND start_at=? AND guild_id=?
                ORDER BY road,road_sort
                """, (row, index) -> new RoadMember(row.getString(1), row.getString(2), row.getInt(3),
                    row.getInt(4), row.getInt(5), row.getInt(6), row.getInt(7), row.getLong(8),
                    row.getInt(9), row.getInt(10), row.getInt(11)), key.groupId(), key.startAt(), guildId);
    }

    /** 不随活动日重置个人阵型。跨轮次只带上一次阵型，参战分路仍由本轮决定。 */
    Preset preset(String roleId, long roundStartSeconds) {
        return jdbc.query("""
                SELECT formation_id,slots_json FROM game_guild_war_lineup
                WHERE role_id=? AND start_at<=? ORDER BY start_at DESC LIMIT 1
                """, row -> row.next() ? new Preset(row.getInt(1), row.getString(2)) : null,
                roleId, roundStartSeconds);
    }

    /** 查询该角色保存过的所有编辑预设，供消费英雄时逐次清除其站位。 */
    List<SavedPreset> savedPresets(String roleId) {
        return jdbc.query("""
                SELECT group_id,start_at,guild_id,slots_json FROM game_guild_war_lineup WHERE role_id=?
                """, (row, index) -> new SavedPreset(row.getString(1), row.getLong(2),
                        row.getString(3), row.getString(4)), roleId);
    }

    /** 仅更新编辑预设，轮次报名快照继续作为已成立对阵的历史输入。 */
    void savePreset(String roleId, SavedPreset previous, String slotsJson) {
        jdbc.update("""
                UPDATE game_guild_war_lineup SET slots_json=?
                WHERE group_id=? AND start_at=? AND guild_id=? AND role_id=?
                """, slotsJson, previous.groupId(), previous.startAt(), previous.guildId(), roleId);
    }

    /** 在已冻结参赛成员行下插入或覆盖阵容及其可执行战斗快照。 */
    void save(RoundKey key, String guildId, RoadMember member, int formationId, String slotsJson, Frozen battle) {
        jdbc.update("""
                INSERT INTO game_guild_war_lineup (group_id,start_at,guild_id,role_id,road,road_sort,nickname,
                    role_level,avatar_id,frame_id,template_id,hero_level,hero_star,power,formation_id,slots_json,
                    battle_json,battle_hash)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                ON DUPLICATE KEY UPDATE road=VALUES(road),road_sort=VALUES(road_sort),nickname=VALUES(nickname),
                    role_level=VALUES(role_level),avatar_id=VALUES(avatar_id),frame_id=VALUES(frame_id),
                    template_id=VALUES(template_id),hero_level=VALUES(hero_level),hero_star=VALUES(hero_star),
                    power=VALUES(power),formation_id=VALUES(formation_id),slots_json=VALUES(slots_json),
                    battle_json=VALUES(battle_json),battle_hash=VALUES(battle_hash)
                """, key.groupId(), key.startAt(), guildId, member.roleId(), member.road(), member.sort(),
                member.nickname(), member.level(), member.avatarId(), member.frameId(), member.templateId(),
                member.heroLevel(), member.star(), member.power(), formationId, slotsJson, battle.json(), battle.hash());
    }

    /** 调整分路与站位，不用当前英雄属性覆盖已提交的战斗快照。 */
    void place(RoundKey key, String guildId, String roleId, int road, int sort) {
        int changed = jdbc.update("""
                UPDATE game_guild_war_lineup SET road=?,road_sort=?
                WHERE group_id=? AND start_at=? AND guild_id=? AND role_id=?
                """, road, sort, key.groupId(), key.startAt(), guildId, roleId);
        if (changed != 1) {
            throw new IllegalStateException("公会战已提交队伍不在本方阵容中");
        }
    }

    /** 在已锁对阵行中推进版本，保护三路和回执作为同一结果提交。 */
    void advance(RoundKey key, String guildId, long expected, long revision) {
        int changed = jdbc.update("""
                UPDATE game_guild_war_entry SET lineup_revision=?
                WHERE group_id=? AND start_at=? AND guild_id=? AND lineup_revision=?
                """, revision, key.groupId(), key.startAt(), guildId, expected);
        if (changed != 1) {
            throw new IllegalStateException("公会战布阵版本未持有有效事务锁");
        }
    }

    /** 原角色锁使同一请求的竞争者只读取已提交回执。 */
    Receipt receipt(String roleId, String requestId) {
        return jdbc.query("""
                SELECT command_hash,result_revision FROM game_guild_war_lineup_receipt WHERE role_id=? AND request_id=?
                """, row -> row.next() ? new Receipt(row.getString(1), row.getLong(2)) : null, roleId, requestId);
    }

    /** 随队伍状态一次性保存可重放的成功版本。 */
    void storeReceipt(String roleId, String requestId, String commandHash, long revision) {
        jdbc.update("""
                INSERT INTO game_guild_war_lineup_receipt (role_id,request_id,command_hash,result_revision)
                VALUES (?,?,?,?)
                """, roleId, requestId, commandHash, revision);
    }
}
