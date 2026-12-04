/** 验单适配器契约。交易服务交付服务端冻结的报价，只接受适配器核实的结果。 */
package com.funsgamex.mxzg.commerce;

@FunctionalInterface
public interface PaymentVerifier {
    /** 验证支付凭证，可访问渠道服务，调用时未持有订单或角色行锁。 */
    VerifiedPayment verify(ExpectedOrder expected, PaymentProof proof);

    /** 渠道定义的凭证形态，由对应验证适配器读取。 */
    interface PaymentProof {}

    enum PaymentOutcome { PAID, FAILED, CANCELLED }

    /** 服务端冻结的订单身份、计价和沙盒凭证。 */
    record ExpectedOrder(String orderId, String serverId, String roleId, String channelScope, String channelSku,
                         String currency, long priceMinor, String sandboxToken) {
        @Override
        public String toString() {
            return "ExpectedOrder[orderId=" + orderId + "]";
        }
    }

    /** 成功结果须有稳定且在渠道内唯一的引用，价格单位与订单所在币种一致。 */
    record VerifiedPayment(String orderId, String channelScope, String channelSku, String currency,
                           long priceMinor, PaymentOutcome outcome, String providerPaymentRef) {
        @Override
        public String toString() {
            return "VerifiedPayment[orderId=" + orderId + ", outcome=" + outcome + "]";
        }
    }
}
