/** 录像数据访问。列表和收藏共用同服锁，聊天裁尾在提交前按实际释放的引用清理。 */
package com.funsgamex.mxzg.video;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.chat.ChatSharesTrimmed;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.video.VideoSummary.Participant;
import com.google.protobuf.InvalidProtocolBufferException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.ObjectMapper;

@Repository
class VideoRepository {
    private static final String SUMMARY = """
            SELECT e.entry_id,r.replay_id,r.video_type,r.scenario,r.attacker_json,r.defender_json,r.won,r.created_at_seconds
            """;
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final VideoRules rules;

    VideoRepository(JdbcTemplate jdbc, ObjectMapper mapper, VideoRules rules) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.rules = rules;
    }

    /** 只串行化同服录像引用，不锁区服配置。涉及聊天时先取得房间锁，再锁录像。 */
    void lock(String server) {
        jdbc.update("INSERT INTO game_video_lock(server_id) VALUES (?) ON DUPLICATE KEY UPDATE server_id=server_id",
                server);
    }

    /** 保留和玩法私有回放相同的 protobuf 字节，读取前校验摘要。 */
    void saveReplay(String server, VideoSummary data, BattleReplay report) {
        byte[] bytes = report.toByteArray();
        jdbc.update("""
                INSERT INTO game_video_replay(replay_id,server_id,video_type,scenario,attacker_id,defender_id,
                    attacker_json,defender_json,won,replay_bytes,replay_hash,created_at_seconds)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                """, data.replayId(), server, data.videoType(), data.scenario(), data.attacker().roleId(),
                data.defender().roleId(), mapper.writeValueAsString(data.attacker()),
                mapper.writeValueAsString(data.defender()), data.won(), bytes, hash(bytes), data.createdAtSeconds());
    }

    boolean recentPair(String server, String attacker, String defender) {
        return jdbc.query("""
                SELECT r.attacker_id,r.defender_id FROM game_video_hall h
                JOIN game_video_replay r ON r.replay_id=h.replay_id
                WHERE h.server_id=? AND h.video_type=1 ORDER BY h.seq_no DESC LIMIT 2
                """, (row, index) -> (attacker.equals(row.getString(1)) && defender.equals(row.getString(2)))
                        || (defender.equals(row.getString(1)) && attacker.equals(row.getString(2))), server)
                .contains(true);
    }

    /** 每次仅增加一条，超出容量时移除按序号排在容量之外的首条。 */
    void publish(String server, VideoSummary summary) {
        jdbc.update("""
                INSERT INTO game_video_hall(entry_id,server_id,video_type,replay_id,created_at_seconds) VALUES (?,?,?,?,?)
                """, UUID.randomUUID().toString(), server, summary.videoType(), summary.replayId(), summary.createdAtSeconds());
        String tail = jdbc.query("""
                SELECT replay_id FROM game_video_hall WHERE server_id=? AND video_type=?
                ORDER BY seq_no DESC LIMIT 1 OFFSET ?
                """, row -> row.next() ? row.getString(1) : null, server, summary.videoType(), rules.capacity);
        if (tail != null) {
            jdbc.update("DELETE FROM game_video_hall WHERE replay_id=?", tail);
            collect(tail);
        }
    }

    /** 个人记录、收藏独立计数。重复收藏沿用原条目及排序。 */
    String addEntry(String role, int kind, String replay, long now) {
        if (kind == VideoRules.FAVORITES) {
            String existing = jdbc.query("""
                    SELECT entry_id FROM game_video_role_entry WHERE role_id=? AND kind=2 AND replay_id=?
                    """, row -> row.next() ? row.getString(1) : null, role, replay);
            if (existing != null) {
                return existing;
            }
        }
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO game_video_role_entry(entry_id,role_id,kind,replay_id,created_at_seconds) VALUES (?,?,?,?,?)
                """, id, role, kind, replay, now);
        String tail = jdbc.query("""
                SELECT entry_id FROM game_video_role_entry WHERE role_id=? AND kind=? ORDER BY seq_no DESC LIMIT 1 OFFSET ?
                """, row -> row.next() ? row.getString(1) : null, role, kind, rules.capacity);
        if (tail != null) {
            removeEntry(role, kind, tail);
        }
        return id;
    }

    /** 仅允许移除指定角色自己的条目。不存在时无副作用。 */
    void removeEntry(String role, int kind, String entry) {
        String replay = jdbc.query("""
                SELECT replay_id FROM game_video_role_entry WHERE role_id=? AND kind=? AND entry_id=?
                """, row -> row.next() ? row.getString(1) : null, role, kind, entry);
        if (replay != null) {
            jdbc.update("DELETE FROM game_video_role_entry WHERE entry_id=?", entry);
            collect(replay);
        }
    }

    /** 消息已级联删除，分享落库也已完成。当前事务内清理可避免提交与异步清理之间留下孤件。 */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void onTrim(ChatSharesTrimmed event) {
        lock(event.serverId());
        event.replayIds().forEach(this::collect);
    }

    private void collect(String replay) {
        // 两张列表可能在同一事务先后裁掉同一战报。每次重新读取当前引用，外键兜底禁止悬挂。
        var references = jdbc.queryForList("""
                SELECT replay_id FROM game_video_hall WHERE replay_id=?
                UNION ALL SELECT replay_id FROM game_video_role_entry WHERE replay_id=?
                UNION ALL SELECT replay_id FROM game_chat_share WHERE replay_id=?
                LIMIT 1
                """, String.class, replay, replay, replay);
        if (references.isEmpty()) {
            jdbc.update("DELETE FROM game_video_replay WHERE replay_id=?", replay);
        }
    }

    List<VideoSummary> hall(String server, int type) {
        return jdbc.query(SUMMARY + """
                FROM game_video_hall e JOIN game_video_replay r ON r.replay_id=e.replay_id
                WHERE e.server_id=? AND e.video_type=? ORDER BY e.seq_no DESC
                """, this::summary, server, type);
    }

    List<VideoSummary> personal(RoleProfile viewer, int kind) {
        return jdbc.query(SUMMARY + """
                FROM game_video_role_entry e JOIN game_video_replay r ON r.replay_id=e.replay_id
                WHERE e.role_id=? AND e.kind=? AND r.server_id=? ORDER BY e.seq_no DESC
                """, this::summary, viewer.id(), kind, viewer.serverId());
    }

    /** 不接受裸战报 ID。公共记录须在本服，个人记录及收藏须属于本人。 */
    VideoSummary entry(RoleProfile viewer, String entry) {
        var rows = jdbc.query(SUMMARY + """
                FROM (
                    SELECT entry_id,replay_id FROM game_video_hall WHERE entry_id=? AND server_id=?
                    UNION ALL
                    SELECT entry_id,replay_id FROM game_video_role_entry WHERE entry_id=? AND role_id=?
                ) e JOIN game_video_replay r ON r.replay_id=e.replay_id WHERE r.server_id=?
                """, this::summary, entry, viewer.serverId(), entry, viewer.id(), viewer.serverId());
        if (rows.size() != 1) {
            throw rejected("VIDEO_ENTRY_NOT_FOUND");
        }
        return rows.getFirst();
    }

    /** 仅由已核验分享权限的入口调用。 */
    VideoSummary shared(String server, String replay) {
        return jdbc.query("""
                SELECT NULL AS entry_id,replay_id,video_type,scenario,attacker_json,defender_json,won,created_at_seconds
                FROM game_video_replay WHERE server_id=? AND replay_id=?
                """, this::summary, server, replay).stream().findFirst().orElseThrow(() -> rejected("SHARE_NOT_VISIBLE"));
    }

    private VideoSummary summary(ResultSet row, int index) throws SQLException {
        return new VideoSummary(row.getString("entry_id"), row.getString("replay_id"), row.getInt("video_type"),
                row.getString("scenario"), mapper.readValue(row.getString("attacker_json"), Participant.class),
                mapper.readValue(row.getString("defender_json"), Participant.class), row.getBoolean("won"),
                row.getLong("created_at_seconds"));
    }

    BattleReplay report(VideoSummary summary) {
        return jdbc.queryForObject("SELECT replay_bytes,replay_hash FROM game_video_replay WHERE replay_id=?",
                (row, index) -> {
                    byte[] bytes = row.getBytes(1);
                    if (!hash(bytes).equals(row.getString(2))) {
                        throw rejected("VIDEO_REPORT_CORRUPT");
                    }
                    try {
                        var replay = BattleReplay.parseFrom(bytes);
                        if (!replay.getScenario().equals(summary.scenario())) {
                            throw rejected("VIDEO_REPORT_CORRUPT");
                        }
                        return replay;
                    } catch (InvalidProtocolBufferException error) {
                        throw rejected("VIDEO_REPORT_CORRUPT");
                    }
                }, summary.replayId());
    }

    private static String hash(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("战报摘要不可用", error);
        }
    }
}
