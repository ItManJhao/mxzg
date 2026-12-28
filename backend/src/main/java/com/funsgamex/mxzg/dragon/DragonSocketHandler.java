/** 圣龙协议入站边界。仅把规范化的强类型命令交给角色事务，保留空槽及零钻报价。 */
package com.funsgamex.mxzg.dragon;

import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.*;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
final class DragonSocketHandler implements GameMessageHandler {
    private static final String INVALID = "DRAGON_INVALID";
    private final DragonService service;

    DragonSocketHandler(DragonService service) {
        this.service = service;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("dragon.status", "dragon.shop.buy", "dragon.level.up", "dragon.room.upgrade",
                "dragon.identify.start", "dragon.identify.speed", "dragon.identify.finish",
                "dragon.relic.equip", "dragon.relic.swap", "dragon.relic.upgrade", "dragon.relic.dismantle");
    }

    /** 只读状态也需要认证，客户端不指定目标角色。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (protocol.equals("dragon.status")) {
            fields(body, Set.of());
            return service.status(context.token());
        }
        return service.write(context.token(), text(body, "requestId", UUID_PATTERN), parse(protocol, body));
    }

    static DragonCommand parse(String op, JsonNode body) {
        return switch (op) {
            case "dragon.shop.buy" -> {
                fields(body, Set.of("requestId", "count"));
                yield new DragonCommand.Buy(operationIndex(body, "count", INVALID));
            }
            case "dragon.level.up" -> {
                fields(body, Set.of("requestId", "expectedLevelIndex"));
                yield new DragonCommand.Level(operationIndex(body, "expectedLevelIndex", INVALID));
            }
            case "dragon.room.upgrade" -> {
                fields(body, Set.of("requestId", "expectedRoomLevel", "heroIds"));
                var ids = body.path("heroIds");
                if (!ids.isArray() || ids.size() > 5) {
                    throw rejected(INVALID);
                }
                var heroes = new ArrayList<String>();
                for (var id : ids) {
                    if (!id.isString() || !id.asString().matches(UUID_PATTERN)) {
                        throw rejected(INVALID);
                    }
                    heroes.add(id.asString());
                }
                yield new DragonCommand.Room(operationIndex(body, "expectedRoomLevel", INVALID), heroes);
            }
            case "dragon.identify.start" -> {
                fields(body, Set.of("requestId", "slot", "remainsId"));
                yield new DragonCommand.Start(operationIndex(body, "slot", INVALID), operationIndex(body, "remainsId", INVALID));
            }
            case "dragon.identify.speed" -> {
                fields(body, Set.of("requestId", "slot", "itemId", "count", "autoBuy", "expectedCostDiamonds"));
                if (!body.path("autoBuy").isBoolean()) {
                    throw rejected(INVALID);
                }
                yield new DragonCommand.Speed(operationIndex(body, "slot", INVALID), operationIndex(body, "itemId", INVALID),
                        operationIndex(body, "count", INVALID), body.path("autoBuy").asBoolean(),
                        operationAmount(body, "expectedCostDiamonds", INVALID));
            }
            case "dragon.identify.finish" -> {
                fields(body, Set.of("requestId"));
                yield new DragonCommand.Finish();
            }
            case "dragon.relic.equip" -> {
                fields(body, Set.of("requestId", "slot", "relicId"));
                yield new DragonCommand.Equip(operationIndex(body, "slot", INVALID), nonnegative(body.path("relicId")));
            }
            case "dragon.relic.swap" -> {
                fields(body, Set.of("requestId", "relicIds"));
                var slots = body.path("relicIds");
                if (!slots.isArray() || slots.size() != 4) {
                    throw rejected(INVALID);
                }
                var ids = new ArrayList<Integer>();
                for (var id : slots) {
                    ids.add(nonnegative(id));
                }
                yield new DragonCommand.Swap(ids);
            }
            case "dragon.relic.upgrade" -> {
                fields(body, Set.of("requestId", "slot", "relicId"));
                yield new DragonCommand.Upgrade(nonnegative(body.path("slot")), operationIndex(body, "relicId", INVALID));
            }
            case "dragon.relic.dismantle" -> {
                fields(body, Set.of("requestId", "relicId", "count"));
                yield new DragonCommand.Dismantle(operationIndex(body, "relicId", INVALID), operationAmount(body, "count", INVALID));
            }
            default -> throw rejected(INVALID);
        };
    }

    private static int nonnegative(JsonNode value) {
        if (!value.isIntegralNumber() || !value.canConvertToInt() || value.asInt() < 0) {
            throw rejected(INVALID);
        }
        return value.asInt();
    }
}
