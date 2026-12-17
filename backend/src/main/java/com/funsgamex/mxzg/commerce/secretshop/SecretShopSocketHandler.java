/** 秘境商城的认证协议入口。客户端只提交请求编号、商品编号和购买份数，报价由服务端决定。 */
package com.funsgamex.mxzg.commerce.secretshop;

import static com.funsgamex.mxzg.commerce.secretshop.SecretShopService.INVALID_REQUEST;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class SecretShopSocketHandler implements GameMessageHandler {
    private static final String LIST = "secretShop.list";
    private static final String BUY = "secretShop.buy";
    private final SecretShopService service;

    SecretShopSocketHandler(SecretShopService service) {
        this.service = service;
    }

    /** 登记秘境商城的只读与写入协议。 */
    @Override
    public Set<String> protocols() {
        return Set.of(LIST, BUY);
    }

    /** 限制请求字段，将参数错误交付为统一的商城拒绝码。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (LIST.equals(protocol)) {
            fields(body, Set.of());
            return service.list(context.token());
        }
        if (!BUY.equals(protocol)) {
            throw rejected("PROTOCOL_UNKNOWN");
        }
        fields(body, Set.of("requestId", "productId", "count"));
        var requestId = body.path("requestId");
        if (!requestId.isString()) {
            throw rejected(INVALID_REQUEST);
        }
        return service.buy(context.token(), requestId.asString(), operationIndex(body, "productId", INVALID_REQUEST),
                operationIndex(body, "count", INVALID_REQUEST));
    }
}
