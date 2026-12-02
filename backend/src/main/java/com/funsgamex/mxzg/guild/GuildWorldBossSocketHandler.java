/**
 * 接收公会世界首领请求，解析认证角色的活动、阵容和挑战指令并投影战报。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.guild.GuildSocketFieldUtils.independentFormationSlots;
import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

@Component
public class GuildWorldBossSocketHandler implements GameMessageHandler {
    private final GuildWorldBossService guildWorldBoss;

    public GuildWorldBossSocketHandler(GuildWorldBossService guildWorldBoss) {
        this.guildWorldBoss = guildWorldBoss;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("guild.worldboss.schedule", "guild.worldboss.info",
                "guild.worldboss.formation.save", "guild.worldboss.challenge",
                "guild.worldboss.plunder", "guild.worldboss.last",
                "guild.worldboss.ranking", "guild.worldboss.opponents",
                "guild.worldboss.history", "guild.worldboss.replay");
    }

    /** 跨角色通知在当前请求释放角色锁后派发。 */
    @Override
    public boolean deferRoleNotifications(String protocol) {
        return protocol.equals("guild.worldboss.challenge")
                || protocol.equals("guild.worldboss.plunder");
    }

    /** 用认证角色读取区服日程，成员的玩法操作继续按活动日和公会身份核验。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String invalid = "GUILD_WORLD_BOSS_REQUEST_INVALID";
        try {
            return switch (protocol) {
                case "guild.worldboss.schedule" -> {
                    fields(body, Set.of());
                    yield guildWorldBoss.schedule(context.roleId());
                }
                case "guild.worldboss.info" -> {
                    fields(body, Set.of());
                    yield guildWorldBoss.info(context.roleId());
                }
                case "guild.worldboss.formation.save" -> {
                    fields(body, Set.of("requestId", "expectedVersion", "formationId", "slots"));
                    String requestId = text(body, "requestId", UUID_PATTERN);
                    var formation = guildWorldBoss.saveFormation(context.roleId(), requestId,
                            operationAmount(body, "expectedVersion", invalid), operationIndex(body, "formationId", invalid),
                            independentFormationSlots(body, invalid, 8));
                    yield Map.of("requestId", requestId, "formation", formation);
                }
                case "guild.worldboss.challenge", "guild.worldboss.plunder" -> {
                    boolean plunder = protocol.equals("guild.worldboss.plunder");
                    fields(body, plunder ? Set.of("requestId", "guildId", "roundStartSeconds", "formationVersion", "targetRoleId")
                            : Set.of("requestId", "guildId", "roundStartSeconds", "formationVersion"));
                    var command = new GuildWorldBossService.BattleCommand(text(body, "requestId", UUID_PATTERN),
                            text(body, "guildId", UUID_PATTERN), operationAmount(body, "roundStartSeconds", invalid),
                            operationAmount(body, "formationVersion", invalid),
                            plunder ? text(body, "targetRoleId", UUID_PATTERN) : null);
                    var result = plunder ? guildWorldBoss.plunder(context.roleId(), command)
                            : guildWorldBoss.challenge(context.roleId(), command);
                    yield guildWorldBossReceipt(result);
                }
                case "guild.worldboss.last" -> {
                    fields(body, Set.of());
                    var last = guildWorldBoss.last(context.roleId());
                    yield last == null ? Map.of() : Map.of("receipt", guildWorldBossReceipt(last));
                }
                case "guild.worldboss.ranking" -> {
                    fields(body, Set.of("kind"));
                    yield guildWorldBoss.ranking(context.roleId(), text(body, "kind", "GUILD|PERSONAL"));
                }
                case "guild.worldboss.opponents" -> {
                    fields(body, Set.of());
                    yield guildWorldBoss.opponents(context.roleId());
                }
                case "guild.worldboss.history" -> {
                    fields(body, Set.of());
                    yield guildWorldBoss.history(context.roleId());
                }
                case "guild.worldboss.replay" -> {
                    fields(body, Set.of("recordId"));
                    yield GameProtocolCodec.tree(guildWorldBoss.replay(context.roleId(),
                            text(body, "recordId", UUID_PATTERN)));
                }
                default -> throw rejected(invalid);
            };
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "世界首领正在结算，请稍后重试", true);
        }
    }

    /** 保留原战斗身份和战报，通过统一描述符投影冻结的 Protobuf 战斗。 */
    private static Map<String, Object> guildWorldBossReceipt(GuildWorldBossService.Receipt receipt) {
        return Map.of("requestId", receipt.requestId(), "roleId", receipt.roleId(), "battleId", receipt.battleId(),
                "damage", receipt.damage(), "addedPoints", receipt.addedPoints(), "state", receipt.state(),
                "kind", receipt.kind(), "replay", GameProtocolCodec.tree(receipt.replay()));
    }
}
