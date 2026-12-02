/**
 * 接收公会战请求，将阵容调整、结算查询和领奖交由各自的公会战服务处理。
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
public class GuildWarSocketHandler implements GameMessageHandler {
    private final GuildWarService guildWar;
    private final GuildWarLineupService guildWarLineups;
    private final GuildWarBattleService guildWarBattles;
    private final GuildWarRewardService guildWarRewards;

    public GuildWarSocketHandler(GuildWarService guildWar, GuildWarLineupService guildWarLineups,
            GuildWarBattleService guildWarBattles, GuildWarRewardService guildWarRewards) {
        this.guildWar = guildWar;
        this.guildWarLineups = guildWarLineups;
        this.guildWarBattles = guildWarBattles;
        this.guildWarRewards = guildWarRewards;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("guild.war.info", "guild.war.formation.save",
                "guild.war.order.adjust", "guild.war.history",
                "guild.war.road.active", "guild.war.member.detail",
                "guild.war.replay", "guild.war.rewards",
                "guild.war.reward.claim");
    }

    /** 分派公会战的阵容命令和赛后操作。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        return switch (protocol) {
            case "guild.war.info", "guild.war.formation.save", "guild.war.order.adjust" ->
                    guildWarRequest(context, protocol, body);
            default -> guildWarResultRequest(context, protocol, body);
        };
    }

    /** 查询使用认证角色的会籍；保存阵容携带活动版本和可选的已拥有女神。 */
    private Object guildWarRequest(GameSocketContext context, String protocol, JsonNode body) {
        if (protocol.equals("guild.war.info")) {
            fields(body, Set.of());
            return guildWar.info(context.roleId());
        }
        String invalid = "GUILD_WAR_REQUEST_INVALID";
        boolean saving = protocol.equals("guild.war.formation.save");
        fields(body, saving
                ? Set.of("requestId", "guildId", "roundStartSeconds", "expectedRevision", "road", "formationId", "slots", "goddessId")
                : Set.of("requestId", "guildId", "roundStartSeconds", "expectedRevision", "targetRoleId", "road", "sort"));
        String requestId = text(body, "requestId", UUID_PATTERN);
        String guildId = text(body, "guildId", UUID_PATTERN);
        long roundStart = operationAmount(body, "roundStartSeconds", invalid);
        long expectedRevision = operationAmount(body, "expectedRevision", invalid);
        int road = operationIndex(body, "road", invalid);
        try {
            long revision = saving
                    ? guildWarLineups.saveFormation(context.roleId(), requestId, guildId, roundStart,
                            expectedRevision, road, operationIndex(body, "formationId", invalid),
                            independentFormationSlots(body, invalid, 9), body.path("goddessId").asInt(0))
                    : guildWarLineups.adjust(context.roleId(), requestId, guildId, roundStart,
                            expectedRevision, text(body, "targetRoleId", UUID_PATTERN), road,
                            operationIndex(body, "sort", invalid));
            return Map.of("requestId", requestId, "roleId", context.roleId(),
                    "guildId", guildId, "roundStartSeconds", roundStart, "revision", revision);
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "公会战路序正忙，请稍后重试", true);
        }
    }

    /** 路况、战报和冻结成员阵容按认证会籍开放，宝箱领取按轮次、位置与请求编号验证。 */
    private Object guildWarResultRequest(GameSocketContext context, String protocol, JsonNode body) {
        String invalid = "GUILD_WAR_REQUEST_INVALID";
        return switch (protocol) {
            case "guild.war.history", "guild.war.road.active" -> {
                fields(body, Set.of("roundStartSeconds", "road"));
                long road = operationAmount(body, "road", invalid);
                long round = operationAmount(body, "roundStartSeconds", invalid);
                boolean active = protocol.equals("guild.war.road.active");
                if (road > 3 || (active && (road == 0 || round == 0))) {
                    throw rejected(invalid);
                }
                yield active ? guildWarBattles.activeRoad(context.roleId(), round, (int) road)
                        : guildWarBattles.results(context.roleId(), round, (int) road);
            }
            case "guild.war.member.detail" -> {
                fields(body, Set.of("roundStartSeconds", "memberRoleId"));
                long round = operationAmount(body, "roundStartSeconds", invalid);
                if (round == 0) {
                    throw rejected(invalid);
                }
                var member = guildWarBattles.memberFormation(context.roleId(), round, text(body, "memberRoleId", UUID_PATTERN));
                yield Map.of("member", member);
            }
            case "guild.war.replay" -> {
                fields(body, Set.of("battleId"));
                var battleId = text(body, "battleId", UUID_PATTERN);
                var replay = guildWarBattles.replay(context.roleId(), battleId);
                yield Map.of("battleId", battleId, "replay", GameProtocolCodec.tree(replay));
            }
            case "guild.war.rewards" -> {
                fields(body, Set.of());
                yield guildWarRewards.chests(context.roleId(), null);
            }
            case "guild.war.reward.claim" -> {
                fields(body, Set.of("requestId", "guildId", "roundStartSeconds", "position"));
                try {
                    yield guildWarRewards.claim(context.roleId(),
                            text(body, "requestId", UUID_PATTERN), text(body, "guildId", UUID_PATTERN),
                            operationAmount(body, "roundStartSeconds", invalid), operationIndex(body, "position", invalid));
                } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
                    throw new SocketRejectedException("BUSY", "战果宝箱正在结算，请稍后重试", true);
                }
            }
            default -> throw rejected(invalid);
        };
    }
}
