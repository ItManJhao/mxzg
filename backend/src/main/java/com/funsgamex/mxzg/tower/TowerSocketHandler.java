/**
 * 幻境之塔的 WebSocket 入口，登记请求名并校验请求字段，业务状态和事务由对应服务维护。
 */
package com.funsgamex.mxzg.tower;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class TowerSocketHandler implements GameMessageHandler {
    private final TowerService tower;

    public TowerSocketHandler(TowerService tower) {
        this.tower = tower;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("tower.state", "tower.formation.save", "tower.challenge", "tower.sweep",
                "tower.milestone.claim");
    }

    /** 爬塔仅接收格位、目标层或里程碑及确认报价，所有实际挑战与发奖由角色事务完成。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        try {
            if (protocol.equals("tower.state")) {
                fields(body, Set.of());
                return tower.current(context.token());
            }
            if (protocol.equals("tower.formation.save")) {
                fields(body, Set.of("expectedVersion", "formationId", "slots"));
                var slots = body.path("slots");
                if (!slots.isArray() || slots.size() > 9) {
                    throw rejected("TOWER_REQUEST_INVALID");
                }
                var lineup = new ArrayList<Lineup.Slot>();
                for (JsonNode slot : slots) {
                    fields(slot, Set.of("position", "heroId"));
                    lineup.add(new Lineup.Slot(operationIndex(slot, "position", "TOWER_REQUEST_INVALID"),
                        text(slot, "heroId", UUID_PATTERN)));
                }
                return tower.saveFormation(context.token(),
                    operationAmount(body, "expectedVersion", "TOWER_REQUEST_INVALID"),
                    operationIndex(body, "formationId", "TOWER_REQUEST_INVALID"), lineup);
            }
            var result = switch (protocol) {
                case "tower.challenge" -> {
                    fields(body, Set.of("requestId", "floor"));
                    yield tower.challenge(context.token(), text(body, "requestId", UUID_PATTERN),
                        operationIndex(body, "floor", "TOWER_REQUEST_INVALID"));
                }
                case "tower.sweep" -> {
                    fields(body, Set.of("requestId", "floor", "maxDiamonds"));
                    yield tower.sweep(context.token(), text(body, "requestId", UUID_PATTERN),
                        operationIndex(body, "floor", "TOWER_REQUEST_INVALID"),
                        operationAmount(body, "maxDiamonds", "TOWER_REQUEST_INVALID"));
                }
                case "tower.milestone.claim" -> {
                    fields(body, Set.of("requestId", "milestoneId"));
                    yield tower.claimMilestone(context.token(), text(body, "requestId", UUID_PATTERN),
                        operationIndex(body, "milestoneId", "TOWER_REQUEST_INVALID"));
                }
                default -> throw rejected("TOWER_REQUEST_INVALID");
            };
            var response = new LinkedHashMap<String, Object>();
            response.put("requestId", result.requestId());
            response.put("roleId", result.roleId());
            response.put("assetRevision", result.assetRevision());
            response.put("action", result.action().name());
            response.put("floor", result.floor());
            response.put("won", result.won());
            response.put("state", result.state());
            if (result.replay() != null) {
                response.put("replay", GameProtocolCodec.tree(result.replay()));
            }
            if (result.actual() != null) {
                response.put("actual", result.actual());
            }
            return response;
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }
}
