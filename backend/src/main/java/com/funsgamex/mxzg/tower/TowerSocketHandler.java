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

    /** 复用爬塔的认证和结算服务。 */
    public TowerSocketHandler(TowerService tower) {
        this.tower = tower;
    }

    /** 摘要和单份回放单独登记，不随进度或奖励回执下发。 */
    @Override
    public Set<String> protocols() {
        return Set.of("tower.state", "tower.formation.save", "tower.challenge", "tower.sweep",
                "tower.milestone.claim", "tower.reports", "tower.report");
    }

    /** 挑战事务已提交，极端回执超限时保留连接供客户端刷新进度，避免重试同一份超限回执。 */
    @Override
    public RuntimeException responseRejected(String protocol, IllegalArgumentException error) {
        if ("tower.challenge".equals(protocol) && error instanceof GameProtocolCodec.FrameTooLargeException) {
            return new SocketRejectedException("TOWER_REPORT_TOO_LARGE", "挑战已结算，战报过大，无法播放", false);
        }
        return error;
    }

    /** 战报查询只接收楼层、槽名和可选编号，当前区服和角色一律由认证会话决定。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        try {
            if (protocol.equals("tower.state")) {
                fields(body, Set.of());
                return tower.current(context.token());
            }
            if (protocol.equals("tower.reports")) {
                fields(body, Set.of("floor"));
                return GameProtocolCodec.tree(tower.reports(context.token(), operationIndex(body, "floor", "TOWER_FLOOR")));
            }
            if (protocol.equals("tower.report")) {
                fields(body, Set.of("floor", "slot", "reportId"));
                return GameProtocolCodec.tree(tower.report(context.token(), operationIndex(body, "floor", "TOWER_FLOOR"),
                        body.path("slot").asString(""), body.has("reportId") ? body.path("reportId").asString("") : null));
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
