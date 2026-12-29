/** 羁绊幻化协议入口。只传认证令牌和操作参数，角色归属、重放及资格均由服务在锁内判断。 */
package com.funsgamex.mxzg.goddess;

import static com.funsgamex.mxzg.goddess.GoddessFashionService.*;
import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class GoddessFashionSocketHandler implements GameMessageHandler {
    private final GoddessFashionService service;

    GoddessFashionSocketHandler(GoddessFashionService service) {
        this.service = service;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(STATE, SMELT, ACTIVATE, CLAIM, EQUIP);
    }

    /** 明确保留数值零，尤其是卸下外观。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String token = context.token();
        if (STATE.equals(protocol)) {
            fields(body, Set.of());
            return service.state(token);
        }
        String id = text(body, "requestId", UUID_PATTERN);
        if (SMELT.equals(protocol)) {
            fields(body, Set.of("requestId", "recipeId", "quantity"));
            return service.smelt(token, id, number(body, "recipeId"), number(body, "quantity"));
        }
        if (CLAIM.equals(protocol)) {
            fields(body, Set.of("requestId", "taskId"));
            return service.claimTask(token, id, number(body, "taskId"));
        }
        fields(body, Set.of("requestId", "type"));
        int type = number(body, "type");
        return switch (protocol) {
            case ACTIVATE -> service.activate(token, id, type);
            case EQUIP -> service.equip(token, id, type);
            default -> throw rejected("INVALID_MESSAGE");
        };
    }

    private static int number(JsonNode body, String key) {
        // Protobuf 的 uint32 在 Java 中使用 int 保存原始位，越界业务值留到重放判定后处理。
        var value = body.path(key);
        if (!value.isIntegralNumber() || !value.canConvertToInt()) {
            throw rejected("INVALID_MESSAGE");
        }
        return value.asInt();
    }
}
