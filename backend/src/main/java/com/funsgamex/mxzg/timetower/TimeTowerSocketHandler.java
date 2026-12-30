/** 时空魔塔会话入口。仅接收赛季与预期层数，角色、阵容和战斗结果由服务端确定。 */
package com.funsgamex.mxzg.timetower;

import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.protocol.GameProtocol.TimeTowerChallengeRequest;
import com.funsgamex.mxzg.protocol.GameProtocol.TimeTowerRankRequest;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
final class TimeTowerSocketHandler implements GameMessageHandler {
    private static final String WEEK = "[0-9]{4}-[0-9]{2}-[0-9]{2}";
    private final TimeTowerService service;

    TimeTowerSocketHandler(TimeTowerService service) {
        this.service = service;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("timeTower.info", "timeTower.rank", "timeTower.challenge");
    }

    /** 榜单与挑战必须带上海周一日期，挑战额外要求非零关号，避免跨周或连点误打。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String token = context.token();
        var response = switch (protocol) {
            case "timeTower.info" -> {
                fields(body, Set.of());
                yield service.info(token);
            }
            case "timeTower.rank" -> {
                fields(body, Set.of("seasonWeek"));
                yield service.rank(token, TimeTowerRankRequest.newBuilder()
                        .setSeasonWeek(text(body, "seasonWeek", WEEK)).build());
            }
            case "timeTower.challenge" -> {
                fields(body, Set.of("requestId", "expectedSeasonWeek", "expectedMission"));
                yield service.challenge(token, TimeTowerChallengeRequest.newBuilder()
                        .setRequestId(text(body, "requestId", UUID_PATTERN))
                        .setExpectedSeasonWeek(text(body, "expectedSeasonWeek", WEEK))
                        .setExpectedMission(operationIndex(body, "expectedMission", "TIME_TOWER_INVALID")).build());
            }
            default -> throw rejected("PROTOCOL_UNKNOWN");
        };
        return GameProtocolCodec.tree(response);
    }
}
