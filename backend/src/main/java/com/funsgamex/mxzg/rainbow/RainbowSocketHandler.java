/**
 * 彩虹圣殿的 WebSocket 入口，登记请求名并校验请求字段，业务状态和事务由对应服务维护。
 */
package com.funsgamex.mxzg.rainbow;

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
import java.util.Map;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class RainbowSocketHandler implements GameMessageHandler {
    private final RainbowService rainbow;
    private final RainbowCombat rainbowCombat;

    public RainbowSocketHandler(RainbowService rainbow, RainbowCombat rainbowCombat) {
        this.rainbow = rainbow;
        this.rainbowCombat = rainbowCombat;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("rainbow.state", "rainbow.lineup.save", "rainbow.challenge", "rainbow.history",
                "rainbow.replay");
    }

    /** 业务可能更新其他角色，提交后的通知在发起者角色解锁后派发。 */
    @Override
    public boolean deferRoleNotifications(String protocol) {
        return true;
    }

    /** 校验彩虹圣殿协议字段并调用已鉴权事务；战报以现有 Protobuf 结构编码。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String invalid = "RAINBOW_REQUEST_INVALID";
        try {
            return switch (protocol) {
                case "rainbow.state" -> {
                    fields(body, Set.of());
                    yield rainbow.state(context.token());
                }
                case "rainbow.lineup.save" -> {
                    fields(body, Set.of("requestId", "expectedVersion", "formationId", "slots"));
                    var slots = body.path("slots");
                    if (!slots.isArray() || slots.size() > 9) {
                        throw rejected(invalid);
                    }
                    var lineup = new ArrayList<Lineup.Slot>();
                    for (JsonNode slot : slots) {
                        fields(slot, Set.of("position", "heroId"));
                        lineup.add(new Lineup.Slot(operationIndex(slot, "position", invalid),
                                text(slot, "heroId", UUID_PATTERN)));
                    }
                    yield rainbowCombat.saveFormation(context.token(),
                            text(body, "requestId", UUID_PATTERN), operationAmount(body, "expectedVersion", invalid),
                            operationIndex(body, "formationId", invalid), lineup);
                }
                case "rainbow.challenge" -> {
                    fields(body, Set.of("requestId", "seatId", "evolution", "expectedLineupVersion"));
                    var outcome = rainbow.challenge(context.token(), text(body, "requestId", UUID_PATTERN),
                            operationIndex(body, "seatId", invalid), operationIndex(body, "evolution", invalid),
                            operationAmount(body, "expectedLineupVersion", invalid));
                    yield Map.of("requestId", outcome.requestId(), "state", outcome.state(),
                            "battleId", outcome.battleId(), "replay", GameProtocolCodec.tree(outcome.replay()),
                            "won", outcome.won(), "seatId", outcome.seatId(), "evolution", outcome.evolution());
                }
                case "rainbow.history" -> {
                    fields(body, Set.of("seatId"));
                    yield rainbow.history(context.token(), operationIndex(body, "seatId", invalid));
                }
                case "rainbow.replay" -> {
                    fields(body, Set.of("seatId", "battleId"));
                    yield GameProtocolCodec.tree(rainbow.replay(context.token(),
                            operationIndex(body, "seatId", invalid), text(body, "battleId", UUID_PATTERN)));
                }
                default -> throw rejected(invalid);
            };
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "神位争夺进行中，请稍后重试", true);
        }
    }
}
