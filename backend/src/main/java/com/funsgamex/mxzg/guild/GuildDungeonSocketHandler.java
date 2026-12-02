/**
 * 接收公会副本请求，解析认证角色的阵容、挑战和购买命令并返回结算战报。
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
public class GuildDungeonSocketHandler implements GameMessageHandler {
    private final GuildDungeonService guildDungeon;

    public GuildDungeonSocketHandler(GuildDungeonService guildDungeon) {
        this.guildDungeon = guildDungeon;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("guild.dungeon.info", "guild.dungeon.formation.save",
                "guild.dungeon.challenge", "guild.dungeon.last",
                "guild.dungeon.ranking", "guild.dungeon.buy");
    }

    /** 跨角色通知在当前请求释放角色锁后派发。 */
    @Override
    public boolean deferRoleNotifications(String protocol) {
        return protocol.equals("guild.dungeon.challenge");
    }

    /** 解析公会副本请求，使用认证角色操作。共享锁超时后允许沿用原编号重试。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String invalid = "GUILD_DUNGEON_REQUEST_INVALID";
        try {
            return switch (protocol) {
                case "guild.dungeon.info" -> {
                    fields(body, Set.of());
                    yield guildDungeon.info(context.roleId());
                }
                case "guild.dungeon.formation.save" -> {
                    fields(body, Set.of("requestId", "expectedVersion", "formationId", "slots"));
                    String requestId = text(body, "requestId", UUID_PATTERN);
                    var formation = guildDungeon.saveFormation(context.roleId(), requestId,
                            operationAmount(body, "expectedVersion", invalid), operationIndex(body, "formationId", invalid),
                            independentFormationSlots(body, invalid, 8));
                    yield Map.of("requestId", requestId, "formation", formation);
                }
                case "guild.dungeon.challenge" -> {
                    fields(body, Set.of("requestId", "guildId", "bossId", "expectedVersion", "formationVersion"));
                    var command = new GuildDungeonService.Challenge(text(body, "requestId", UUID_PATTERN),
                            operationIndex(body, "bossId", invalid), operationAmount(body, "expectedVersion", invalid),
                            operationAmount(body, "formationVersion", invalid), text(body, "guildId", UUID_PATTERN));
                    yield guildDungeonReceipt(guildDungeon.challenge(context.roleId(), command));
                }
                case "guild.dungeon.last" -> {
                    fields(body, Set.of());
                    var last = guildDungeon.last(context.roleId());
                    yield last == null ? Map.of() : Map.of("receipt", guildDungeonReceipt(last));
                }
                case "guild.dungeon.ranking" -> {
                    fields(body, Set.of());
                    yield guildDungeon.ranking(context.roleId());
                }
                case "guild.dungeon.buy" -> {
                    fields(body, Set.of("requestId", "guildId", "resetAtSeconds", "expectedPurchasedAttempts", "maxDiamonds"));
                    long purchased = operationAmount(body, "expectedPurchasedAttempts", invalid);
                    if (purchased > Integer.MAX_VALUE) {
                        throw rejected(invalid);
                    }
                    var purchase = new GuildDungeonService.Purchase(text(body, "requestId", UUID_PATTERN),
                            text(body, "guildId", UUID_PATTERN), operationAmount(body, "resetAtSeconds", invalid),
                            (int) purchased, operationAmount(body, "maxDiamonds", invalid));
                    yield guildDungeon.buy(context.roleId(), purchase);
                }
                default -> throw rejected(invalid);
            };
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "公会副本结算中，请稍后重试", true);
        }
    }

    /** 通过协议描述符投影战报内容，保留持久记录的原角色和原结算编号。 */
    private static Map<String, Object> guildDungeonReceipt(GuildDungeonService.Receipt receipt) {
        return Map.of("requestId", receipt.requestId(), "battleId", receipt.battleId(), "roleId", receipt.roleId(),
                "bossId", receipt.bossId(), "damage", receipt.damage(), "killed", receipt.killed(),
                "assetRevision", receipt.assetRevision(), "rewards", receipt.rewards(), "state", receipt.state(),
                "replay", GameProtocolCodec.tree(receipt.replay()));
    }
}
