/** 已鉴权的铁匠铺升阶协议入口，只解析命令和转换可重试的锁冲突。 */
package com.funsgamex.mxzg.smith;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.hero.HeroGodEquipmentService.AffixRef;
import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.spirit.SpiritInventoryService;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class SmithUpgradeSocketHandler implements GameMessageHandler {
    private static final String SPIRIT = "smith.spirit.combine";
    private static final String GOD = "smith.god-equipment.upgrade";
    private static final String INVALID = "INVALID_SMITH_UPGRADE_REQUEST";
    private final SmithUpgradeService upgrades;

    SmithUpgradeSocketHandler(SmithUpgradeService upgrades) {
        this.upgrades = upgrades;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(SPIRIT, GOD);
    }

    /** 限制材料与词条列表规模，以角色鉴权凭证交付领域事务。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        try {
            return switch (protocol) {
                case SPIRIT -> {
                    fields(body, Set.of("requestId", "baseInstanceId", "materialInstanceIds", "expectedBaseItemId"));
                    yield upgrades.combineSpirit(context.token(), text(body, "requestId", UUID_PATTERN),
                            text(body, "baseInstanceId", UUID_PATTERN),
                            materialIds(body, SpiritInventoryService.MAX_COMBINE_MATERIALS),
                            operationIndex(body, "expectedBaseItemId", INVALID));
                }
                case GOD -> {
                    fields(body, Set.of("requestId", "materialInstanceIds", "inheritances"));
                    yield upgrades.upgradeGodEquipment(context.token(), text(body, "requestId", UUID_PATTERN),
                            materialIds(body, SmithUpgradeService.GOD_MATERIALS), inheritances(body));
                }
                default -> throw rejected(INVALID);
            };
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** UUID 格式与去重由共享事务入口验证，解析阶段只接受有界字符串数组。 */
    private static List<String> materialIds(JsonNode body, int maximum) {
        var list = body.path("materialInstanceIds");
        if (!list.isArray() || list.size() > maximum) {
            throw rejected(INVALID);
        }
        var ids = new ArrayList<String>(list.size());
        for (var entry : list) {
            if (!entry.isString()) {
                throw rejected(INVALID);
            }
            ids.add(entry.asString());
        }
        return ids;
    }

    /** 普通品质的空 repeated 字段可在 Protobuf DTO 中省略。 */
    private static List<AffixRef> inheritances(JsonNode body) {
        var list = body.path("inheritances");
        if (list.isMissingNode()) {
            return List.of();
        }
        if (!list.isArray() || list.size() > SmithUpgradeService.MAX_GOD_INHERITANCES) {
            throw rejected(INVALID);
        }
        var selections = new ArrayList<AffixRef>(list.size());
        for (var entry : list) {
            fields(entry, Set.of("sourceInstanceId", "position"));
            selections.add(new AffixRef(text(entry, "sourceInstanceId", UUID_PATTERN),
                    operationIndex(entry, "position", INVALID)));
        }
        return selections;
    }
}
