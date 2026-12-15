/** 018 仅接收已认证角色请求，订阅后才向当前连接交付已提交的整轮快照。 */
package com.funsgamex.mxzg.commerce.seventarget;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetService.Kind;
import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.GameSocketPushGateway;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.JsonNode;

@Component
public final class SevenDayTargetSocketHandler implements GameMessageHandler {
    private static final String STATUS = "sevenTarget.status";
    private static final String CLAIM = "sevenTarget.claim";
    private static final String CHANGED = "sevenTarget.changed";
    private final SevenDayTargetService service;
    private final ObjectProvider<GameSocketPushGateway> pushes;

    SevenDayTargetSocketHandler(SevenDayTargetService service, ObjectProvider<GameSocketPushGateway> pushes) {
        this.service = service;
        this.pushes = pushes;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(STATUS, CLAIM);
    }

    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (STATUS.equals(protocol)) {
            fields(body, Set.of());
            context.pushes().acceptAuthenticatedEvent(context.roleId(), context.connectionId(), CHANGED);
            return service.status(context.serverId(), context.roleId());
        }
        if (!CLAIM.equals(protocol)) {
            throw rejected("PROTOCOL_UNKNOWN");
        }
        fields(body, Set.of("requestId", "roundId", "targetKind", "targetId", "expectedDiamondCost", "rulesVersion"));
        Kind kind = switch (operationIndex(body, "targetKind", "INVALID_MESSAGE")) {
            case 1 -> Kind.TASK;
            case 2 -> Kind.BOX;
            default -> throw rejected("INVALID_MESSAGE");
        };
        return service.claim(context.serverId(), context.roleId(), operationIndex(body, "roundId", "INVALID_MESSAGE"),
                kind, operationIndex(body, "targetId", "INVALID_MESSAGE"),
                operationAmount(body, "expectedDiamondCost", "INVALID_MESSAGE"),
                text(body, "rulesVersion", SevenDayTargetService.VERSION_PATTERN), text(body, "requestId", UUID_PATTERN));
    }

    @TransactionalEventListener
    public void changed(SevenDayTargetProgress.Changed event) {
        pushes.ifAvailable(gateway -> gateway.pushAcceptedRoleEvent(event.status().roleId(), CHANGED, event.status()));
    }
}
