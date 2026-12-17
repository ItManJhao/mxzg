/**
 * 女神的 WebSocket 入口，登记请求名并校验请求字段，业务状态和事务由对应服务维护。
 */
package com.funsgamex.mxzg.goddess;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class GoddessSocketHandler implements GameMessageHandler {
    private final GoddessService goddess;

    public GoddessSocketHandler(GoddessService goddess) {
        this.goddess = goddess;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("goddess.info", "goddess.train");
    }

    /** 读取认证角色女神状态，铸魂支持批量，旧请求默认执行一次。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (protocol.equals("goddess.info")) {
            fields(body, Set.of());
            return goddess.current(context.roleId());
        }
        String invalid = "GODDESS_REQUEST_INVALID";
        fields(body, Set.of("requestId", "expectedVersion", "type", "operation", "quantity"));
        return goddess.train(context.roleId(), text(body, "requestId", UUID_PATTERN),
                operationAmount(body, "expectedVersion", invalid), operationIndex(body, "type", invalid),
                body.path("operation").asString(""), body.has("quantity") ? operationIndex(body, "quantity", invalid) : 1);
    }
}
