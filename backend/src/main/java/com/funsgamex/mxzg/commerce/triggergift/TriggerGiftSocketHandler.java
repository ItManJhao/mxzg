/** 限时触发礼包的已认证查询和提交后推送，权威礼包状态由 TriggerGiftService 提供。 */
package com.funsgamex.mxzg.commerce.triggergift;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.GameSocketPushGateway;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;

@Component
public final class TriggerGiftSocketHandler implements GameMessageHandler {
    private static final String STATUS = "commerce.triggerGift.status";
    private static final String CHANGED = "commerce.triggerGift.changed";

    private final TriggerGiftService gifts;
    private final ObjectProvider<GameSocketPushGateway> pushes;

    public TriggerGiftSocketHandler(TriggerGiftService gifts, ObjectProvider<GameSocketPushGateway> pushes) {
        this.gifts = gifts;
        this.pushes = pushes;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(STATUS);
    }

    /** 查询连接所属角色的有效礼包，并为当前连接接纳后续状态推送。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        fields(body, Set.of());
        context.pushes().acceptAuthenticatedEvent(context.roleId(), context.connectionId(), CHANGED);
        return gifts.status(context.serverId(), context.roleId());
    }

    /** 提交后只向确认支持该消息的现行角色连接投递。 */
    @TransactionalEventListener
    public void changed(TriggerGiftService.Changed event) {
        pushes.ifAvailable(gateway -> gateway.pushAcceptedRoleEvent(event.roleId(), CHANGED, event));
    }
}
