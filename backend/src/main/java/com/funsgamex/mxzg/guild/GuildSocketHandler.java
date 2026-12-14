/**
 * 接收公会大厅、历史、商店、捐献、排行和科技请求，由各事务服务核验会籍并处理操作。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

@Component
public class GuildSocketHandler implements GameMessageHandler {
    private final GuildService guilds;
    private final GuildShopService guildShop;
    private final GuildDonationService guildDonations;
    private final GuildRankingService guildRanking;
    private final GuildTechnologyService guildTechnology;
    private final GuildHistoryService guildHistory;

    public GuildSocketHandler(GuildService guilds, GuildShopService guildShop,
            GuildDonationService guildDonations, GuildRankingService guildRanking,
            GuildTechnologyService guildTechnology, GuildHistoryService guildHistory) {
        this.guilds = guilds;
        this.guildShop = guildShop;
        this.guildDonations = guildDonations;
        this.guildRanking = guildRanking;
        this.guildTechnology = guildTechnology;
        this.guildHistory = guildHistory;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("guild.list", "guild.change", "guild.history",
                "guild.shop.list", "guild.shop.buy",
                "guild.donation.info", "guild.donation.donate",
                "guild.donation.claim", "guild.ranking",
                "guild.technology.info", "guild.technology.upgrade",
                "guild.technology.reset");
    }

    /** 跨角色通知在当前请求释放角色锁后派发。 */
    @Override
    public boolean deferRoleNotifications(String protocol) {
        return protocol.equals("guild.change")
                || protocol.equals("guild.donation.donate");
    }

    /** 按已注册的协议转发公会页面和功能请求。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        return switch (protocol) {
            case "guild.list", "guild.change" -> guild(context, protocol, body);
            default -> guildFeature(context, protocol, body);
        };
    }

    /** 查询使用本区公会，创建可选择徽章。成员身份、资格及费用由领域服务判断。 */
    private Object guild(GameSocketContext context, String protocol, JsonNode body) {
        if (protocol.equals("guild.list")) {
            fields(body, Set.of("query", "page"));
            var query = body.path("query").asString("");
            return guilds.list(context.roleId(), query, body.path("page").asInt(1));
        }
        fields(body, Set.of("requestId", "action", "guildId", "applicantId", "name", "description", "badgeId", "memberId"));
        var requestId = text(body, "requestId", UUID_PATTERN);
        GuildService.Action action;
        try {
            action = GuildService.Action.valueOf(body.path("action").asString(""));
        } catch (IllegalArgumentException error) {
            throw rejected("GUILD_REQUEST_INVALID");
        }
        var command = new GuildService.Command(requestId, action, body.path("guildId").asString(null),
            body.path("applicantId").asString(null), body.path("name").asString(null),
            body.path("description").asString(null), body.has("badgeId") ? body.path("badgeId").asInt() : null,
            body.has("memberId") ? text(body, "memberId", UUID_PATTERN) : null);
        try {
            return guilds.change(context.roleId(), command);
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "公会数据正忙，请稍后重试", true);
        }
    }

    /** 公会功能使用当前连接身份，兑换、捐献和科技各自校验其报价与操作版本。 */
    private Object guildFeature(GameSocketContext context, String protocol, JsonNode body) {
        try {
            return switch (protocol) {
                case "guild.history" -> {
                    fields(body, Set.of());
                    yield guildHistory.list(context.roleId());
                }
                case "guild.shop.list" -> {
                    fields(body, Set.of());
                    yield guildShop.list(context.roleId());
                }
                case "guild.shop.buy" -> {
                    fields(body, Set.of("requestId", "guildId", "productId", "count", "resetAtSeconds"));
                    var code = "GUILD_SHOP_REQUEST_INVALID";
                    var buy = new GuildShopService.BuyRequest(text(body, "requestId", UUID_PATTERN),
                        text(body, "guildId", UUID_PATTERN), operationIndex(body, "productId", code),
                        operationIndex(body, "count", code), operationAmount(body, "resetAtSeconds", code));
                    yield guildShop.buy(context.roleId(), buy);
                }
                case "guild.donation.info" -> {
                    fields(body, Set.of());
                    yield guildDonations.info(context.roleId());
                }
                case "guild.donation.donate", "guild.donation.claim" -> {
                    fields(body, Set.of("requestId", "guildId", "resetAt", "optionId"));
                    var code = "GUILD_DONATION_REQUEST_INVALID";
                    var command = new GuildDonationService.Command(text(body, "requestId", UUID_PATTERN),
                        text(body, "guildId", UUID_PATTERN), operationAmount(body, "resetAt", code),
                        operationIndex(body, "optionId", code));
                    yield protocol.equals("guild.donation.donate")
                        ? guildDonations.donate(context.roleId(), command) : guildDonations.claim(context.roleId(), command);
                }
                case "guild.ranking" -> {
                    fields(body, Set.of());
                    yield guildRanking.list(context.roleId());
                }
                case "guild.technology.info" -> {
                    fields(body, Set.of());
                    yield guildTechnology.info(context.roleId());
                }
                case "guild.technology.upgrade", "guild.technology.reset" -> {
                    fields(body, Set.of("requestId", "profession", "expectedVersion"));
                    var code = "GUILD_TECHNOLOGY_REQUEST_INVALID";
                    var command = new GuildTechnologyService.Command(text(body, "requestId", UUID_PATTERN),
                            operationIndex(body, "profession", code), operationAmount(body, "expectedVersion", code));
                    yield protocol.equals("guild.technology.upgrade")
                            ? guildTechnology.upgrade(context.roleId(), command) : guildTechnology.reset(context.roleId(), command);
                }
                default -> throw rejected("GUILD_REQUEST_INVALID");
            };
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "公会数据正忙，请稍后重试", true);
        }
    }
}
