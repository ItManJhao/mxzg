/** 聊天消息入口：以当前鉴权角色读取历史、发言与确认已读。 */
package com.funsgamex.mxzg.chat;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;
import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;

@Component
public class ChatSocketHandler implements GameMessageHandler {
    private final ChatService chat;

    public ChatSocketHandler(ChatService chat) {
        this.chat = chat;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("chat.history", "chat.send", "chat.read", "chat.overview");
    }

    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        ChatChannel channel = chatChannel(body);
        String peer = body.has("peerRoleId") ? text(body, "peerRoleId", UUID_PATTERN) : null;
        switch (protocol) {
            case "chat.history" -> {
                fields(body, Set.of("afterId", "beforeId", "channel", "peerRoleId"));
                if (body.has("afterId") && body.has("beforeId")) {
                    throw rejected("CHAT_INVALID");
                }
                long afterId = body.has("afterId") ? chatCursor(body, "afterId") : 0;
                long beforeId = body.has("beforeId") ? chatCursor(body, "beforeId") : 0;
                if (body.has("beforeId") && beforeId == 0) {
                    throw rejected("CHAT_INVALID");
                }
                return chatHistory(chat.history(context.roleId(), channel, peer, afterId, beforeId));
            }
            case "chat.send" -> {
                fields(body, Set.of("requestId", "text", "channel", "peerRoleId"));
                String requestId = text(body, "requestId", UUID_PATTERN);
                if (!body.path("text").isString() || body.path("text").asString().length() > 408) {
                    throw rejected("CHAT_CONTENT_TOO_LONG");
                }
                var message = chat.send(context.roleId(), channel, peer, requestId, body.path("text").asString());
                Map<String, Object> receipt = new LinkedHashMap<>();
                receipt.put("requestId", requestId);
                receipt.put("message", chatMessage(message));
                if (peer != null) {
                    receipt.put("peerRoleId", peer);
                }
                return receipt;
            }
            case "chat.read" -> {
                fields(body, Set.of("throughId", "channel", "peerRoleId"));
                return chatHistory(chat.read(context.roleId(), channel, peer,
                        chatCursor(body, "throughId")));
            }
            case "chat.overview" -> {
                fields(body, Set.of());
                return chatOverview(chat.overview(context.roleId()));
            }
            default -> throw rejected("INVALID_MESSAGE");
        }
    }

    /** 省略频道继续使用世界频道，明确传入的频道号必须在协议约定范围内。 */
    private static ChatChannel chatChannel(JsonNode body) {
        if (!body.has("channel")) {
            return ChatChannel.WORLD;
        }
        var channel = body.path("channel");
        if (!channel.isIntegralNumber() || !channel.canConvertToInt()) {
            throw rejected("CHAT_INVALID");
        }
        return ChatChannel.fromWire(channel.asInt());
    }

    /** 校验可重放的十进制游标，拒绝前导零与超出存储范围的值。 */
    private static long chatCursor(JsonNode body, String field) {
        String value = text(body, field, "0|[1-9][0-9]{0,18}");
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException overflow) {
            throw rejected("CHAT_INVALID");
        }
    }

    /** 投影按授权范围读取的聊天页与已读状态，缺少权限的范围不提供范围标识。 */
    private static Map<String, Object> chatHistory(ChatService.History result) {
        Map<String, Object> body = new LinkedHashMap<>(Map.of(
            "messages", result.messages().stream().map(ChatSocketHandler::chatMessage).toList(),
            "latestId", Long.toString(result.latestId()), "readThroughId", Long.toString(result.readThroughId()),
            "unreadCount", result.unreadCount(), "hasMore", result.hasMore(),
            "hasNewer", result.hasNewer(), "canSend", result.canSend(), "channel", result.channel().wireId()));
        if (result.peerRoleId() != null) {
            body.put("peerRoleId", result.peerRoleId());
        }
        if (result.scopeId() != null) {
            body.put("scopeId", result.scopeId());
        }
        return body;
    }

    /** 普通文本和公告保持原字段，仅授权历史中的分享消息携带卡片摘要。 */
    private static Map<String, Object> chatMessage(ChatService.Message message) {
        Map<String, Object> body = new LinkedHashMap<>(Map.of("id", Long.toString(message.id()),
            "roleId", message.roleId(), "name", message.name(),
            "avatarId", message.avatarId(), "borderId", message.borderId(), "level", message.level(),
            "text", message.text(), "sentAtSeconds", message.sentAtSeconds(), "channel", message.channel().wireId(),
            "serverId", message.serverId()));
        if (message.noticeId() > 0) {
            body.put("noticeId", message.noticeId());
        }
        if (!message.noticeArgs().isEmpty()) {
            body.put("noticeArgs", message.noticeArgs());
        }
        if (message.share() != null) {
            body.put("share", message.share());
        }
        return body;
    }

    /** 投影各频道权限、未读计数及当前可读的好友会话。 */
    private static Map<String, Object> chatOverview(ChatService.Overview overview) {
        return Map.of("channels", overview.channels().stream().map(row -> Map.of(
                        "channel", row.channel().wireId(), "available", row.available(), "unreadCount", row.unreadCount())).toList(),
                "conversations", overview.conversations().stream().map(row -> Map.of(
                        "roleId", row.roleId(), "name", row.name(), "avatarId", row.avatarId(), "borderId", row.borderId(),
                        "level", row.level(), "unreadCount", row.unreadCount(),
                        "latestMessageId", Long.toString(row.latestMessageId()))).toList());
    }
}
