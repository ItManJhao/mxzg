/** 本机测试支付的独立协议注册，显式开关与生产禁装条件和验证器一致。 */
package com.funsgamex.mxzg.commerce;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Map;
import java.util.Set;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.commerce.PaymentVerifier.PaymentOutcome;
import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

@Component
@Profile("local & !production")
@ConditionalOnProperty(name = "mxzg.commerce.sandbox.enabled", havingValue = "true")
public final class SandboxPaymentSocketHandler implements GameMessageHandler {
    private final CommerceOrders orders;
    private final SandboxPaymentVerifier verifier;

    public SandboxPaymentSocketHandler(CommerceOrders orders, SandboxPaymentVerifier verifier) {
        this.orders = orders;
        this.verifier = verifier;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("commerce.sandbox.confirm");
    }

    /** 模拟渠道结果仍走正常验证、持久订单和发货流程。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        fields(body, Set.of("orderId", "sandboxToken", "outcome"));
        String orderId = text(body, "orderId", UUID_PATTERN);
        String token = text(body, "sandboxToken", "[A-Za-z0-9_-]{16,128}");
        String input = text(body, "outcome", "SUCCESS|FAILED|CANCELLED");
        PaymentOutcome outcome = input.equals("SUCCESS") ? PaymentOutcome.PAID : PaymentOutcome.valueOf(input);
        var result = orders.applyVerifiedPayment(context.serverId(), context.roleId(), orderId, verifier,
                new SandboxPaymentVerifier.Proof(token, outcome));
        var order = CommerceSocketHandler.orderBody(result);
        return result.receipt() == null ? Map.of("order", order)
                : Map.of("order", order, "receipt", result.receipt());
    }
}
