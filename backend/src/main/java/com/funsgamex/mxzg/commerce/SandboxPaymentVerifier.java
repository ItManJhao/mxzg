/** 用服务器下单时生成的凭证验证本机沙盒结果，生产环境不装配。 */
package com.funsgamex.mxzg.commerce;

import com.funsgamex.mxzg.time.GameClock;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

@Component
@Profile("local & !production")
@ConditionalOnProperty(name = "mxzg.commerce.sandbox.enabled", havingValue = "true")
public final class SandboxPaymentVerifier implements PaymentVerifier {
    record Proof(String token, PaymentOutcome outcome) implements PaymentProof {
        @Override
        public String toString() {
            return "SandboxProof[outcome=" + outcome + "]";
        }
    }

    private final GameClock clock;

    public SandboxPaymentVerifier(GameClock clock) {
        this.clock = clock;
    }

    /** 只认冻结的沙盒订单与其私有凭证；支付引用按本单稳定复现。 */
    @Override
    public VerifiedPayment verify(ExpectedOrder order, PaymentProof input) {
        if (!(input instanceof Proof proof) || !CommerceCatalog.SANDBOX_CHANNEL.equals(order.channelScope()) || order.sandboxToken() == null
                || proof.token() == null || proof.outcome() == null
                || !MessageDigest.isEqual(order.sandboxToken().getBytes(StandardCharsets.UTF_8),
                        proof.token().getBytes(StandardCharsets.UTF_8))) {
            throw new CommerceOrders.Rejected("COMMERCE_PAYMENT_INVALID", "沙盒订单凭证无效");
        }
        String reference = proof.outcome() == PaymentOutcome.PAID ? "sandbox:" + order.orderId() : null;
        return new VerifiedPayment(order.orderId(), order.channelScope(), order.channelSku(),
                order.currency(), order.priceMinor(), proof.outcome(), reference, reference == null ? 0 : clock.millis());
    }
}
