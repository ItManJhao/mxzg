/** 召唤祈愿只使用认证角色，客户端只提交请求编号和元素。 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class HeroPrayerSocketHandler implements GameMessageHandler {
    private static final String STATUS = "hero.prayer.status";
    private static final String DRAW = "hero.prayer.draw";
    private final HeroPrayerService service;

    HeroPrayerSocketHandler(HeroPrayerService service) {
        this.service = service;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(STATUS, DRAW);
    }

    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (STATUS.equals(protocol)) {
            fields(body, Set.of());
            return service.status(context.token(), context.roleId());
        }
        if (!DRAW.equals(protocol)) {
            throw rejected("PROTOCOL_UNKNOWN");
        }
        fields(body, Set.of("requestId", "element"));
        var element = body.path("element");
        if (!element.isIntegralNumber() || !element.canConvertToInt()) {
            throw rejected("INVALID_MESSAGE");
        }
        return service.draw(context.token(), context.roleId(), text(body, "requestId", UUID_PATTERN), element.asInt());
    }
}
