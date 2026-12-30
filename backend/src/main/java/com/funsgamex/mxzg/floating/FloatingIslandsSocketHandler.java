/** 浮空岛会话入口。区服和角色均从认证令牌取得，不接受客户端指定攻击阵容或伤害。 */
package com.funsgamex.mxzg.floating;

import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.protocol.GameProtocol.FloatingIslandsBuyCountRequest;
import com.funsgamex.mxzg.protocol.GameProtocol.FloatingIslandsChallengeRequest;
import com.funsgamex.mxzg.protocol.GameProtocol.FloatingIslandsRankRequest;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
final class FloatingIslandsSocketHandler implements GameMessageHandler {
    private static final String DAY = "[0-9]{4}-[0-9]{2}-[0-9]{2}";
    private final FloatingIslandsService service;

    FloatingIslandsSocketHandler(FloatingIslandsService service) {
        this.service = service;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("floating.info", "floating.rank", "floating.challenge", "floating.buyCount");
    }

    /** 排行可不指定场次，购次必须明确提交已购次数，包括首次的零。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String token = context.token();
        var response = switch (protocol) {
            case "floating.info" -> {
                fields(body, Set.of());
                yield service.info(token);
            }
            case "floating.rank" -> {
                fields(body, Set.of("sessionDay"));
                var request = FloatingIslandsRankRequest.newBuilder();
                if (body.has("sessionDay")) {
                    request.setSessionDay(text(body, "sessionDay", DAY));
                }
                yield service.rank(token, request.build());
            }
            case "floating.challenge" -> {
                fields(body, Set.of("requestId", "expectedSessionDay"));
                yield service.challenge(token, FloatingIslandsChallengeRequest.newBuilder()
                        .setRequestId(text(body, "requestId", UUID_PATTERN))
                        .setExpectedSessionDay(text(body, "expectedSessionDay", DAY)).build());
            }
            case "floating.buyCount" -> {
                fields(body, Set.of("requestId", "expectedSessionDay", "expectedBoughtCount", "expectedPrice"));
                var count = body.path("expectedBoughtCount");
                if (!count.isIntegralNumber() || !count.canConvertToInt() || count.asInt() < 0) {
                    throw rejected("FLOATING_INVALID");
                }
                yield service.buyCount(token, FloatingIslandsBuyCountRequest.newBuilder()
                        .setRequestId(text(body, "requestId", UUID_PATTERN))
                        .setExpectedSessionDay(text(body, "expectedSessionDay", DAY))
                        .setExpectedBoughtCount(count.asInt())
                        .setExpectedPrice(operationIndex(body, "expectedPrice", "FLOATING_INVALID")).build());
            }
            default -> throw rejected("PROTOCOL_UNKNOWN");
        };
        return GameProtocolCodec.tree(response);
    }
}
