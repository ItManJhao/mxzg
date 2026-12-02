/** 好友事务提交后通知双方，排在任务通知之后并按角色去重。 */
package com.funsgamex.mxzg.friend;

import com.funsgamex.mxzg.network.GameSocketPushGateway;
import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
public class FriendSocketNotifications {
    private final ObjectProvider<GameSocketPushGateway> pushes;

    public FriendSocketNotifications(ObjectProvider<GameSocketPushGateway> pushes) {
        this.pushes = pushes;
    }

    @TransactionalEventListener
    public void friendChanged(FriendChanged event) {
        pushes.ifAvailable(gateway -> event.roleIds().forEach(roleId ->
            gateway.pushRole(roleId, "friend.changed", Map.of(), 30, true)));
    }
}
