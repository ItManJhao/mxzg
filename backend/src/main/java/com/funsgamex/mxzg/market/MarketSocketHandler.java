/**
 * 市场的 WebSocket 入口，登记请求名并校验请求字段，业务状态和事务由对应服务维护。
 */
package com.funsgamex.mxzg.market;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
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
public final class MarketSocketHandler implements GameMessageHandler {
    private final MarketService market;

    public MarketSocketHandler(MarketService market) {
        this.market = market;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("market.list", "market.buy", "market.refresh");
    }

    /** 市场命令只接收玩家选择，价格、数量限制和角色归属由已鉴权的市场事务确定。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (protocol.equals("market.list")) {
            fields(body, Set.of());
            return market.list(context.token());
        }
        boolean buy = protocol.equals("market.buy");
        fields(body, buy ? Set.of("requestId", "shelfVersion", "productId", "count")
                : Set.of("requestId", "shelfVersion"));
        long shelfVersion = body.path("shelfVersion").asLong();
        int productId = body.path("productId").asInt();
        int count = body.path("count").asInt();
        if (shelfVersion <= 0 || shelfVersion > 9_007_199_254_740_991L || (buy && (productId <= 0 || count <= 0))) {
            throw rejected("INVALID_MARKET_REQUEST");
        }
        String requestId = text(body, "requestId", UUID_PATTERN);
        try {
            var result = buy ? market.buy(context.token(), requestId, shelfVersion, productId, count)
                    : market.refresh(context.token(), requestId, shelfVersion);
            return result;
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }
}
