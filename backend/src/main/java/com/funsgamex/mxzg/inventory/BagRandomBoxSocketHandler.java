/** 随机箱的认证长连接入口。接收库存标识和原请求编号，回包只交付实际到账。 */
package com.funsgamex.mxzg.inventory;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import java.util.List;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

@Component
public final class BagRandomBoxSocketHandler implements GameMessageHandler {
    private static final String USE = "bag.randomBox.use";
    private static final String INVALID = "BAG_RANDOM_BOX_INVALID";
    private static final Set<String> REQUEST_FIELDS = Set.of("itemId", "instanceId", "count", "requestId");

    private final BagRandomBoxService boxes;

    /** 公开协议回包使用已入账物品数量和相同的提交后奖励通知。 */
    public record Response(String receiptId, String roleId, RewardFeedbackService.Notice notice,
            List<RewardFeedbackService.Item> rewards) {}

    /** 开奖与持久回执归事务服务。 */
    public BagRandomBoxSocketHandler(BagRandomBoxService boxes) {
        this.boxes = boxes;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(USE);
    }

    /** 识别可选库存标识，转交当前认证角色的请求并映射稳定业务错误。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (!USE.equals(protocol)) {
            throw rejected("UNKNOWN_MESSAGE");
        }
        fields(body, REQUEST_FIELDS);
        if (!body.path("requestId").isString() || (body.has("instanceId") && !body.path("instanceId").isString())) {
            throw rejected(INVALID);
        }
        Integer itemId = body.has("itemId") ? operationIndex(body, "itemId", INVALID) : null;
        String instanceId = body.has("instanceId") ? body.path("instanceId").asString() : null;
        var request = new BagRandomBoxService.Request(itemId, instanceId, operationIndex(body, "count", INVALID),
                body.path("requestId").asString());
        try {
            var receipt = boxes.use(context.token(), request);
            var notice = receipt.notice();
            return new Response(notice.receiptId(), receipt.roleId(), notice, notice.items());
        } catch (BagRandomBoxService.Rejected error) {
            throw new SocketRejectedException(error.code(), error.getMessage(), false);
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BAG_RANDOM_BOX_BUSY", "角色数据正忙，请稍后重试", true);
        }
    }
}
