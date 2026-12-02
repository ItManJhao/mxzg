/** 聊天事务提交后广播空载荷，消息内容由每个收件人单独鉴权拉取。 */
package com.funsgamex.mxzg.chat;

import com.funsgamex.mxzg.network.GameSocketPushGateway;
import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
public class ChatSocketNotifications {
    private final ObjectProvider<GameSocketPushGateway> pushes;

    public ChatSocketNotifications(ObjectProvider<GameSocketPushGateway> pushes) {
        this.pushes = pushes;
    }

    @TransactionalEventListener
    public void chatChanged(ChatChanged event) {
        pushes.ifAvailable(gateway ->
            gateway.broadcast(event.roleIds(), event.serverIds(), "chat.changed", Map.of()));
    }
}
