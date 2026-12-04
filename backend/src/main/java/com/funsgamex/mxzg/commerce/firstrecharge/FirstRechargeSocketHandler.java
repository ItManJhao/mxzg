/** 超值首充只接收认证会话内的查询与按档领取，状态变化在事务提交后投递。 */
package com.funsgamex.mxzg.commerce.firstrecharge;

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
public final class FirstRechargeSocketHandler implements GameMessageHandler {
    private static final String STATUS = "commerce.firstRecharge.status";
    private static final String CLAIM = "commerce.firstRecharge.claim";
    private static final String CHANGED = "commerce.firstRecharge.changed";

    private final FirstRechargeService firstRecharge;
    private final ObjectProvider<GameSocketPushGateway> pushes;

    public FirstRechargeSocketHandler(FirstRechargeService firstRecharge, ObjectProvider<GameSocketPushGateway> pushes) {
        this.firstRecharge = firstRecharge;
        this.pushes = pushes;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(STATUS, CLAIM);
    }

    /** 请求不包含角色标识，资格和回执始终使用当前会话的区服和角色。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (STATUS.equals(protocol)) {
            fields(body, Set.of());
            return firstRecharge.status(context.serverId(), context.roleId());
        }
        fields(body, Set.of("tierId", "requestId"));
        int tierId = operationIndex(body, "tierId", "FIRST_RECHARGE_INVALID_REQUEST");
        var request = body.path("requestId");
        String requestId = request.isString() ? request.asString() : null;
        return firstRecharge.claim(context.serverId(), context.roleId(), tierId, requestId);
    }

    /** 只发状态失效通知，由客户端重查当前日期和可领档位。 */
    @TransactionalEventListener
    public void changed(FirstRechargeService.Changed event) {
        pushes.ifAvailable(gateway -> gateway.pushAuthenticatedRole(event.roleId(), CHANGED, Map.of()));
    }
}
