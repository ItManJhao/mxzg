/**
 * 持久化公会历史。在已有公会行锁的事务中分配序号并裁剪旧记录，按角色会籍查询可见历史。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.guild.GuildHistoryService.Entry;
import com.funsgamex.mxzg.guild.GuildHistoryService.Kind;
import java.util.ArrayList;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class GuildHistoryRepository {
    private final JdbcTemplate jdbc;

    GuildHistoryRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 调用方持有公会行锁，取号、插入和裁剪与原操作一同提交。 */
    void append(String guildId, Kind kind, long occurredAtSeconds, String actorName, int actorPosition,
                String targetName, Integer referenceId, int limit) {
        long seq = jdbc.queryForObject("""
            SELECT COALESCE(MAX(seq), 0) + 1 FROM game_guild_history WHERE guild_id=?
            """, Long.class, guildId);
        jdbc.update("""
            INSERT INTO game_guild_history(guild_id,seq,event_kind,occurred_at_seconds,actor_name,actor_position,
                                           target_name,reference_id)
            VALUES (?,?,?,?,?,?,?,?)
            """, guildId, seq, kind.name(), occurredAtSeconds, actorName, actorPosition, targetName, referenceId);
        jdbc.update("DELETE FROM game_guild_history WHERE guild_id=? AND seq<=?", guildId, seq - limit);
    }

    /** 同一语句按当前同区服会籍选择历史。无会籍返回 null，有会籍但暂无历史返回空列表。 */
    List<Entry> latestForMember(String roleId, int limit) {
        return jdbc.query("""
            SELECT h.seq,h.event_kind,h.occurred_at_seconds,h.actor_name,h.actor_position,h.target_name,h.reference_id
            FROM game_guild_member m
            JOIN game_guild g ON g.id=m.guild_id
            JOIN game_role r ON r.id=m.role_id AND r.server_id=g.server_id
            LEFT JOIN game_guild_history h ON h.guild_id=g.id
            WHERE r.id=?
            ORDER BY h.seq DESC LIMIT ?
            """, rows -> {
                if (!rows.next()) {
                    return null;
                }
                List<Entry> entries = new ArrayList<>();
                do {
                    long seq = rows.getLong("seq");
                    if (!rows.wasNull()) {
                        entries.add(new Entry(seq, rows.getString("event_kind"), rows.getLong("occurred_at_seconds"),
                                rows.getString("actor_name"), rows.getInt("actor_position"), rows.getString("target_name"),
                                rows.getObject("reference_id", Integer.class)));
                    }
                } while (rows.next());
                return entries;
            }, roleId, limit);
    }
}
