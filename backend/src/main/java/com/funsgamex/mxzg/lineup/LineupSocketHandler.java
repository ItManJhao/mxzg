/**
 * 主线阵容 WebSocket 请求入口，阵容事务保存草稿并提供服务端战力预览。
 */
package com.funsgamex.mxzg.lineup;

import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.ArrayList;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

@Component
public final class LineupSocketHandler implements GameMessageHandler {
    private static final Set<String> PROTOCOLS = Set.of(
            "formation.power", "formation.save");

    private final MainFormationCommandService formations;
    private final HeroMainPowerService formationPower;

    /** 注入本模块的事务及查询入口。 */
    public LineupSocketHandler(MainFormationCommandService formations, HeroMainPowerService formationPower) {
        this.formations = formations;
        this.formationPower = formationPower;
    }

    @Override
    public Set<String> protocols() {
        return PROTOCOLS;
    }

    /** 按已登记协议处理当前鉴权角色的请求。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        return switch (protocol) {
            case "formation.power" -> formationPower(context, body);
            case "formation.save" -> saveFormation(context, body);
            default -> throw rejected("UNKNOWN_MESSAGE");
        };
    }

    /** 只收队伍草稿的实例列表，回显该列表和同次服务端评分。 */
    private Object formationPower(GameSocketContext context, JsonNode body) {
        fields(body, Set.of("requestId", "heroIds"));
        var heroes = body.path("heroIds");
        if (!heroes.isArray() || heroes.size() > HeroMainPowerService.MAX_DRAFT_HEROES) {
            throw rejected("FORMATION_POWER_INVALID");
        }
        var ids = new ArrayList<String>(heroes.size());
        for (var hero : heroes) {
            ids.add(hero.asString());
        }
        return formationPower.previewDraft(context.token(), body.path("requestId").asString(), ids);
    }

    /** 保存主线阵容草稿，版本及英雄归属由阵容事务复核。 */
    private Object saveFormation(GameSocketContext context, JsonNode body) {
        fields(body, Set.of("requestId", "expectedVersion", "formationId", "slots"));
        if (!body.path("expectedVersion").canConvertToLong() || !body.path("formationId").canConvertToInt()
                || !body.path("slots").isArray() || body.path("slots").size() > 9) {
            throw rejected("FORMATION_INVALID");
        }
        var slots = new ArrayList<Lineup.Slot>();
        for (var slot : body.path("slots")) {
            fields(slot, Set.of("position", "heroId"));
            if (!slot.path("position").canConvertToInt()) {
                throw rejected("FORMATION_INVALID");
            }
            slots.add(new Lineup.Slot(slot.path("position").asInt(), text(slot, "heroId", ".{1,96}")));
        }
        return formations.save(context.token(),
                new MainFormationCommandService.Save(text(body, "requestId", UUID_PATTERN),
                    body.path("expectedVersion").asLong(), body.path("formationId").asInt(), slots));
    }
}
