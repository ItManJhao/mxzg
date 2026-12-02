/**
 * 竞技场的 WebSocket 入口，登记请求名并校验请求字段，业务状态和事务由对应服务维护。
 */
package com.funsgamex.mxzg.arena;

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
public final class ArenaSocketHandler implements GameMessageHandler {
    private final ArenaService arena;
    private final ArenaSeasonService arenaSeason;

    public ArenaSocketHandler(ArenaService arena, ArenaSeasonService arenaSeason) {
        this.arena = arena;
        this.arenaSeason = arenaSeason;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("arena.state", "arena.refresh", "arena.challenge", "arena.replay", "arena.ticket.buy",
                "arena.ranking", "arena.season", "arena.chest.claim", "arena.like", "arena.defense",
                "arena.defense.save", "arena.shop", "arena.shop.buy");
    }

    /** 业务可能更新其他角色，提交后的通知在发起者角色解锁后派发。 */
    @Override
    public boolean deferRoleNotifications(String protocol) {
        return true;
    }

    /** 竞技场路由校验参数并使用现行会话，攻防、赛季结算和回执由对应事务处理。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        try {
            return switch (protocol) {
                case "arena.state", "arena.refresh" -> {
                    fields(body, Set.of());
                    yield protocol.equals("arena.state")
                        ? arena.current(context.token()) : arena.refresh(context.token());
                }
                case "arena.challenge" -> {
                    fields(body, Set.of("requestId", "opponentId", "opponentRoleId"));
                    String targetRole = body.has("opponentRoleId") ? text(body, "opponentRoleId", UUID_PATTERN) : null;
                    long targetIndex = operationAmount(body, "opponentId", "ARENA_REQUEST_INVALID");
                    if (targetIndex > Integer.MAX_VALUE || (targetIndex == 0) != (targetRole != null)) {
                        throw rejected("ARENA_REQUEST_INVALID");
                    }
                    var result = arena.challenge(context.token(), text(body, "requestId", UUID_PATTERN),
                        (int) targetIndex, targetRole);
                    var response = new LinkedHashMap<String, Object>();
                    response.put("requestId", result.requestId());
                    response.put("roleId", result.roleId());
                    response.put("assetRevision", result.assetRevision());
                    response.put("record", result.record());
                    response.put("replay", GameProtocolCodec.tree(result.replay()));
                    response.put("state", result.state());
                    if (result.actual() != null) {
                        response.put("actual", result.actual());
                    }
                    yield response;
                }
                case "arena.replay" -> {
                    fields(body, Set.of("battleId"));
                    yield GameProtocolCodec.tree(
                        arena.replay(context.token(), text(body, "battleId", UUID_PATTERN)));
                }
                case "arena.ticket.buy" -> {
                    fields(body, Set.of("requestId", "quantity"));
                    yield arena.buyTickets(context.token(), text(body, "requestId", UUID_PATTERN),
                        operationIndex(body, "quantity", "ARENA_REQUEST_INVALID"));
                }
                case "arena.ranking" -> {
                    fields(body, Set.of());
                    yield arenaSeason.ranking(context.token());
                }
                case "arena.season" -> {
                    fields(body, Set.of());
                    yield arenaSeason.current(context.token());
                }
                case "arena.chest.claim" -> {
                    fields(body, Set.of("requestId", "chestId", "seasonEndsAt"));
                    yield arenaSeason.claimChest(context.token(),
                        text(body, "requestId", UUID_PATTERN), operationIndex(body, "chestId", "ARENA_REQUEST_INVALID"),
                        operationAmount(body, "seasonEndsAt", "ARENA_REQUEST_INVALID"));
                }
                case "arena.like" -> {
                    fields(body, Set.of("requestId", "targetRoleId", "dailyEndsAt"));
                    yield arenaSeason.like(context.token(), text(body, "requestId", UUID_PATTERN),
                        text(body, "targetRoleId", UUID_PATTERN), operationAmount(body, "dailyEndsAt", "ARENA_REQUEST_INVALID"));
                }
                case "arena.defense" -> {
                    fields(body, Set.of());
                    yield arena.defense(context.token());
                }
                case "arena.defense.save" -> {
                    fields(body, Set.of("requestId", "expectedVersion", "formationId", "slots"));
                    var slots = body.path("slots");
                    if (!slots.isArray() || slots.size() > 9) {
                        throw rejected("ARENA_REQUEST_INVALID");
                    }
                    var lineup = new ArrayList<Lineup.Slot>();
                    for (JsonNode slot : slots) {
                        fields(slot, Set.of("position", "heroId"));
                        lineup.add(new Lineup.Slot(operationIndex(slot, "position", "ARENA_REQUEST_INVALID"),
                            text(slot, "heroId", UUID_PATTERN)));
                    }
                    yield arena.saveDefense(context.token(), text(body, "requestId", UUID_PATTERN),
                        operationAmount(body, "expectedVersion", "ARENA_REQUEST_INVALID"),
                        operationIndex(body, "formationId", "ARENA_REQUEST_INVALID"), lineup);
                }
                case "arena.shop" -> {
                    fields(body, Set.of());
                    yield arenaSeason.shop(context.token());
                }
                case "arena.shop.buy" -> {
                    fields(body, Set.of("requestId", "offerId", "quantity", "refreshAt"));
                    yield arenaSeason.buy(context.token(), text(body, "requestId", UUID_PATTERN),
                        operationIndex(body, "offerId", "ARENA_REQUEST_INVALID"),
                        operationIndex(body, "quantity", "ARENA_REQUEST_INVALID"),
                        operationAmount(body, "refreshAt", "ARENA_REQUEST_INVALID"));
                }
                default -> throw rejected("ARENA_REQUEST_INVALID");
            };
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }
}
