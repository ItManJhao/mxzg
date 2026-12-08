/** 基金查领的认证入口，变更在事务提交后定向交付。 */
package com.funsgamex.mxzg.commerce.fund;

import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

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
public final class FundSocketHandler implements GameMessageHandler {
    private static final String STATUS = "commerce.fund.status";
    private static final String CLAIM = "commerce.fund.claim";
    private static final String CHANGED = "commerce.fund.changed";
    private static final String INVALID = "FUND_INVALID_REQUEST";

    private final FundService funds;
    private final ObjectProvider<GameSocketPushGateway> pushes;

    public FundSocketHandler(FundService funds, ObjectProvider<GameSocketPushGateway> pushes) {
        this.funds = funds;
        this.pushes = pushes;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(STATUS, CLAIM);
    }

    /** 角色来自已验证连接，档位与轮次由服务端状态授权。 */
    @Override
    public boolean deferRoleNotifications(String protocol) {
        return true;
    }

    /** 补信在回包并释放角色锁后独立重试。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (STATUS.equals(protocol)) {
            fields(body, Set.of());
            context.pushes().acceptAuthenticatedEvent(context.roleId(), context.connectionId(), CHANGED);
            context.afterRoleUnlock(() -> funds.retrySettlement(context.serverId(), context.roleId()));
            return funds.getStatus(context.serverId(), context.roleId());
        }
        fields(body, Set.of("productId", "cycleId", "tierId", "requestId"));
        long cycleId = body.has("cycleId") ? operationAmount(body, "cycleId", INVALID) : 0;
        long tierId = body.has("tierId") ? operationAmount(body, "tierId", INVALID) : 0;
        if (tierId > Integer.MAX_VALUE) {
            throw rejected(INVALID);
        }
        context.pushes().acceptAuthenticatedEvent(context.roleId(), context.connectionId(), CHANGED);
        context.afterRoleUnlock(() -> funds.retrySettlement(context.serverId(), context.roleId()));
        return funds.claim(context.serverId(), context.roleId(), body.path("productId").asString(null),
                cycleId, (int) tierId, body.path("requestId").asString(null));
    }

    /** 轮次或权益变化只通知已查询或领取过基金的当前连接。 */
    @TransactionalEventListener
    public void changed(FundService.Changed event) {
        pushes.ifAvailable(gateway -> gateway.pushAcceptedRoleEvent(event.roleId(), CHANGED, Map.of()));
    }
}
