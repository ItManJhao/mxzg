/**
 * 公会战轮次、对手及参赛成员快照的持久入口。
 * 匹配事务通过区组轮次行串行，由业务层决定状态和资格。
 */
package com.funsgamex.mxzg.guild;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class GuildWarRepository {
    /** 当前实例物理承载的同库区组与上海活动日。 */
    record RoundKey(String groupId, long startAt) {}

    /** 匹配冻结的公会摘要。 */
    record Profile(String guildId, String name, String serverId, int badgeId) {}

    /** 匹配事务读取的一条时点成员资料。 */
    record Member(Profile guild, String roleId, long power, long lastActiveAt) {}

    /** 持久公会对阵状态，opponentId 在轮空或不活跃时缺失。 */
    record Entry(Profile guild, long power, int activeMembers, String status, String opponentId,
                 boolean mainAttacker) {}

    /** 历史已交战的有向公会对，双方对称保存。 */
    record Rival(String guildId, String opponentId) {}

    /** 和其他公会事务共享同一数据源的基础查询。 */
    private final JdbcTemplate jdbc;
    /** 区服和公会集合使用绑定参数，空集合由上层跳过。 */
    private final NamedParameterJdbcTemplate named;

    /** 保存实际轮次与成员事务使用的 JDBC 模板。 */
    GuildWarRepository(JdbcTemplate jdbc, NamedParameterJdbcTemplate named) {
        this.jdbc = jdbc;
        this.named = named;
    }

    /** 查本库启用区服的可信开服秒，尚未配置时返回 null。 */
    Long openedAt(String serverId) {
        return jdbc.query("SELECT opened_at_seconds FROM game_server WHERE id=? AND enabled=TRUE",
                row -> row.next() ? row.getObject(1, Long.class) : null, serverId);
    }

    /** 若轮次存在并且匹配事务完整提交则返回真。 */
    boolean matched(RoundKey key) {
        return jdbc.query("""
                SELECT matched_at FROM game_guild_war_round WHERE group_id=? AND start_at=?
                """, row -> row.next() && row.getObject(1) != null, key.groupId(), key.startAt());
    }

    /** 在当前事务内创建或加锁同一区组轮次；若已有匹配结果则返回假。 */
    boolean claimRound(RoundKey key) {
        jdbc.update("""
                INSERT INTO game_guild_war_round(group_id,start_at) VALUES (?,?)
                ON DUPLICATE KEY UPDATE start_at=start_at
                """, key.groupId(), key.startAt());
        return jdbc.query("""
                SELECT matched_at FROM game_guild_war_round WHERE group_id=? AND start_at=? FOR UPDATE
                """, row -> row.next() && row.getObject(1) == null, key.groupId(), key.startAt());
    }

    /** 在提交对阵与名单之后标记匹配完成，包括无候选的正常轮次。 */
    void finishRound(RoundKey key, long matchedAt) {
        if (jdbc.update("""
                UPDATE game_guild_war_round SET matched_at=?
                WHERE group_id=? AND start_at=? AND matched_at IS NULL
                """, matchedAt, key.groupId(), key.startAt()) != 1) {
            throw new IllegalStateException("公会战匹配轮次未持有有效事务锁");
        }
    }

    /** 一条 SQL 取得同一区组各会成员、主阵战力、活动时间与所属区服。 */
    List<Member> members(String groupId, List<String> serverIds, long now) {
        return named.query("""
                SELECT g.id,g.name,g.server_id,g.badge_id,m.role_id,
                       COALESCE(r.current_main_power,0),r.last_active_at_seconds
                FROM game_guild g JOIN game_guild_member m ON m.guild_id=g.id
                JOIN game_role r ON r.id=m.role_id AND r.server_id=g.server_id
                JOIN game_server s ON s.id=g.server_id AND s.enabled=TRUE AND s.region_id=:group
                WHERE s.id IN (:servers) AND g.created_at_seconds<=:now AND m.joined_at_seconds<=:now
                ORDER BY g.id,m.role_id
                """, Map.of("servers", serverIds, "group", groupId, "now", now),
                (row, index) -> new Member(profile(row), row.getString(5), row.getLong(6), row.getLong(7)));
    }

    /** 查询候选之间在既往活动日的交手，跨组后的历史也可去重。 */
    List<Rival> rivals(Set<String> candidateIds, long before) {
        return named.query("""
                SELECT DISTINCT guild_id,opponent_guild_id FROM game_guild_war_entry
                WHERE guild_id IN (:guilds) AND opponent_guild_id IN (:guilds) AND start_at<:before
                """, Map.of("guilds", candidateIds, "before", before),
                (row, index) -> new Rival(row.getString(1), row.getString(2)));
    }

    /** 以前台当下的会籍和活动时间预览当前活跃数，冻结结果优先于此读数。 */
    int activeMembers(String guildId, long cutoff) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_guild_member m
                JOIN game_role r ON r.id=m.role_id
                WHERE m.guild_id=? AND r.last_active_at_seconds>? AND r.last_active_at_seconds>0
                """, Integer.class, guildId, cutoff);
    }

    /** 冻结单个公会的配对或轮空，并为实际配对持久记录全体当时成员。 */
    void addEntry(RoundKey key, Entry entry, List<String> memberIds) {
        var guild = entry.guild();
        jdbc.update("""
                INSERT INTO game_guild_war_entry(group_id,start_at,guild_id,guild_name,server_id,badge_id,
                    power,active_members,match_status,opponent_guild_id,main_attacker)
                VALUES (?,?,?,?,?,?,?,?,?,?,?)
                """, key.groupId(), key.startAt(), guild.guildId(), guild.name(), guild.serverId(), guild.badgeId(),
                entry.power(), entry.activeMembers(), entry.status(), entry.opponentId(), entry.mainAttacker());
        if (!memberIds.isEmpty()) {
            jdbc.batchUpdate("""
                    INSERT INTO game_guild_war_member(group_id,start_at,guild_id,role_id) VALUES (?,?,?,?)
                    """, memberIds.stream()
                    .map(roleId -> new Object[]{key.groupId(), key.startAt(), guild.guildId(), roleId})
                    .toList());
        }
    }

    /** 读取不可变的本轮公会或对手快照。 */
    Entry entry(RoundKey key, String guildId) {
        return jdbc.query("""
                SELECT guild_id,guild_name,server_id,badge_id,power,active_members,match_status,opponent_guild_id,
                       main_attacker
                FROM game_guild_war_entry WHERE group_id=? AND start_at=? AND guild_id=?
                """, (row, index) -> new Entry(profile(row), row.getLong(5), row.getInt(6), row.getString(7),
                    row.getString(8), row.getBoolean(9)), key.groupId(), key.startAt(), guildId)
                .stream().findFirst().orElse(null);
    }

    /** 只有冻结时列入当前会的成员拥有当轮资格。 */
    boolean memberEligible(RoundKey key, String guildId, String roleId) {
        return jdbc.query("""
                SELECT role_id FROM game_guild_war_member
                WHERE group_id=? AND start_at=? AND guild_id=? AND role_id=?
                """, ResultSet::next, key.groupId(), key.startAt(), guildId, roleId);
    }

    /** 判断指定公会是否冻结在本活动日的配对名册，轮空不限制离会。 */
    boolean matchedGuild(String guildId, long roundStart) {
        return jdbc.query("""
                SELECT guild_id FROM game_guild_war_entry
                WHERE guild_id=? AND start_at=? AND match_status='MATCHED'
                """, ResultSet::next, guildId, roundStart);
    }

    /** 读查询前四列的公会摘要，对阵保存和候选读取沿用相同顺序。 */
    private static Profile profile(ResultSet row) throws SQLException {
        return new Profile(row.getString(1), row.getString(2), row.getString(3), row.getInt(4));
    }
}
