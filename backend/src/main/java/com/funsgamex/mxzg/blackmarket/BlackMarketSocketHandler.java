/**
 * 黑市的 WebSocket 入口，登记请求名并校验请求字段，业务状态和事务由对应服务维护。
 */
package com.funsgamex.mxzg.blackmarket;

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
public final class BlackMarketSocketHandler implements GameMessageHandler {
    private final BlackMarketService blackMarket;

    public BlackMarketSocketHandler(BlackMarketService blackMarket) {
        this.blackMarket = blackMarket;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("black-market.list", "black-market.buy");
    }

    /** 按连接身份查看已到期的黑市货架，购买只接受已看版本、配置商品和次数。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        boolean list = protocol.equals("black-market.list");
        String code = "INVALID_BLACK_MARKET_REQUEST";
        fields(body, list ? Set.of("shopType") : Set.of("requestId", "shopType", "shelfVersion", "productId", "count"));
        int shopType = operationIndex(body, "shopType", code);
        try {
            if (list) {
                return blackMarket.list(context.token(), shopType);
            }
            long shelfVersion = operationAmount(body, "shelfVersion", code);
            if (shelfVersion == 0) {
                throw rejected(code);
            }
            return blackMarket.buy(context.token(), text(body, "requestId", UUID_PATTERN),
                    shopType, shelfVersion, operationIndex(body, "productId", code),
                    operationIndex(body, "count", code));
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }
}
