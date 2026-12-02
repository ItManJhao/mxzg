/** 邮件事务提交后通知收件人，排在好友通知之后并按角色去重。 */
package com.funsgamex.mxzg.mail;

import com.funsgamex.mxzg.network.GameSocketPushGateway;
import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
public class MailSocketNotifications {
    private final ObjectProvider<GameSocketPushGateway> pushes;

    public MailSocketNotifications(ObjectProvider<GameSocketPushGateway> pushes) {
        this.pushes = pushes;
    }

    @TransactionalEventListener
    public void mailChanged(MailService.Changed event) {
        pushes.ifAvailable(gateway ->
            gateway.pushRole(event.roleId(), "mail.changed", Map.of(), 40, true));
    }
}
