/** 已认证的战令命令入口。只向声明支持本期战令消息的连接推送提交结果。 */
package com.funsgamex.mxzg.commerce.heropass;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.GameSocketPushGateway;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.JsonNode;

@Component
public final class HeroPassSocketHandler implements GameMessageHandler {
    private static final String STATUS = "commerce.heroPass.status";
    private static final String CLAIM_REWARD = "commerce.heroPass.claimReward";
    private static final String CLAIM_TASK = "commerce.heroPass.claimTask";
    private static final String BUY_LEVELS = "commerce.heroPass.buyLevels";
    private static final String CHANGED = "commerce.heroPass.changed";

    private final HeroPassService service;
    private final ObjectProvider<GameSocketPushGateway> pushes;

    HeroPassSocketHandler(HeroPassService service, ObjectProvider<GameSocketPushGateway> pushes) {
        this.service = service;
        this.pushes = pushes;
    }

    @Override
    public Set<String> protocols() { return Set.of(STATUS, CLAIM_REWARD, CLAIM_TASK, BUY_LEVELS); }

    /** 所有命令以连接归属为准，赛季与周期键只用于校验请求意图。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String role = context.roleId();
        String server = context.serverId();
        return switch (protocol) {
            case STATUS -> {
                fields(body, Set.of());
                context.pushes().acceptAuthenticatedEvent(role, context.connectionId(), CHANGED);
                yield service.status(server, role);
            }
            case CLAIM_REWARD -> claimReward(server, role, body);
            case CLAIM_TASK -> {
                fields(body, Set.of("seasonId", "taskId", "periodKey", "requestId"));
                yield service.claimTask(server, role, index(body, "seasonId"), index(body, "taskId"),
                        text(body, "periodKey", "[DWS]-[0-9]{4}-[0-9]{2}-[0-9]{2}"), request(body));
            }
            case BUY_LEVELS -> {
                fields(body, Set.of("seasonId", "levels", "requestId"));
                yield service.buyLevels(server, role, index(body, "seasonId"), index(body, "levels"), request(body));
            }
            default -> throw rejected("PROTOCOL_UNKNOWN");
        };
    }

    private Object claimReward(String server, String role, JsonNode body) {
        fields(body, Set.of("seasonId", "claimAll", "level", "track", "requestId"));
        if (!body.path("claimAll").isBoolean()) {
            throw rejected("INVALID_MESSAGE");
        }
        boolean all = body.path("claimAll").asBoolean();
        if (all && (body.has("level") || body.has("track"))) {
            throw rejected("INVALID_MESSAGE");
        }
        int level = all ? 0 : index(body, "level");
        var track = all ? null : HeroPassService.Track.valueOf(text(body, "track", "FREE|PREMIUM"));
        return service.claimReward(server, role, index(body, "seasonId"), all, level, track, request(body));
    }

    private static int index(JsonNode body, String name) { return operationIndex(body, name, "INVALID_MESSAGE"); }

    private static String request(JsonNode body) { return text(body, "requestId", UUID_PATTERN); }

    /** V106 或更早的连接没有声明支持时，网关不会投递新消息。 */
    @TransactionalEventListener
    public void changed(HeroPassService.PendingChange pending) {
        var event = pending.frame();
        pushes.ifAvailable(gateway -> gateway.pushAcceptedRoleEvent(event.roleId(), CHANGED, event));
    }
}
