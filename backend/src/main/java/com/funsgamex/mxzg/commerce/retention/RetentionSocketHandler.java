/** 福利查询与领取只使用已认证角色。提交后仅向已订阅本协议的连接投递状态。 */
package com.funsgamex.mxzg.commerce.retention;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.commerce.retention.RetentionService.Kind;
import com.funsgamex.mxzg.commerce.retention.RetentionService.Slot;
import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.GameSocketPushGateway;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.JsonNode;

@Component
public final class RetentionSocketHandler implements GameMessageHandler {
    private static final String STATUS = "retention.status";
    private static final String CLAIM = "retention.claim";
    private static final String CHANGED = "retention.changed";

    private final RetentionService service;
    private final ObjectProvider<GameSocketPushGateway> pushes;

    RetentionSocketHandler(RetentionService service, ObjectProvider<GameSocketPushGateway> pushes) {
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
        fields(body, Set.of("requestId", "kind", "periodKey", "tierIndex", "slot"));
        Kind kind = switch (operationIndex(body, "kind", "INVALID_MESSAGE")) {
            case 1 -> Kind.SEVEN_DAY_LOGIN;
            case 2 -> Kind.MONTHLY_SIGN_IN;
            case 3 -> Kind.RECHARGE_DAYS_LOW;
            case 4 -> Kind.RECHARGE_DAYS_HIGH;
            default -> throw rejected("INVALID_MESSAGE");
        };
        Slot slot = switch (operationIndex(body, "slot", "INVALID_MESSAGE")) {
            case 1 -> Slot.PRIMARY;
            case 2 -> Slot.BONUS;
            default -> throw rejected("INVALID_MESSAGE");
        };
        return service.claim(context.serverId(), context.roleId(), kind, text(body, "periodKey", "[A-Za-z0-9-]{1,32}"),
                operationIndex(body, "tierIndex", "INVALID_MESSAGE"), slot, text(body, "requestId", UUID_PATTERN));
    }

    @TransactionalEventListener
    public void changed(RetentionService.Changed event) {
        pushes.ifAvailable(gateway -> gateway.pushAcceptedRoleEvent(event.state().roleId(), CHANGED, event.state()));
    }
}
