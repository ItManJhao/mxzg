/** 星盘只接收原始选点参数，扣费、随机抽取与重置返还均由服务端决定。 */
package com.funsgamex.mxzg.astrolabe;

import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class HeroAstrolabeSocketHandler implements GameMessageHandler {
    private static final String STATUS = "astrolabe.status";
    private static final String DRAW = "astrolabe.drawElement";
    private static final String ACTIVATE = "astrolabe.activate";
    private static final String LIGHT = "astrolabe.light";
    private static final String RESET = "astrolabe.reset";

    private final HeroAstrolabeService service;

    HeroAstrolabeSocketHandler(HeroAstrolabeService service) {
        this.service = service;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(STATUS, DRAW, ACTIVATE, LIGHT, RESET);
    }

    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (STATUS.equals(protocol)) {
            fields(body, Set.of());
            return service.status(context.token());
        }
        fields(body, LIGHT.equals(protocol) ? Set.of("requestId", "nodeIndex", "skillId") : Set.of("requestId"));
        String id = text(body, "requestId", UUID_PATTERN);
        return switch (protocol) {
            case DRAW -> service.drawElement(context.token(), id);
            case ACTIVATE -> service.activate(context.token(), id);
            case LIGHT -> service.light(context.token(), id, parameter(body, "nodeIndex"), parameter(body, "skillId"));
            case RESET -> service.reset(context.token(), id);
            default -> throw rejected("PROTOCOL_UNKNOWN");
        };
    }

    /** 保留 uint32 在 Java 中的全部 32 位。重复请求先比原参数，再由业务层拒绝越界值。 */
    private int parameter(JsonNode body, String key) {
        var value = body.path(key);
        if (!value.isIntegralNumber() || !value.canConvertToInt()) {
            throw rejected(HeroAstrolabeService.INVALID);
        }
        return value.asInt();
    }
}
