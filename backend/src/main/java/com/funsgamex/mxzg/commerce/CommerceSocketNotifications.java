/** 发货已提交后，将持久回执投递给同一角色当前连接。 */
package com.funsgamex.mxzg.commerce;

import com.funsgamex.mxzg.network.GameSocketPushGateway;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Mode;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
public final class CommerceSocketNotifications {
    private final ObjectProvider<GameSocketPushGateway> pushes;

    public CommerceSocketNotifications(ObjectProvider<GameSocketPushGateway> pushes) {
        this.pushes = pushes;
    }

    /** 与资产快照共用版本；丢失推送可按单重新同步持久回执。 */
    @TransactionalEventListener
    public void orderFulfilled(CommerceOrders.OrderFulfilled event) {
        var receipt = event.receipt();
        pushes.ifAvailable(gateway -> {
            var notice = receipt.notice();
            if (notice != null && notice.mode() == Mode.SILENT && !notice.items().isEmpty()) {
                gateway.pushAuthenticatedRole(receipt.roleId(), "reward.granted", notice);
            }
            gateway.pushAuthenticatedRole(receipt.roleId(), "commerce.order.fulfilled", receipt);
        });
    }
}
