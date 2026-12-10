/** 邮件消息的鉴权角色入口，邮箱状态与持久操作由邮件服务提供。 */
package com.funsgamex.mxzg.mail;

import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryService;
import com.funsgamex.mxzg.commerce.fund.FundService;
import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.privilege.GodEquipmentPrivilegeService;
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
    private final GodEquipmentPrivilegeService godEquipment;
    private final FundService funds;
    private final AdventureDiaryService adventureDiary;

    /** 补信入口保留在协议编排层，信箱服务不依赖发信方。 */
    public MailSocketHandler(MailService mail, GodEquipmentPrivilegeService godEquipment, FundService funds,
                             AdventureDiaryService adventureDiary) {
        this.mail = mail;
        this.godEquipment = godEquipment;
        this.funds = funds;
        this.adventureDiary = adventureDiary;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("mail.list", "mail.change");
    }

    @Override
    public boolean deferRoleNotifications(String protocol) {
        return true;
    }

    /** 邮件删除提交后，补信在角色锁外独立重试。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        try {
            switch (protocol) {
                case "mail.list" -> {
                    fields(body, Set.of());
                    retrySettlement(context);
                    return mail.list(context.roleId());
                }
                case "mail.change" -> {
                    fields(body, Set.of("requestId", "action", "mailId"));
                    var action = MailService.Action.valueOf(text(body, "action", "OPEN|CLAIM|CLAIM_ALL|DELETE|DELETE_READ"));
                    var id = body.has("mailId") ? text(body, "mailId", UUID_PATTERN) : null;
                    var command = new MailService.Command(text(body, "requestId", UUID_PATTERN), action, id);
                    var receipt = mail.change(context.roleId(), command);
                    if (action == MailService.Action.DELETE || action == MailService.Action.DELETE_READ) {
                        // 删除事务已提交并释放角色锁。补信成功时沿用 mail.changed 刷新信箱。
                        retrySettlement(context);
                    }
                    return receipt;
                }
                default -> throw rejected("INVALID_MESSAGE");
            }
        } catch (org.springframework.dao.PessimisticLockingFailureException
                | org.springframework.dao.QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "社交数据正忙，请稍后重试", true);
        }
    }

    /** 基金与日记在角色锁外重试，由提交后的 mail.changed 刷新列表。 */
    private void retrySettlement(GameSocketContext context) {
        godEquipment.retrySettlement(context.serverId(), context.roleId());
        context.afterRoleUnlock(() -> {
            funds.retrySettlement(context.serverId(), context.roleId());
            adventureDiary.retrySettlement(context.serverId(), context.roleId());
        });
    }
}
