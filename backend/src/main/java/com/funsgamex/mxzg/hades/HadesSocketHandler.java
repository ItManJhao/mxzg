/** 冥域魔都认证协议。只从连接取得身份，角色及消耗由服务在锁内重验。 */
package com.funsgamex.mxzg.hades;

import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.protocol.GameProtocol.HadesChallengeRequest;
import com.funsgamex.mxzg.protocol.GameProtocol.HadesRankRequest;
import com.funsgamex.mxzg.protocol.GameProtocol.HadesSweepRequest;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
final class HadesSocketHandler implements GameMessageHandler {
    private final HadesService service;

    HadesSocketHandler(HadesService service) {
        this.service = service;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("hades.info", "hades.challenge", "hades.sweep", "hades.rank");
    }

    /** 扫荡预期次数允许零。返回消息按描述符投影，保留冻结战报的所有字段。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String token = context.token();
        var result = switch (protocol) {
            case "hades.info" -> {
                fields(body, Set.of());
                yield service.info(token);
            }
            case "hades.rank" -> {
                fields(body, Set.of("domain"));
                yield service.rank(token, HadesRankRequest.newBuilder()
                        .setDomain(operationIndex(body, "domain", "HADES_INVALID")).build());
            }
            case "hades.challenge" -> {
                fields(body, Set.of("requestId", "domain", "expectedFloor"));
                yield service.challenge(token, HadesChallengeRequest.newBuilder()
                        .setRequestId(text(body, "requestId", UUID_PATTERN))
                        .setDomain(operationIndex(body, "domain", "HADES_INVALID"))
                        .setExpectedFloor(operationIndex(body, "expectedFloor", "HADES_INVALID")).build());
            }
            case "hades.sweep" -> {
                fields(body, Set.of("requestId", "domain", "expectedSweepCount"));
                var count = body.path("expectedSweepCount");
                if (!count.isIntegralNumber() || !count.canConvertToInt()) {
                    throw rejected("HADES_INVALID");
                }
                yield service.sweep(token, HadesSweepRequest.newBuilder()
                        .setRequestId(text(body, "requestId", UUID_PATTERN))
                        .setDomain(operationIndex(body, "domain", "HADES_INVALID"))
                        .setExpectedSweepCount(count.asInt()).build());
            }
            default -> throw rejected("PROTOCOL_UNKNOWN");
        };
        return GameProtocolCodec.tree(result);
    }
}
