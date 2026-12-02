/**
 * 接收 VIP 任务领取请求，由服务提交奖励并交付权威回执。
 */
package com.funsgamex.mxzg.vip;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

@Component
public class VipSocketHandler implements GameMessageHandler {
    private final VipService vip;

    public VipSocketHandler(VipService vip) {
        this.vip = vip;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("vip.claim");
    }

    /** 以稳定任务编号领取，快照同步档位，冻结奖励通知也随回包交付以覆盖即时推送缺失。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        fields(body, Set.of("requestId", "taskId"));
        var requestId = text(body, "requestId", UUID_PATTERN);
        var task = body.path("taskId");
        if (!task.isIntegralNumber() || !task.canConvertToInt() || task.asInt() <= 0) {
            throw rejected("VIP_REQUEST_INVALID");
        }
        try {
            var receipt = vip.claim(context.token(), requestId, task.asInt());
            return Map.of("requestId", receipt.requestId(), "roleId", receipt.roleId(),
                    "assetRevision", receipt.assetRevision(), "taskId", receipt.taskId(), "notice", receipt.notice());
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }
}
