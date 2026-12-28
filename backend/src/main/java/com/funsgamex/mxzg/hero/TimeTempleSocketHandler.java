/** 时光神殿长连接入口。按信封区分预览、回退和置换，所有报价与资产由服务端复核。 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.ArrayList;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class TimeTempleSocketHandler implements GameMessageHandler {
    private final TimeTempleService service;

    TimeTempleSocketHandler(TimeTempleService service) {
        this.service = service;
    }

    /** 两个查询不要求操作编号，写协议共享同一组字段。 */
    @Override
    public Set<String> protocols() {
        return Set.of("timeTemple.overview", "timeTemple.rollback.preview",
                TimeTempleService.ROLLBACK, TimeTempleService.SWITCH);
    }

    /** 只信任当前会话，不接受客户端提供角色归属或返还明细。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        return switch (protocol) {
            case "timeTemple.overview" -> {
                fields(body, Set.of());
                yield service.overview(context.token());
            }
            case "timeTemple.rollback.preview" -> {
                fields(body, Set.of("heroId"));
                yield service.preview(context.token(), text(body, "heroId", UUID_PATTERN));
            }
            case TimeTempleService.ROLLBACK -> service.rollback(context.token(), command(body));
            case TimeTempleService.SWITCH -> service.switchHero(context.token(), command(body));
            default -> throw rejected("INVALID_MESSAGE");
        };
    }

    /** 零进化与回退目标零是有效字段。列表保留原始顺序和重复项交给领域层。 */
    private static TimeTempleService.Command command(JsonNode body) {
        fields(body, Set.of("requestId", "heroId", "expectedTemplateId", "expectedStar", "expectedEvolutionLevel",
                "expectedLevel", "targetTemplateId", "materialIds", "expectedWatchCost"));
        var ids = new ArrayList<String>();
        if (body.has("materialIds")) {
            var source = body.path("materialIds");
            if (!source.isArray() || source.size() > TimeTempleRules.MAX_MATERIALS) {
                throw rejected(TimeTempleService.INVALID);
            }
            for (var id : source) {
                if (!id.isString()) {
                    throw rejected(TimeTempleService.INVALID);
                }
                ids.add(id.asString());
            }
        }
        return new TimeTempleService.Command(text(body, "requestId", UUID_PATTERN), text(body, "heroId", UUID_PATTERN),
                number(body, "expectedTemplateId"), number(body, "expectedStar"), number(body, "expectedEvolutionLevel"),
                number(body, "expectedLevel"), number(body, "targetTemplateId"), ids, number(body, "expectedWatchCost"));
    }

    private static int number(JsonNode body, String name) {
        var field = body.path(name);
        if (!field.isIntegralNumber() || !field.canConvertToInt() || field.asInt() < 0) {
            throw rejected(TimeTempleService.INVALID);
        }
        return field.asInt();
    }
}
