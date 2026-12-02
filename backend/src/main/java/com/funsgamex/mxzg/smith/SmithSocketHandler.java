/**
 * 装备合成的 WebSocket 入口，登记请求名并校验请求字段，业务状态和事务由对应服务维护。
 */
package com.funsgamex.mxzg.smith;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class SmithSocketHandler implements GameMessageHandler {
    private final SmithService smith;

    public SmithSocketHandler(SmithService smith) {
        this.smith = smith;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("smith.preview", "smith.forge", "smith.forge.all");
    }

    /** 由认证连接执行装备合成，配方成本和批量预演均由服务端决定。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String code = "INVALID_SMITH_REQUEST";
        try {
            return switch (protocol) {
                case "smith.preview" -> {
                    fields(body, Set.of("slot"));
                    yield smith.preview(context.token(), operationIndex(body, "slot", code));
                }
                case "smith.forge" -> {
                    fields(body, Set.of("requestId", "itemId", "count"));
                    yield smith.forge(context.token(), text(body, "requestId", UUID_PATTERN),
                            operationIndex(body, "itemId", code), operationIndex(body, "count", code));
                }
                case "smith.forge.all" -> {
                    fields(body, Set.of("requestId", "slot", "expectedRevision"));
                    yield smith.forgeAll(context.token(), text(body, "requestId", UUID_PATTERN),
                            operationIndex(body, "slot", code), operationAmount(body, "expectedRevision", code));
                }
                default -> throw rejected(code);
            };
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }
}
