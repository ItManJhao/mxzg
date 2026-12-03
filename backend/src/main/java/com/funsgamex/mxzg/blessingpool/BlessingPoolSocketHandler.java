/**
 * 已鉴权的祈福 WebSocket 路由。校验允许字段，服务事务负责开放、报价及持久幂等。
 */
package com.funsgamex.mxzg.blessingpool;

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
public final class BlessingPoolSocketHandler implements GameMessageHandler {
    private final BlessingPoolService service;

    BlessingPoolSocketHandler(BlessingPoolService service) {
        this.service = service;
    }

    /** 注册祈福两池、幸运领奖与独立四叶草商店协议。 */
    @Override
    public Set<String> protocols() {
        return Set.of("blessing.state", "blessing.refresh", "blessing.draw", "blessing.lucky.claim",
                "blessing.shop.list", "blessing.shop.buy", "blessing.shop.refresh");
    }

    /** 只转交连接持有的认证凭证和本消息允许的字段。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        try {
            return dispatch(context.token(), protocol, body);
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    private Object dispatch(String token, String protocol, JsonNode body) {
        return switch (protocol) {
            case "blessing.state" -> {
                fields(body, Set.of());
                yield service.state(token);
            }
            case "blessing.refresh" -> {
                fields(body, Set.of("requestId", "poolType", "poolVersion"));
                yield service.refresh(token, requestId(body), poolType(body), poolVersion(body));
            }
            case "blessing.draw" -> {
                fields(body, Set.of("requestId", "poolType", "poolVersion", "count"));
                yield service.draw(token, requestId(body), poolType(body), poolVersion(body),
                        operationIndex(body, "count", "BLESSING_INVALID_DRAW_COUNT"));
            }
            case "blessing.lucky.claim" -> {
                fields(body, Set.of("requestId", "rewardId"));
                yield service.claim(token, requestId(body),
                        operationIndex(body, "rewardId", "BLESSING_LUCKY_UNAVAILABLE"));
            }
            case "blessing.shop.list" -> {
                fields(body, Set.of());
                yield service.shopList(token);
            }
            case "blessing.shop.buy" -> {
                fields(body, Set.of("requestId", "shelfVersion", "productId", "count"));
                yield service.shopBuy(token, requestId(body), shelfVersion(body),
                        operationIndex(body, "productId", "BLESSING_PRODUCT_UNAVAILABLE"),
                        operationIndex(body, "count", "BLESSING_PURCHASE_LIMIT"));
            }
            case "blessing.shop.refresh" -> {
                fields(body, Set.of("requestId", "shelfVersion"));
                yield service.shopRefresh(token, requestId(body), shelfVersion(body));
            }
            default -> throw rejected("UNKNOWN_MESSAGE");
        };
    }

    private static String requestId(JsonNode body) {
        return text(body, "requestId", UUID_PATTERN);
    }

    private static int poolType(JsonNode body) {
        return operationIndex(body, "poolType", "BLESSING_INVALID_POOL");
    }

    private static long poolVersion(JsonNode body) {
        return operationAmount(body, "poolVersion", "BLESSING_STALE_POOL");
    }

    private static long shelfVersion(JsonNode body) {
        return operationAmount(body, "shelfVersion", "BLESSING_STALE_SHELF");
    }
}
