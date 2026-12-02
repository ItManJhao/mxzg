/** 邮件消息的鉴权角色入口，邮箱状态与持久操作由邮件服务提供。 */
package com.funsgamex.mxzg.mail;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;
import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;

@Component
public class MailSocketHandler implements GameMessageHandler {
    private final MailService mail;

    public MailSocketHandler(MailService mail) {
        this.mail = mail;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("mail.list", "mail.change");
    }

    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        try {
            switch (protocol) {
                case "mail.list" -> {
                    fields(body, Set.of());
                    return mail.list(context.roleId());
                }
                case "mail.change" -> {
                    fields(body, Set.of("requestId", "action", "mailId"));
                    var action = MailService.Action.valueOf(text(body, "action", "OPEN|CLAIM|CLAIM_ALL|DELETE|DELETE_READ"));
                    var id = body.has("mailId") ? text(body, "mailId", UUID_PATTERN) : null;
                    var command = new MailService.Command(text(body, "requestId", UUID_PATTERN), action, id);
                    return mail.change(context.roleId(), command);
                }
                default -> throw rejected("INVALID_MESSAGE");
            }
        } catch (org.springframework.dao.PessimisticLockingFailureException
                | org.springframework.dao.QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "社交数据正忙，请稍后重试", true);
        }
    }
}
