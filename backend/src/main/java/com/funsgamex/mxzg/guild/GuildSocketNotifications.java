/** 公会事务提交后通知相关在线角色，排在资产快照之后并按角色去重。 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.network.GameSocketPushGateway;
import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
public class GuildSocketNotifications {
    private final ObjectProvider<GameSocketPushGateway> pushes;

    public GuildSocketNotifications(ObjectProvider<GameSocketPushGateway> pushes) {
        this.pushes = pushes;
    }

    @TransactionalEventListener
    public void guildChanged(GuildChanged event) {
        pushes.ifAvailable(gateway -> event.roleIds().forEach(roleId ->
            gateway.pushRole(roleId, "guild.updated", Map.of(), 10, true)));
    }
}
