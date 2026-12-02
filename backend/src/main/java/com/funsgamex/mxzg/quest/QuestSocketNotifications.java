/** 任务事务提交后通知相关角色，排在公会通知之后，保留各次任务完成批次。 */
package com.funsgamex.mxzg.quest;

import com.funsgamex.mxzg.network.GameSocketPushGateway;
import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.context.event.EventListener;

@Component
public class QuestSocketNotifications {
    private final ObjectProvider<GameSocketPushGateway> pushes;

    public QuestSocketNotifications(ObjectProvider<GameSocketPushGateway> pushes) {
        this.pushes = pushes;
    }

    @EventListener
    public void questChanged(QuestChanged event) {
        pushes.ifAvailable(gateway -> gateway.pushRole(event.roleId(), "quest.changed",
            Map.of("completed", event.completed()), 20, false));
    }
}
