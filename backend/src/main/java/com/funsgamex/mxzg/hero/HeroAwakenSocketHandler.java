/** 觉醒写协议只接收实例、选项下标与可选的钻石报价，实际扣费归服务端。 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.ArrayList;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class HeroAwakenSocketHandler implements GameMessageHandler {
    private final HeroAwakenService service;

    HeroAwakenSocketHandler(HeroAwakenService service) {
        this.service = service;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("hero.awaken.select");
    }

    /** 明确保留 0 号基础属性和首免报价 0。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        fields(body, Set.of("requestId", "heroId", "baseIndex", "specialIndices", "expectedCostDiamonds"));
        var special = body.path("specialIndices");
        if (!special.isArray()) {
            throw rejected(HeroAwakenService.INVALID);
        }
        var indices = new ArrayList<Integer>(2);
        for (var index : special) {
            indices.add(indexOf(index));
        }
        return service.select(context.token(), text(body, "requestId", UUID_PATTERN), text(body, "heroId", UUID_PATTERN),
                indexOf(body.path("baseIndex")), indices, body.has("expectedCostDiamonds")
                        ? operationAmount(body, "expectedCostDiamonds", HeroAwakenService.INVALID) : null);
    }

    private static int indexOf(JsonNode value) {
        if (!value.isIntegralNumber() || !value.canConvertToInt()) {
            throw rejected(HeroAwakenService.INVALID);
        }
        return value.asInt();
    }
}
