/** 英雄殿堂认证协议入口。只接受榜号与膜拜目标原区，奖励及名次取自服务端。 */
package com.funsgamex.mxzg.heropalace;

import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class HeroPalaceSocketHandler implements GameMessageHandler {
    private static final String STATUS = "heroPalace.status";
    private static final String CLAIM = "heroPalace.claim";
    private static final String WORSHIP = "heroPalace.worship";
    private final HeroPalaceService service;

    HeroPalaceSocketHandler(HeroPalaceService service) {
        this.service = service;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(STATUS, CLAIM, WORSHIP);
    }

    /** 限定请求字段，拒绝客户端代指定领奖区服或名次。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        return switch (protocol) {
            case STATUS -> {
                fields(body, Set.of());
                yield service.status(context.token());
            }
            case CLAIM -> {
                fields(body, Set.of("requestId", "palaceType"));
                yield service.claim(context.token(), text(body, "requestId", UUID_PATTERN),
                        operationIndex(body, "palaceType", HeroPalaceService.INVALID));
            }
            case WORSHIP -> {
                fields(body, Set.of("requestId", "originServerId", "palaceType"));
                yield service.worship(context.token(), text(body, "requestId", UUID_PATTERN),
                        text(body, "originServerId", "[a-zA-Z0-9_-]{1,32}"),
                        operationIndex(body, "palaceType", HeroPalaceService.INVALID));
            }
            default -> throw rejected("PROTOCOL_UNKNOWN");
        };
    }
}
