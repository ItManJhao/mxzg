/** 神装洗炼与回收的长连接入口，按协议读取请求，角色身份、业务校验与持久化由事务服务负责。 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.ArrayList;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class GodEquipmentImproveSocketHandler implements GameMessageHandler {
    private static final String WASH = "hero.god-equipment.wash";
    private static final String SAVE = "hero.god-equipment.wash.save";
    private static final String RECYCLE = "hero.god-equipment.recycle";
    private final GodEquipmentImproveService service;

    GodEquipmentImproveSocketHandler(GodEquipmentImproveService service) {
        this.service = service;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(WASH, SAVE, RECYCLE);
    }

    /** 空锁列表表示不锁；保存省略版本和显式传零有不同语义。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String requestId = text(body, "requestId", UUID_PATTERN);
        try {
            return switch (protocol) {
                case WASH -> {
                    fields(body, Set.of("requestId", "instanceId", "lockSorts"));
                    var locks = new ArrayList<Integer>();
                    if (!body.path("lockSorts").isArray()) {
                        throw rejected("GOD_EQUIPMENT_WASH_LOCK_INVALID");
                    }
                    for (var value : body.path("lockSorts")) {
                        if (!value.isIntegralNumber() || !value.canConvertToInt()) {
                            throw rejected("GOD_EQUIPMENT_WASH_LOCK_INVALID");
                        }
                        locks.add(value.asInt());
                    }
                    yield service.wash(context.token(), new GodEquipmentImproveService.WashRequest(
                            requestId, text(body, "instanceId", UUID_PATTERN), locks));
                }
                case SAVE -> {
                    fields(body, Set.of("requestId", "instanceId", "expectedCandidateRevision"));
                    var revision = body.path("expectedCandidateRevision");
                    if (!revision.isMissingNode() && (!revision.isIntegralNumber() || !revision.canConvertToInt())) {
                        throw rejected("GOD_EQUIPMENT_WASH_INVALID");
                    }
                    yield service.save(context.token(), new GodEquipmentImproveService.SaveRequest(requestId,
                            text(body, "instanceId", UUID_PATTERN), revision.isMissingNode() ? null : revision.asInt()));
                }
                case RECYCLE -> {
                    fields(body, Set.of("requestId", "instanceIds"));
                    var ids = new ArrayList<String>();
                    if (!body.path("instanceIds").isArray()) {
                        throw rejected("GOD_EQUIPMENT_RECYCLE_INVALID");
                    }
                    for (var value : body.path("instanceIds")) {
                        if (!value.isString()) {
                            throw rejected("GOD_EQUIPMENT_RECYCLE_INVALID");
                        }
                        ids.add(value.asString());
                    }
                    yield service.recycle(context.token(), new GodEquipmentImproveService.RecycleRequest(requestId, ids));
                }
                default -> throw rejected("UNKNOWN_MESSAGE");
            };
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }
}
