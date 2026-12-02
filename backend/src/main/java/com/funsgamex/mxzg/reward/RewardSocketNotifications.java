/** 向仍持有效会话的现行连接即时交付发奖通知，资产版本与快照由资产通道交付。 */
package com.funsgamex.mxzg.reward;

import com.funsgamex.mxzg.network.GameSocketPushGateway;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.context.event.EventListener;

@Component
public class RewardSocketNotifications {
    private final ObjectProvider<GameSocketPushGateway> pushes;

    public RewardSocketNotifications(ObjectProvider<GameSocketPushGateway> pushes) {
        this.pushes = pushes;
    }

    @EventListener
    public void rewardGranted(RewardFeedbackService.Committed event) {
        var notice = event.notice();
        pushes.ifAvailable(gateway -> gateway.pushAuthenticatedRole(notice.roleId(), "reward.granted", notice));
    }
}
