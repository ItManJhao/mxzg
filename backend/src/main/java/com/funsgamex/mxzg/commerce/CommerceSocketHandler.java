/** 已认证的商业化目录、创建单和补单入口，将请求字段交给交易模块。 */
package com.funsgamex.mxzg.commerce;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

@Component
public final class CommerceSocketHandler implements GameMessageHandler {
    private static final String CATALOG = "commerce.catalog";
    private static final String CREATE = "commerce.order.create";
    private static final String SYNC = "commerce.order.sync";
    private static final String ID = "[A-Za-z0-9_.:-]{1,128}";

    private final CommerceOrders orders;
    private final ObjectProvider<SandboxPaymentVerifier> sandbox;

    public CommerceSocketHandler(CommerceOrders orders, ObjectProvider<SandboxPaymentVerifier> sandbox) {
        this.orders = orders;
        this.sandbox = sandbox;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(CATALOG, CREATE, SYNC);
    }

    /** 角色、区服均由会话层交付，客户端只声明商品和请求意图。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String server = context.serverId();
        String role = context.roleId();
        return switch (protocol) {
            case CATALOG -> {
                fields(body, Set.of());
                yield orders.catalog(server, role, sandbox.getIfAvailable() != null);
            }
            case CREATE -> {
                fields(body, Set.of("productId", "catalogVersion", "requestId", "offerId"));
                boolean sandboxEnabled = sandbox.getIfAvailable() != null;
                String offerId = body.has("offerId") ? text(body, "offerId", ID) : null;
                var order = orders.createOrder(server, role, text(body, "productId", ID),
                        text(body, "catalogVersion", ID), text(body, "requestId", UUID_PATTERN), sandboxEnabled, offerId);
                yield !sandboxEnabled || order.sandboxToken() == null ? Map.of("order", orderBody(order))
                        : Map.of("order", orderBody(order), "sandboxToken", order.sandboxToken());
            }
            case SYNC -> {
                fields(body, Set.of("orderId", "limit", "cursor"));
                String order = body.has("orderId") ? text(body, "orderId", UUID_PATTERN) : null;
                int limit = body.has("limit") ? operationIndex(body, "limit", "COMMERCE_INVALID_REQUEST") : 20;
                String cursor = body.has("cursor") ? text(body, "cursor", ID) : null;
                var data = orders.syncOrders(server, role, order, limit, cursor);
                var result = new LinkedHashMap<String, Object>();
                result.put("orders", data.orders().stream().map(CommerceSocketHandler::orderBody).toList());
                result.put("receipts", data.receipts());
                result.put("totalRecharge", data.totalRecharge());
                if (data.nextCursor() != null) {
                    result.put("nextCursor", data.nextCursor());
                }
                yield result;
            }
            default -> throw rejected("UNKNOWN_MESSAGE");
        };
    }

    /** 公共订单投影只含冻结报价和状态，确认凭证只通过创建单回包交付。 */
    static Map<String, Object> orderBody(CommerceOrders.OrderData order) {
        var values = new LinkedHashMap<String, Object>();
        values.put("orderId", order.orderId());
        values.put("productId", order.productId());
        values.put("category", order.category());
        values.put("catalogVersion", order.catalogVersion());
        values.put("channelScope", order.channelScope());
        values.put("channelSku", order.channelSku());
        values.put("currency", order.currency());
        values.put("priceMinor", order.priceMinor());
        values.put("baseDiamonds", order.baseDiamonds());
        values.put("firstBonusDiamonds", order.firstBonusDiamonds());
        values.put("rechargeCredit", order.rechargeCredit());
        values.put("status", order.status().name());
        values.put("createdAt", order.createdAt());
        if (order.paidAt() != null) {
            values.put("paidAt", order.paidAt());
        }
        if (order.fulfilledAt() != null) {
            values.put("fulfilledAt", order.fulfilledAt());
        }
        return values;
    }
}
