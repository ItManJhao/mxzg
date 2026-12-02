/**
 * 试炼与试炼商店的 WebSocket 入口，登记请求名并校验请求字段，业务状态和事务由对应服务维护。
 */
package com.funsgamex.mxzg.trial;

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
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class TrialSocketHandler implements GameMessageHandler {
    private final TrialService trial;
    private final TrialShopService trialShop;

    public TrialSocketHandler(TrialService trial, TrialShopService trialShop) {
        this.trial = trial;
        this.trialShop = trialShop;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("trial.state", "trial.act", "trial.assistance", "trial.shop", "trial.shop.buy");
    }

    /** 业务可能更新其他角色，提交后的通知在发起者角色解锁后派发。 */
    @Override
    public boolean deferRoleNotifications(String protocol) {
        return true;
    }

    /** 按请求名分派试炼与商店请求，两者都使用同一个认证身份。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        return switch (protocol) {
            case "trial.shop", "trial.shop.buy" -> trialShopRequest(context, protocol, body);
            case "trial.state", "trial.act", "trial.assistance" -> trialRequest(context, protocol, body);
            default -> throw rejected("TRIAL_REQUEST_INVALID");
        };
    }

    /** 读取同一认证角色的货架或确认当前报价，拒绝客户端传入价格、奖励或角色。 */
    private Object trialShopRequest(GameSocketContext context, String protocol, JsonNode body) {
        if (protocol.equals("trial.shop")) {
            fields(body, Set.of());
            return trialShop.list(context.roleId());
        }
        fields(body, Set.of("requestId", "offerId", "count", "refreshAt"));
        String code = "TRIAL_SHOP_REQUEST_INVALID";
        var buy = new TrialShopService.BuyRequest(text(body, "requestId", UUID_PATTERN),
                operationIndex(body, "offerId", code), operationIndex(body, "count", code),
                operationAmount(body, "refreshAt", code));
        try {
            return trialShop.buy(context.roleId(), buy);
        } catch (PessimisticLockingFailureException | QueryTimeoutException failure) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** 校验试炼动作的专用入参并使用原会话完成查询、挑战与领取。 */
    private Object trialRequest(GameSocketContext context, String protocol, JsonNode body) {
        String code = "TRIAL_REQUEST_INVALID";
        try {
            if (!protocol.equals("trial.act")) {
                fields(body, Set.of());
                return protocol.equals("trial.state")
                        ? trialState(trial.state(context.token())) : trial.assistance(context.token());
            }
            String action = text(body, "action",
                    "selectDifficulty|saveFormation|fight|claim|revive|dispatchAssist|selectAssist|cancelAssist");
            var allowed = new HashSet<>(Set.of("requestId", "expectedVersion", "action", "slots", "heroIds"));
            boolean hasChoice = Set.of("selectDifficulty", "fight", "claim").contains(action);
            boolean savesFormation = action.equals("saveFormation");
            boolean hasTarget = Set.of("dispatchAssist", "selectAssist", "cancelAssist").contains(action);
            if (hasChoice) {
                allowed.add("choice");
            }
            if (savesFormation) {
                allowed.add("formationId");
            }
            if (hasTarget) {
                allowed.add("targetId");
            }
            fields(body, allowed);
            var slots = body.path("slots");
            if (!slots.isArray() || slots.size() > 8) {
                throw rejected(code);
            }
            var lineup = new ArrayList<Lineup.Slot>(slots.size());
            for (var slot : slots) {
                fields(slot, Set.of("position", "heroId"));
                lineup.add(new Lineup.Slot(operationIndex(slot, "position", code),
                        text(slot, "heroId", UUID_PATTERN)));
            }
            var ids = body.path("heroIds");
            if (!ids.isArray() || ids.size() > 6) {
                throw rejected(code);
            }
            var heroIds = new ArrayList<String>(ids.size());
            for (var id : ids) {
                if (!id.isString() || !id.asString().matches(UUID_PATTERN)) {
                    throw rejected(code);
                }
                heroIds.add(id.asString());
            }
            var result = trial.act(context.token(), new TrialService.Command(
                    text(body, "requestId", UUID_PATTERN), operationAmount(body, "expectedVersion", code), action,
                    hasChoice ? operationIndex(body, "choice", code) : 0,
                    savesFormation ? operationIndex(body, "formationId", code) : 0, lineup,
                    hasTarget ? text(body, "targetId", UUID_PATTERN) : null, heroIds));
            var response = new LinkedHashMap<String, Object>();
            response.put("requestId", result.requestId());
            response.put("roleId", result.roleId());
            response.put("assetRevision", result.assetRevision());
            response.put("action", result.action());
            response.put("state", trialState(result.state()));
            if (result.actual() != null) {
                response.put("actual", result.actual());
            }
            return response;
        } catch (PessimisticLockingFailureException | QueryTimeoutException failure) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** 将可空的原生成战报通过描述符写回 Protobuf，不把内部对象属性串给协议层。 */
    private static Map<String, Object> trialState(TrialService.State state) {
        var result = new LinkedHashMap<String, Object>();
        result.put("version", state.version());
        result.put("minimumLevel", state.minimumLevel());
        result.put("resetAtSeconds", state.resetAtSeconds());
        result.put("difficulty", state.difficulty());
        result.put("maxDifficulty", state.maxDifficulty());
        result.put("completedDifficulty", state.completedDifficulty());
        result.put("currentNode", state.currentNode());
        result.put("reviveUsed", state.reviveUsed());
        result.put("reviveLimit", state.reviveLimit());
        if (state.reviveCost() != null) {
            result.put("reviveCost", state.reviveCost());
        }
        result.put("formationId", state.formationId());
        result.put("slots", state.slots());
        result.put("nodes", state.nodes());
        result.put("heroHealth", state.heroHealth());
        result.put("todayRewards", state.todayRewards());
        result.put("difficulties", state.difficulties());
        if (state.battle() != null) {
            var battle = state.battle();
            result.put("battle", Map.of("battleId", battle.battleId(), "node", battle.node(), "won", battle.won(),
                    "replay", GameProtocolCodec.tree(battle.replay())));
        }
        return result;
    }
}
