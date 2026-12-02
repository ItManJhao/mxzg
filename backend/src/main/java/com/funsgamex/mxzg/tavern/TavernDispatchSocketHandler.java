/**
 * 酒馆派遣的 WebSocket 入口，登记请求名并校验请求字段，业务状态和事务由对应服务维护。
 */
package com.funsgamex.mxzg.tavern;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class TavernDispatchSocketHandler implements GameMessageHandler {
    private final TavernDispatchService tavernDispatch;

    public TavernDispatchSocketHandler(TavernDispatchService tavernDispatch) {
        this.tavernDispatch = tavernDispatch;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("tavern.dispatch.list", "tavern.dispatch.refresh", "tavern.dispatch.start",
                "tavern.dispatch.claim");
    }

    /** 从登录连接取得身份，把经过校验的酒馆操作交给事务服务。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String code = "INVALID_TAVERN_DISPATCH_REQUEST";
        try {
            return switch (protocol) {
                case "tavern.dispatch.list" -> {
                    fields(body, Set.of());
                    yield tavernDispatch.state(context.token());
                }
                case "tavern.dispatch.refresh" -> {
                    fields(body, Set.of("requestId", "expectedRevision"));
                    yield tavernDispatch.refresh(context.token(), text(body, "requestId", UUID_PATTERN),
                            operationAmount(body, "expectedRevision", code));
                }
                case "tavern.dispatch.start" -> {
                    fields(body, Set.of("requestId", "taskId", "heroIds"));
                    var heroes = body.path("heroIds");
                    if (!heroes.isArray() || heroes.isEmpty() || heroes.size() > 8) {
                        throw rejected(code);
                    }
                    List<String> ids = new ArrayList<>();
                    for (var hero : heroes) {
                        if (!hero.isString() || !hero.asString().matches(UUID_PATTERN)) {
                            throw rejected(code);
                        }
                        ids.add(hero.asString());
                    }
                    yield tavernDispatch.dispatch(context.token(), text(body, "requestId", UUID_PATTERN),
                            text(body, "taskId", UUID_PATTERN), ids);
                }
                case "tavern.dispatch.claim" -> {
                    fields(body, Set.of("requestId", "taskId"));
                    yield tavernDispatch.claim(context.token(), text(body, "requestId", UUID_PATTERN),
                            text(body, "taskId", UUID_PATTERN));
                }
                default -> throw rejected(code);
            };
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }
}
