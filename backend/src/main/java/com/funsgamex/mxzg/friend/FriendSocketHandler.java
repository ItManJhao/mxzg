/** 好友消息的鉴权角色入口，公开搜索仅投影在线推荐与同服匹配。 */
package com.funsgamex.mxzg.friend;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;
import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;

@Component
public class FriendSocketHandler implements GameMessageHandler {
    private final FriendService friends;

    public FriendSocketHandler(FriendService friends) {
        this.friends = friends;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("friend.state", "friend.search", "friend.change");
    }

    /** 好友关系写入可能通知其他角色，等发起者先释放角色锁。 */
    @Override
    public boolean deferRoleNotifications(String protocol) {
        return protocol.equals("friend.change");
    }

    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        try {
            switch (protocol) {
                case "friend.state" -> {
                    fields(body, Set.of());
                    return friends.state(context.roleId());
                }
                case "friend.search" -> {
                    fields(body, Set.of("query"));
                    var query = text(body, "query", "[^\\p{Cntrl}]{0,80}").strip();
                    var targets = query.isEmpty() ? context.pushes().onlineRoleIds() : Set.<String>of();
                    return friends.search(context.roleId(), query, targets);
                }
                case "friend.change" -> {
                    fields(body, Set.of("requestId", "action", "targetId", "resetAt"));
                    var action = FriendService.Action.valueOf(text(body, "action",
                            "APPLY|ACCEPT|REJECT|REMOVE|BLOCK|UNBLOCK|SEND|SEND_ALL|CLAIM|CLAIM_ALL"));
                    var target = body.has("targetId") ? text(body, "targetId", UUID_PATTERN) : null;
                    var command = new FriendService.Command(text(body, "requestId", UUID_PATTERN), action,
                            target, operationAmount(body, "resetAt", "FRIEND_INVALID"));
                    return friends.change(context.roleId(), command);
                }
                default -> throw rejected("INVALID_MESSAGE");
            }
        } catch (org.springframework.dao.PessimisticLockingFailureException
                | org.springframework.dao.QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "社交数据正忙，请稍后重试", true);
        }
    }
}
