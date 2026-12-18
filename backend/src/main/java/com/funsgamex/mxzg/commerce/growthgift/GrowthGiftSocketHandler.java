/** 充值特权壳成长礼包的三个认证入口。客户端只指定钻购档位，日奖档位由服务端确定。 */
package com.funsgamex.mxzg.commerce.growthgift;

import static com.funsgamex.mxzg.commerce.growthgift.GrowthGiftService.INVALID_REQUEST;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class GrowthGiftSocketHandler implements GameMessageHandler {
    private static final String STATUS = "growthGift.status";
    private static final String BUY = "growthGift.buy";
    private static final String DAILY_CLAIM = "growthGift.dailyClaim";
    private final GrowthGiftService service;

    GrowthGiftSocketHandler(GrowthGiftService service) {
        this.service = service;
    }

    /** 向会话内核登记成长礼包协议。 */
    @Override
    public Set<String> protocols() {
        return Set.of(STATUS, BUY, DAILY_CLAIM);
    }

    /** 仅允许协议约定的输入字段，金额和自然日不接受客户端覆盖。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        return switch (protocol) {
            case STATUS -> {
                fields(body, Set.of());
                yield service.status(context.token());
            }
            case BUY -> {
                fields(body, Set.of("requestId", "tierId"));
                yield service.buy(context.token(), requestId(body), operationIndex(body, "tierId", INVALID_REQUEST));
            }
            case DAILY_CLAIM -> {
                fields(body, Set.of("requestId"));
                yield service.dailyClaim(context.token(), requestId(body));
            }
            default -> throw rejected("PROTOCOL_UNKNOWN");
        };
    }

    private static String requestId(JsonNode body) {
        var id = body.path("requestId");
        if (!id.isString()) {
            throw rejected(INVALID_REQUEST);
        }
        return id.asString();
    }
}
