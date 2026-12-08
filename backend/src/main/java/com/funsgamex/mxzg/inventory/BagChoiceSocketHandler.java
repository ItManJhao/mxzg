/** 自选箱兑换的认证 WebSocket 入口。只接收消耗物品、数量、选项编号和原请求键。 */
package com.funsgamex.mxzg.inventory;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

@Component
public final class BagChoiceSocketHandler implements GameMessageHandler {
    private static final String USE = "bag.choice.use";
    private static final Set<String> REQUEST_FIELDS = Set.of("itemId", "quantity", "optionIndex", "requestId");

    private final BagChoiceService choices;

    /** 兑换存储和幂等处理由事务服务统一负责。 */
    public BagChoiceSocketHandler(BagChoiceService choices) {
        this.choices = choices;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(USE);
    }

    /** 明确解析协议参数，只对已经鉴权的当前角色触发事务。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (!USE.equals(protocol)) {
            throw rejected("UNKNOWN_MESSAGE");
        }
        fields(body, REQUEST_FIELDS);
        if (!body.path("requestId").isString()) {
            throw rejected("BAG_CHOICE_INVALID");
        }
        var request = new BagChoiceService.Request(integer(body, "itemId"), integer(body, "quantity"),
                integer(body, "optionIndex"), body.path("requestId").asString());
        try {
            return choices.redeem(context.token(), request);
        } catch (BagChoiceService.Rejected error) {
            throw new SocketRejectedException(error.code(), error.getMessage(), false);
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BAG_CHOICE_BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** 只接受能表示为服务端整数的本协议字段，业务范围在锁内按原回执判断。 */
    private static int integer(JsonNode body, String field) {
        var value = body.path(field);
        if (!value.isIntegralNumber() || !value.canConvertToInt()) {
            throw rejected("BAG_CHOICE_INVALID");
        }
        return value.asInt();
    }
}
