/**
 * 梦境的 WebSocket 入口，登记请求名并校验请求字段，业务状态和事务由对应服务维护。
 */
package com.funsgamex.mxzg.dreamland;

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
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class DreamlandSocketHandler implements GameMessageHandler {
    private final DreamlandService dreamland;
    private final DreamlandRankService dreamlandRank;

    public DreamlandSocketHandler(DreamlandService dreamland, DreamlandRankService dreamlandRank) {
        this.dreamland = dreamland;
        this.dreamlandRank = dreamlandRank;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("dreamland.state", "dreamland.act", "dreamland.assistance", "dreamland.ranking",
                "dreamland.formation.power");
    }

    /** 业务可能更新其他角色，提交后的通知在发起者角色解锁后派发。 */
    @Override
    public boolean deferRoleNotifications(String protocol) {
        return true;
    }

    /** 查询或变更当前角色的梦境。校验操作专属字段，服务器计算楼层、阵容和奖品。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String code = "DREAMLAND_REQUEST_INVALID";
        try {
            if (protocol.equals("dreamland.formation.power")) {
                fields(body, Set.of("requestId", "expectedVersion", "formationId", "slots"));
                return dreamland.previewFormationPower(context.token(),
                        text(body, "requestId", UUID_PATTERN), operationAmount(body, "expectedVersion", code),
                        operationIndex(body, "formationId", code), dreamlandFormationSlots(body.path("slots")));
            }
            if (!protocol.equals("dreamland.act")) {
                fields(body, Set.of());
                Object state = switch (protocol) {
                    case "dreamland.state" -> dreamlandState(dreamland.state(context.token()));
                    case "dreamland.assistance" -> dreamland.assistance(context.token());
                    case "dreamland.ranking" -> dreamlandRank.ranking(context.token());
                    default -> throw rejected(code);
                };
                return state;
            }
            String action = text(body, "action",
                "START|SELECT_BUFF|NEXT|END|CLAIM|SAVE_FORMATION|DISPATCH_ASSIST|SELECT_ASSIST|CLEAR_ASSIST");
            var allowed = switch (action) {
                case "SELECT_BUFF", "CLAIM" -> Set.of("requestId", "expectedVersion", "action", "choice", "slots");
                case "SAVE_FORMATION" -> Set.of("requestId", "expectedVersion", "action", "formationId", "slots");
                case "DISPATCH_ASSIST", "SELECT_ASSIST" -> Set.of("requestId", "expectedVersion", "action", "targetId", "slots");
                default -> Set.of("requestId", "expectedVersion", "action", "slots");
            };
            fields(body, allowed);
            boolean savesFormation = action.equals("SAVE_FORMATION");
            var lineup = dreamlandFormationSlots(body.path("slots"));
            if (!savesFormation && !lineup.isEmpty()) {
                throw rejected(code);
            }
            var result = dreamland.act(context.token(), new DreamlandService.Command(
                text(body, "requestId", UUID_PATTERN), operationAmount(body, "expectedVersion", code), action,
                allowed.contains("choice") ? operationIndex(body, "choice", code) : 0,
                savesFormation ? operationIndex(body, "formationId", code) : 0, lineup,
                allowed.contains("targetId") ? text(body, "targetId", UUID_PATTERN) : null));
            var response = new LinkedHashMap<String, Object>();
            response.put("requestId", result.requestId());
            response.put("roleId", result.roleId());
            response.put("assetRevision", result.assetRevision());
            response.put("action", result.action());
            response.put("state", dreamlandState(result.state()));
            if (result.actual() != null) {
                response.put("actual", result.actual());
            }
            return response;
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** 只解析梦境允许的普通站位；具体阵型和可选英雄归梦境领域校验。 */
    private static List<Lineup.Slot> dreamlandFormationSlots(JsonNode slots) {
        String code = "DREAMLAND_REQUEST_INVALID";
        if (!slots.isArray() || slots.size() > 8) {
            throw rejected(code);
        }
        var lineup = new ArrayList<Lineup.Slot>(slots.size());
        for (JsonNode slot : slots) {
            fields(slot, Set.of("position", "heroId"));
            lineup.add(new Lineup.Slot(operationIndex(slot, "position", code), text(slot, "heroId", UUID_PATTERN)));
        }
        return lineup;
    }

    /** 梦境战报使用协议描述符转换，避免把 Protobuf 内部字段写入网络回包。 */
    private static Map<String, Object> dreamlandState(DreamlandService.State state) {
        var result = new LinkedHashMap<String, Object>();
        result.put("version", state.version());
        result.put("minimumLevel", state.minimumLevel());
        result.put("maxFloor", state.maxFloor());
        result.put("startFloor", state.startFloor());
        result.put("currentFloor", state.currentFloor());
        result.put("highestFloor", state.highestFloor());
        result.put("todayHighestFloor", state.todayHighestFloor());
        result.put("todayRewardFloor", state.todayRewardFloor());
        result.put("challengeCount", state.challengeCount());
        result.put("phase", state.phase().name());
        result.put("deadlineSeconds", state.deadlineSeconds());
        result.put("resetAtSeconds", state.resetAtSeconds());
        result.put("activeBuffId", state.activeBuffId());
        result.put("buffs", state.buffs());
        result.put("slots", state.slots());
        result.put("formationId", state.formationId());
        result.put("pendingRewards", state.pendingRewards());
        result.put("milestones", state.milestones());
        if (state.assistance() != null) {
            result.put("assistance", state.assistance());
        }
        if (state.battle() != null) {
            var battle = state.battle();
            result.put("battle", Map.of(
                "battleId", battle.battleId(), "floor", battle.floor(), "won", battle.won(),
                "replay", GameProtocolCodec.tree(battle.replay())));
        }
        return result;
    }
}
