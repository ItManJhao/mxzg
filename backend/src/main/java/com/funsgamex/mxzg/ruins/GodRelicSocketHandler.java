/** 诸神遗迹认证协议。只读取请求号与目标，回执按四种既有消息分别投影。 */
package com.funsgamex.mxzg.ruins;

import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.ruins.GodRelicService.Action;
import com.funsgamex.mxzg.ruins.GodRelicService.Command;
import com.funsgamex.mxzg.ruins.GodRelicService.Receipt;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
final class GodRelicSocketHandler implements GameMessageHandler {
    private final GodRelicService service;

    GodRelicSocketHandler(GodRelicService service) {
        this.service = service;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("ruins.state", "ruins.rank", "ruins.challenge", "ruins.buyCount",
                "ruins.claimStarReward", "ruins.sweep");
    }

    /** 两个查询协议也要求显式空消息，禁止以请求体代传身份或奖励。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (protocol.equals("ruins.state") || protocol.equals("ruins.rank")) {
            fields(body, Set.of());
            return protocol.equals("ruins.state") ? service.state(context.token()) : service.rank(context.token());
        }
        var action = switch (protocol) {
            case "ruins.challenge" -> Action.CHALLENGE;
            case "ruins.buyCount" -> Action.BUY_COUNT;
            case "ruins.claimStarReward" -> Action.CLAIM_STAR_REWARD;
            case "ruins.sweep" -> Action.SWEEP;
            default -> throw rejected("PROTOCOL_UNKNOWN");
        };
        String key = action == Action.CLAIM_STAR_REWARD ? "rewardId" : "missionId";
        fields(body, action == Action.BUY_COUNT ? Set.of("requestId") : Set.of("requestId", key));
        int target = action == Action.BUY_COUNT ? 0 : operationIndex(body, key, "GOD_RELIC_INVALID");
        var command = new Command(action, text(body, "requestId", UUID_PATTERN), target);
        return response(service.execute(context.token(), command));
    }

    /** 只交付本协议声明的字段。双波原始战报按 Protobuf 描述符转换，顺序与战斗一致。 */
    static Map<String, Object> response(Receipt receipt) {
        var result = new LinkedHashMap<String, Object>();
        var command = receipt.command();
        var state = receipt.state();
        result.put("requestId", command.requestId());
        result.put("roleId", state.roleId());
        result.put("assetRevision", state.assetRevision());
        result.put("state", state);
        if (command.action() != Action.BUY_COUNT) {
            result.put("rewards", receipt.rewards());
        }
        if (command.action() != Action.CLAIM_STAR_REWARD) {
            result.put("canChallengeCount", state.canChallengeCount());
        }
        switch (command.action()) {
            case BUY_COUNT -> result.put("buyCount", state.buyCount());
            case CLAIM_STAR_REWARD -> result.put("rewardId", command.targetId());
            case SWEEP -> result.put("missionId", command.targetId());
            case CHALLENGE -> {
                result.put("missionId", command.targetId());
                result.put("won", receipt.won());
                result.put("firstClear", receipt.firstClear());
                result.put("completedTargets", receipt.completedTargets());
                result.put("bestTargets", receipt.bestTargets());
                result.put("battleReports", receipt.battleReports().stream().map(GameProtocolCodec::tree).toList());
            }
        }
        return result;
    }
}
