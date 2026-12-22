/** 聊天卡片与四项写操作的持久回执。冷却取成功回执，消息裁尾不重置冷却。 */
package com.funsgamex.mxzg.video;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.chat.ChatService.SharedMessage;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.video.VideoService.Command;
import com.funsgamex.mxzg.video.VideoService.Receipt;
import java.util.Map;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.ObjectMapper;

@Repository
class VideoShareRepository {
    record Share(String sender, int channel, String scope, long messageId, String replayId, String snapshot) {}

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final RewardReceiptPayloads payloads;

    VideoShareRepository(JdbcTemplate jdbc, ObjectMapper mapper, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.payloads = payloads;
    }

    /** InnoDB 插入聊天消息时会向区服外键申请共享锁。提前按竞技场的区服、角色顺序取锁，避免反序。 */
    void reserveChatServer(String role) {
        jdbc.execute((ConnectionCallback<Void>) connection -> {
            if ("MySQL".equals(connection.getMetaData().getDatabaseProductName())) {
                try (var query = connection.prepareStatement("""
                        SELECT id FROM game_server WHERE id=(SELECT server_id FROM game_role WHERE id=?) FOR SHARE
                        """)) {
                    query.setString(1, role);
                    try (var rows = query.executeQuery()) {
                        if (!rows.next()) {
                            throw rejected("UNAUTHENTICATED");
                        }
                    }
                }
            }
            return null;
        });
    }

    /** 角色锁内优先重放。同号不同动作、来源或频道全部冲突。 */
    Receipt previous(String role, Command command) {
        return jdbc.query("""
                SELECT request_hash,receipt_json,receipt_hash FROM game_video_share_receipt
                WHERE role_id=? AND request_id=?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            if (!row.getString(1).equals(payloads.freeze(command).hash())) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            var receipt = payloads.read(row.getString(2), row.getString(3), Receipt.class);
            if (!receipt.roleId().equals(role) || !receipt.requestId().equals(command.requestId())
                    || !receipt.action().equals(command.action())) {
                throw new IllegalStateException("录像馆回执与请求不一致");
            }
            return receipt;
        }, role, command.requestId());
    }

    void save(Command command, Receipt receipt, long now) {
        var frozen = payloads.freeze(receipt);
        // 只保留迟到已读确认所需的房间和消息号，回执不保活战报或英雄。
        Long message = receipt.chatMessageId() == null ? null : Long.valueOf(receipt.chatMessageId());
        String scope = message == null ? null : jdbc.queryForObject(
                "SELECT scope_id FROM game_chat_share WHERE chat_message_id=?", String.class, message);
        jdbc.update("""
                INSERT INTO game_video_share_receipt(role_id,request_id,action,request_hash,receipt_json,receipt_hash,
                    created_at_seconds,chat_message_id,channel,scope_id) VALUES (?,?,?,?,?,?,?,?,?,?)
                """, receipt.roleId(), receipt.requestId(), command.action(), payloads.freeze(command).hash(),
                frozen.json(), frozen.hash(), now, message, message == null ? null : command.channel(), scope);
    }

    void checkCooldown(String role, String action, long now, int seconds) {
        Long latest = jdbc.queryForObject("""
                SELECT MAX(created_at_seconds) FROM game_video_share_receipt WHERE role_id=? AND action=?
                """, Long.class, role, action);
        if (latest != null && now - latest < seconds) {
            throw rejected("SHARE_COOLDOWN");
        }
    }

    /** 和聊天消息同事务插入，正文中不放可伪造的引用。 */
    void bind(RoleProfile sender, int channel, SharedMessage sent, Map<String, Object> card,
              String replayId, HeroShareSnapshot.Frozen hero, long now) {
        jdbc.update("""
                INSERT INTO game_chat_share(share_id,share_type,server_id,channel,scope_id,sender_role_id,
                    chat_message_id,replay_id,summary_json,hero_snapshot_json,created_at_seconds)
                VALUES (?,?,?,?,?,?,?,?,?,?,?)
                """, card.get("shareId"), card.get("shareType"), sender.serverId(), channel, sent.scopeId(),
                sender.id(), sent.messageId(), replayId, mapper.writeValueAsString(card),
                hero == null ? null : mapper.writeValueAsString(hero), now);
    }

    Share find(String server, String id, String type) {
        return jdbc.query("""
                SELECT sender_role_id,channel,scope_id,chat_message_id,replay_id,hero_snapshot_json
                FROM game_chat_share WHERE server_id=? AND share_id=? AND share_type=?
                """, (row, index) -> new Share(row.getString(1), row.getInt(2), row.getString(3), row.getLong(4),
                row.getString(5), row.getString(6)), server, id, type)
                .stream().findFirst().orElseThrow(() -> rejected("SHARE_NOT_VISIBLE"));
    }
}
