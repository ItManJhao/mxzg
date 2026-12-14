/** 先知之树二进制入口，只接收当前会话的选择和预期值。 */
package com.funsgamex.mxzg.prophet;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.prophet.ProphetService.Decision;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class ProphetSocketHandler implements GameMessageHandler {
    private final ProphetService prophet;

    ProphetSocketHandler(ProphetService prophet) {
        this.prophet = prophet;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("prophet.state", "prophet.draw", "prophet.swapBegin", "prophet.swapResolve");
    }

    /** 枚举零值不代表放弃，异常请求绝不能清掉已付款的结果。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String token = context.token();
        try {
            return switch (protocol) {
                case "prophet.state" -> {
                    fields(body, Set.of());
                    yield prophet.state(token);
                }
                case "prophet.draw" -> {
                    fields(body, Set.of("requestId", "pool"));
                    yield prophet.draw(token, text(body, "requestId", UUID_PATTERN),
                            operationIndex(body, "pool", "PROPHET_INVALID_POOL"));
                }
                case "prophet.swapBegin" -> {
                    fields(body, Set.of("requestId", "heroId", "expectedTemplateId", "expectedStar"));
                    yield prophet.swapBegin(token, text(body, "requestId", UUID_PATTERN),
                            text(body, "heroId", UUID_PATTERN),
                            operationIndex(body, "expectedTemplateId", "PROPHET_HERO_CHANGED"),
                            operationIndex(body, "expectedStar", "PROPHET_HERO_CHANGED"));
                }
                case "prophet.swapResolve" -> {
                    fields(body, Set.of("requestId", "beginRequestId", "decision"));
                    Decision decision = switch (operationIndex(body, "decision", "PROPHET_INVALID_DECISION")) {
                        case 1 -> Decision.ACCEPT;
                        case 2 -> Decision.DISCARD;
                        default -> throw rejected("PROPHET_INVALID_DECISION");
                    };
                    yield prophet.swapResolve(token, text(body, "requestId", UUID_PATTERN),
                            text(body, "beginRequestId", UUID_PATTERN), decision);
                }
                default -> throw rejected("UNKNOWN_MESSAGE");
            };
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }
}
