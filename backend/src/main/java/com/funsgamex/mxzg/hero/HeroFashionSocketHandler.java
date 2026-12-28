/** 英雄皮肤 WS 入口。只读取各动作对应的必填字段，所有权、模板、有效期与资产由服务层复核。 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.hero.HeroFashionService.*;
import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class HeroFashionSocketHandler implements GameMessageHandler {
    private static final String INVALID_FIELD = "INVALID_MESSAGE";
    private final HeroFashionService service;

    HeroFashionSocketHandler(HeroFashionService service) {
        this.service = service;
    }

    /** 永久店下单沿用统一订单协议，此处只提供权益查询和四种角色操作。 */
    @Override
    public Set<String> protocols() {
        return Set.of(STATE, ACTIVATE, EQUIP, UPGRADE, DECOMPOSE);
    }

    /** 分开构造命令，避免缺失的穿戴字段被解释为卸下或隐式按 0 级强化。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (STATE.equals(protocol)) {
            fields(body, Set.of());
            return service.state(context.token());
        }
        String id = text(body, "requestId", UUID_PATTERN);
        return switch (protocol) {
            case ACTIVATE -> {
                fields(body, Set.of("requestId", "itemId"));
                yield service.activate(context.token(), new Command(id, operationIndex(body, "itemId", INVALID_FIELD),
                        "", 0, 0, 0));
            }
            case EQUIP -> {
                fields(body, Set.of("requestId", "heroId", "fashionId"));
                yield service.equip(context.token(), new Command(id, 0, text(body, "heroId", UUID_PATTERN),
                        nonnegative(body, "fashionId"), 0, 0));
            }
            case UPGRADE -> {
                fields(body, Set.of("requestId", "fashionId", "expectedLevel"));
                yield service.upgrade(context.token(), new Command(id, 0, "",
                        operationIndex(body, "fashionId", INVALID_FIELD), nonnegative(body, "expectedLevel"), 0));
            }
            case DECOMPOSE -> {
                fields(body, Set.of("requestId", "itemId", "quantity"));
                yield service.decompose(context.token(), new Command(id, operationIndex(body, "itemId", INVALID_FIELD),
                        "", 0, 0, operationIndex(body, "quantity", INVALID_FIELD)));
            }
            default -> throw rejected(INVALID_FIELD);
        };
    }

    /** 接受显式零，拒绝无符号字段超过 Java 正整数上限后产生的负数。 */
    private static int nonnegative(JsonNode body, String name) {
        var value = body.path(name);
        if (!value.isIntegralNumber() || !value.canConvertToInt() || value.asInt() < 0) {
            throw rejected(INVALID_FIELD);
        }
        return value.asInt();
    }
}
