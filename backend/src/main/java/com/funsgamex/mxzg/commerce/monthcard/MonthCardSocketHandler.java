/** 双月卡认证协议入口，查询与领取使用当前会话角色，状态变化在事务提交后交付。 */
package com.funsgamex.mxzg.commerce.monthcard;

import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.GameSocketPushGateway;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.JsonNode;

@Component
public final class MonthCardSocketHandler implements GameMessageHandler {
    private static final String STATUS = "commerce.monthCard.status";
    private static final String CLAIM = "commerce.monthCard.claim";
    private static final String CHANGED = "commerce.monthCard.changed";

    private final MonthCardService monthCards;
    private final ObjectProvider<GameSocketPushGateway> pushes;

    public MonthCardSocketHandler(MonthCardService monthCards, ObjectProvider<GameSocketPushGateway> pushes) {
        this.monthCards = monthCards;
        this.pushes = pushes;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(STATUS, CLAIM);
    }

    /** 只接受查询或领取命令，区服和角色始终取自认证连接。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (STATUS.equals(protocol)) {
            fields(body, Set.of());
            return monthCards.getStatus(context.serverId(), context.roleId());
        }
        fields(body, Set.of("cardType", "requestId"));
        int cardType = operationIndex(body, "cardType", "MONTH_CARD_INVALID_REQUEST");
        var request = body.path("requestId");
        String requestId = request.isString() ? request.asString() : null;
        return monthCards.claim(context.serverId(), context.roleId(), cardType, requestId);
    }

    /** 触发对应角色重查权威状态，回滚和历史重放不触发通知。 */
    @TransactionalEventListener
    public void changed(MonthCardService.Changed event) {
        pushes.ifAvailable(gateway -> gateway.pushAuthenticatedRole(event.roleId(), CHANGED, Map.of()));
    }
}
