/** 已认证的冒险日记状态与领奖入口。角色取自连接，提交后的状态仅发给已查询日记的连接。 */
package com.funsgamex.mxzg.commerce.adventurediary;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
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
public final class AdventureDiarySocketHandler implements GameMessageHandler {
    private static final String STATUS = "commerce.adventureDiary.status";
    private static final String CLAIM = "commerce.adventureDiary.claim";
    private static final String CHANGED = "commerce.adventureDiary.changed";

    private final AdventureDiaryService service;
    private final ObjectProvider<GameSocketPushGateway> pushes;

    AdventureDiarySocketHandler(AdventureDiaryService service, ObjectProvider<GameSocketPushGateway> pushes) {
        this.service = service;
        this.pushes = pushes;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(STATUS, CLAIM);
    }

    /** 查询同时登记当前连接的推送能力，领奖使用本连接已认证的角色。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        return switch (protocol) {
            case STATUS -> {
                fields(body, Set.of());
                context.pushes().acceptAuthenticatedEvent(context.roleId(), context.connectionId(), CHANGED);
                yield service.status(context.serverId(), context.roleId());
            }
            case CLAIM -> claim(context, body);
            default -> throw rejected("PROTOCOL_UNKNOWN");
        };
    }

    /** 校验命令结构与周期键格式，轮次和奖励资格由事务内的服务决定。 */
    private AdventureDiaryService.ClaimReceipt claim(GameSocketContext context, JsonNode body) {
        fields(body, Set.of("roundId", "kind", "key", "periodKey", "requestId"));
        long roundId = operationAmount(body, "roundId", "INVALID_MESSAGE");
        if (roundId == 0) {
            throw rejected("INVALID_MESSAGE");
        }
        var kind = AdventureDiaryService.Kind.valueOf(text(body, "kind", "TASK|LEVEL|RECHARGE"));
        String periodKey = null;
        if (kind == AdventureDiaryService.Kind.TASK) {
            periodKey = text(body, "periodKey", "D-[0-9]{4}-[0-9]{2}-[0-9]{2}");
        } else if (body.has("periodKey")) {
            text(body, "periodKey", "");
        }
        int key = operationIndex(body, "key", "INVALID_MESSAGE");
        String requestId = text(body, "requestId", UUID_PATTERN);
        return service.claim(context.serverId(), context.roleId(), roundId, kind, key, periodKey, requestId);
    }

    /** 事务成功提交后，投递此事务形成的最终快照。 */
    @TransactionalEventListener
    public void changed(AdventureDiaryService.PendingChange pending) {
        var event = pending.frame();
        pushes.ifAvailable(gateway -> gateway.pushAcceptedRoleEvent(event.roleId(), CHANGED, event));
    }
}
