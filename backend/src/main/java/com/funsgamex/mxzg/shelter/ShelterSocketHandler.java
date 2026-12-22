/** 月神庇护所认证通道。命令按协议提取，提交后只向当前已订阅角色推送公开快照。 */
package com.funsgamex.mxzg.shelter;

import static com.funsgamex.mxzg.network.SocketFieldUtils.*;
import static com.funsgamex.mxzg.shelter.ShelterService.INVALID;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.GameSocketPushGateway;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.shelter.ShelterService.Operation;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Component
final class ShelterSocketHandler implements GameMessageHandler {
    private static final String CHANGED = "shelter.changed";
    private static final Map<String, Operation> OPERATIONS = Map.of(
            "shelter.lockTeam", Operation.LOCK_TEAM, "shelter.challenge", Operation.CHALLENGE,
            "shelter.flipGrid", Operation.FLIP_GRID, "shelter.collectGrid", Operation.COLLECT_GRID,
            "shelter.nextFloor", Operation.NEXT_FLOOR, "shelter.useItem", Operation.USE_ITEM,
            "shelter.claimKillReward", Operation.CLAIM_KILL_REWARD, "shelter.shopBuy", Operation.SHOP_BUY);
    private final ShelterService shelter;
    private final ObjectProvider<GameSocketPushGateway> pushes;
    private final ObjectMapper mapper;

    ShelterSocketHandler(ShelterService shelter, ObjectProvider<GameSocketPushGateway> pushes, ObjectMapper mapper) {
        this.shelter = shelter;
        this.pushes = pushes;
        this.mapper = mapper;
    }

    @Override
    public Set<String> protocols() {
        var names = new HashSet<>(OPERATIONS.keySet());
        names.add("shelter.state");
        names.add("shelter.rank");
        return Set.copyOf(names);
    }

    /** 榜单不会初始化个人玩法。挑战原始战报按生成描述符回填，避免序列化引擎内部对象。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (protocol.equals("shelter.rank")) {
            fields(body, Set.of());
            return shelter.rank(context.token());
        }
        context.pushes().acceptAuthenticatedEvent(context.roleId(), context.connectionId(), CHANGED);
        if (protocol.equals("shelter.state")) {
            fields(body, Set.of());
            return shelter.state(context.token());
        }
        var receipt = shelter.execute(context.token(), command(protocol, body));
        if (receipt.battleReport() == null) {
            return receipt;
        }
        ObjectNode response = mapper.valueToTree(receipt);
        response.set("battleReport", GameProtocolCodec.tree(receipt.battleReport()));
        return response;
    }

    /** 仅信任本协议允许的字段，明确区分缺少目标与合法的跳过标记 false。 */
    static ShelterService.Command command(String protocol, JsonNode body) {
        var op = OPERATIONS.get(protocol);
        if (op == null) {
            throw rejected("PROTOCOL_UNKNOWN");
        }
        var allowed = new HashSet<>(Set.of("requestId", "expectedRoundId", "expectedFloor"));
        allowed.addAll(switch (op) {
            case LOCK_TEAM -> Set.of("heroIds");
            case CHALLENGE -> Set.of("heroSlot", "bossIndex", "skipReplay");
            case FLIP_GRID, COLLECT_GRID -> Set.of("gridX", "gridY");
            case NEXT_FLOOR -> Set.<String>of();
            case USE_ITEM -> Set.of("itemId", "heroSlot", "bossIndex");
            case CLAIM_KILL_REWARD -> Set.of("kills");
            case SHOP_BUY -> Set.of("shopIndex");
        });
        fields(body, allowed);
        List<String> ids = new ArrayList<>();
        if (op == Operation.LOCK_TEAM) {
            var team = body.path("heroIds");
            if (!team.isArray() || team.size() > 6) {
                throw rejected(INVALID);
            }
            for (var id : team) {
                if (!id.isString() || !RewardReceiptPayloads.validId(id.asString())) {
                    throw rejected(INVALID);
                }
                ids.add(id.asString());
            }
        }
        if (op == Operation.CHALLENGE && !body.path("skipReplay").isBoolean()) {
            throw rejected(INVALID);
        }
        return new ShelterService.Command(text(body, "requestId", UUID_PATTERN),
                operationAmount(body, "expectedRoundId", INVALID), operationIndex(body, "expectedFloor", INVALID),
                op, ids, index(body, "heroSlot"), index(body, "bossIndex"), body.path("skipReplay").asBoolean(false),
                index(body, "gridX"), index(body, "gridY"), index(body, "itemId"), index(body, "kills"),
                index(body, "shopIndex"));
    }

    private static int index(JsonNode body, String name) {
        return body.has(name) ? operationIndex(body, name, INVALID) : 0;
    }

    /** 事务回滚及幂等命中均不会产生新事件。 */
    @TransactionalEventListener
    public void changed(ShelterState state) {
        pushes.ifAvailable(gateway -> gateway.pushAcceptedRoleEvent(state.roleId(), CHANGED, state));
    }
}
