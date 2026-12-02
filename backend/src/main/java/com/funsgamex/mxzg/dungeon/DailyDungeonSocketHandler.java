/**
 * 日常副本的 WebSocket 入口，登记请求名并校验请求字段，业务状态和事务由对应服务维护。
 */
package com.funsgamex.mxzg.dungeon;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.LinkedHashMap;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class DailyDungeonSocketHandler implements GameMessageHandler {
    private final DailyDungeonService dailyDungeon;

    public DailyDungeonSocketHandler(DailyDungeonService dailyDungeon) {
        this.dailyDungeon = dailyDungeon;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("dungeon.gold.list", "dungeon.gold.challenge", "dungeon.experience.list",
                "dungeon.experience.challenge", "dungeon.hero.list", "dungeon.hero.challenge",
                "dungeon.fetter.list", "dungeon.fetter.challenge", "dungeon.spirit.list",
                "dungeon.spirit.challenge");
    }

    /**
     * 复用日常副本的查询与结算协议。角色由连接确定，副本类型由协议入口决定。
     * 客户端只选择关卡并确认扫荡和价格。
     */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        var type = switch (protocol) {
            case "dungeon.gold.list", "dungeon.gold.challenge" -> DailyDungeonType.GOLD;
            case "dungeon.experience.list", "dungeon.experience.challenge" -> DailyDungeonType.EXPERIENCE;
            case "dungeon.hero.list", "dungeon.hero.challenge" -> DailyDungeonType.HERO;
            case "dungeon.fetter.list", "dungeon.fetter.challenge" -> DailyDungeonType.FETTER;
            case "dungeon.spirit.list", "dungeon.spirit.challenge" -> DailyDungeonType.SPIRIT;
            default -> throw rejected("DUNGEON_REQUEST_INVALID");
        };
        boolean list = protocol.endsWith(".list");
        try {
            if (list) {
                fields(body, Set.of());
                return dailyDungeon.current(context.token(), type);
            }
            fields(body, Set.of("requestId", "stageId", "sweep", "maxDiamonds"));
            long maxDiamonds = body.path("maxDiamonds").asLong();
            var stage = body.path("stageId");
            if (!body.path("sweep").isBoolean() || !body.path("maxDiamonds").isIntegralNumber()
                    || !body.path("maxDiamonds").canConvertToLong()
                    || (!stage.isMissingNode() && (!stage.isIntegralNumber() || !stage.canConvertToInt() || stage.asInt() < 1))
                    || maxDiamonds < 0 || maxDiamonds > 9_007_199_254_740_991L) {
                throw rejected("DUNGEON_REQUEST_INVALID");
            }
            var result = dailyDungeon.challenge(context.token(), type,
                    text(body, "requestId", UUID_PATTERN), stage.asInt(1), body.path("sweep").asBoolean(), maxDiamonds);
            var response = new LinkedHashMap<String, Object>();
            response.put("requestId", result.requestId());
            response.put("roleId", result.roleId());
            response.put("assetRevision", result.assetRevision());
            response.put("battleId", result.battleId());
            response.put("won", result.won());
            response.put("sweep", result.sweep());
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
