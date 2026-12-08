/** 特权商城认证消息。角色从连接获取，变更在事务提交后通知。 */
package com.funsgamex.mxzg.privilege;

import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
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
public final class PrivilegeShopSocketHandler implements GameMessageHandler {
    private static final String STATUS = "commerce.privilege.status";
    private static final String BUY = "commerce.privilege.buy";
    private static final String CLAIM = "commerce.privilege.claim";
    private static final String CHANGED = "commerce.privilege.changed";

    private final PrivilegeShopService shop;
    private final GodEquipmentPrivilegeService godEquipment;
    private final ObjectProvider<GameSocketPushGateway> pushes;

    public PrivilegeShopSocketHandler(PrivilegeShopService shop, GodEquipmentPrivilegeService godEquipment,
                                      ObjectProvider<GameSocketPushGateway> pushes) {
        this.shop = shop;
        this.godEquipment = godEquipment;
        this.pushes = pushes;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(STATUS, BUY, CLAIM);
    }

    /** 只允许当前认证角色查询、使用钻石购买或领取神装日奖。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        context.pushes().acceptAuthenticatedEvent(context.roleId(), context.connectionId(), CHANGED);
        if (STATUS.equals(protocol)) {
            fields(body, Set.of());
            return shop.status(context.serverId(), context.roleId());
        }
        fields(body, BUY.equals(protocol) ? Set.of("giftId", "requestId", "catalogVersion") : Set.of("giftId", "requestId"));
        int giftId = operationIndex(body, "giftId", "PRIVILEGE_INVALID_REQUEST");
        String requestId = body.path("requestId").asString(null);
        if (BUY.equals(protocol)) {
            return shop.buy(context.serverId(), context.roleId(), giftId, requestId, body.path("catalogVersion").asString(null));
        }
        if (giftId != 100210) {
            throw rejected("PRIVILEGE_UNAVAILABLE");
        }
        return godEquipment.claim(context.serverId(), context.roleId(), requestId);
    }

    /** 状态通知只发给权益发生变化的角色，冻结回执可在断线后独立恢复。 */
    @TransactionalEventListener
    public void changed(PrivilegeShopService.Changed event) {
        pushes.ifAvailable(gateway -> gateway.pushAcceptedRoleEvent(event.roleId(), CHANGED, Map.of()));
    }
}
