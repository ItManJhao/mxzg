/** 在线奖励协议只接受当前连接身份，月卡激活提交后同步已开启的奖励面板。 */
package com.funsgamex.mxzg.onlinereward;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.commerce.monthcard.MonthCardService;
import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.GameSocketPushGateway;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.JsonNode;

@Component
public final class OnlineRewardSocketHandler implements GameMessageHandler {
    private static final String STATUS = "onlineReward.status";
    private static final String CLAIM = "onlineReward.claim";
    private static final String CHANGED = "onlineReward.changed";
    private final OnlineRewardService service;
    private final ObjectProvider<GameSocketPushGateway> pushes;

    OnlineRewardSocketHandler(OnlineRewardService service, ObjectProvider<GameSocketPushGateway> pushes) {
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
            return service.status(context.token(), context.roleId());
        }
        if (!CLAIM.equals(protocol)) {
            throw rejected("PROTOCOL_UNKNOWN");
        }
        fields(body, Set.of("requestId", "tierId", "track"));
        context.pushes().acceptAuthenticatedEvent(context.roleId(), context.connectionId(), CHANGED);
        return service.claim(context.token(), context.roleId(), text(body, "requestId", UUID_PATTERN),
                integer(body.path("tierId")), integer(body.path("track")));
    }

    private static int integer(JsonNode value) {
        if (!value.isIntegralNumber() || !value.canConvertToInt()) {
            throw rejected("INVALID_MESSAGE");
        }
        return value.asInt();
    }

    @TransactionalEventListener
    public void activated(MonthCardService.Activated event) {
        pushes.ifAvailable(gateway -> {
            var state = service.afterActivation(event.roleId());
            if (state != null) {
                gateway.pushAcceptedRoleEvent(event.roleId(), CHANGED, state);
            }
        });
    }
}
