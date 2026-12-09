/** 周期限购与每日首充的认证消息入口，资金写入继续经公共订单。 */
package com.funsgamex.mxzg.commerce.packs;

import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.GameSocketPushGateway;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.JsonNode;

@Component
public final class CommercePacksSocketHandler implements GameMessageHandler {
    private static final String DAILY_STATUS = "commerce.dailyPurchase.status";
    private static final String DAILY_CLAIM = "commerce.dailyPurchase.claim";
    private static final String DAILY_CHANGED = "commerce.dailyPurchase.changed";
    private static final String PACKS_STATUS = "commerce.packs.status";
    private static final String PACKS_CLAIM_FREE = "commerce.packs.claimFree";
    private static final String PACKS_CHANGED = "commerce.packs.changed";

    private final CommercePacksService packs;
    private final ObjectProvider<GameSocketPushGateway> pushes;

    public CommercePacksSocketHandler(CommercePacksService packs, ObjectProvider<GameSocketPushGateway> pushes) {
        this.packs = packs;
        this.pushes = pushes;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(DAILY_STATUS, DAILY_CLAIM, PACKS_STATUS, PACKS_CLAIM_FREE);
    }

    /** 交付领奖及状态通知前释放会话请求的角色锁。 */
    @Override
    public boolean deferRoleNotifications(String protocol) {
        return true;
    }

    /** 角色和区服由认证会话确定，客户端仅指定领取档或状态范围。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String serverId = context.serverId();
        String roleId = context.roleId();
        return switch (protocol) {
            case DAILY_STATUS -> {
                fields(body, Set.of());
                accept(context, DAILY_CHANGED);
                yield packs.dailyStatus(serverId, roleId);
            }
            case DAILY_CLAIM -> {
                fields(body, Set.of("tierId", "periodKey", "requestId"));
                int tierId = operationIndex(body, "tierId", "COMMERCE_DAILY_REQUEST_INVALID");
                accept(context, DAILY_CHANGED);
                yield packs.claimDaily(serverId, roleId, tierId,
                        body.path("periodKey").asString(null), body.path("requestId").asString(null));
            }
            case PACKS_STATUS -> {
                fields(body, Set.of("periodType"));
                accept(context, PACKS_CHANGED);
                yield packs.packsStatus(serverId, roleId, body.path("periodType").asString(null));
            }
            case PACKS_CLAIM_FREE -> {
                fields(body, Set.of("periodKey", "requestId"));
                accept(context, PACKS_CHANGED);
                yield packs.claimFree(serverId, roleId,
                        body.path("periodKey").asString(null), body.path("requestId").asString(null));
            }
            default -> throw new IllegalArgumentException("未登记的礼包协议");
        };
    }

    /** 权威日累计和领奖变更随已提交事务投递。 */
    @TransactionalEventListener
    public void dailyChanged(CommercePacksService.DailyChanged event) {
        pushes.ifAvailable(gateway -> gateway.pushAcceptedRoleEvent(event.roleId(), DAILY_CHANGED,
                Map.of("roleId", event.roleId(), "status", event.status())));
    }

    /** 向已查询礼包的当前会话交付已提交的余量和免费状态。 */
    @TransactionalEventListener
    public void packsChanged(CommercePacksService.PacksChanged event) {
        pushes.ifAvailable(gateway -> gateway.pushAcceptedRoleEvent(event.roleId(), PACKS_CHANGED,
                Map.of("roleId", event.roleId(), "status", event.status())));
    }

    private static void accept(GameSocketContext context, String protocol) {
        context.pushes().acceptAuthenticatedEvent(context.roleId(), context.connectionId(), protocol);
    }
}
