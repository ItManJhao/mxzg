/**
 * 解析公会各玩法共用的独立阵容请求，保留调用方的格位上限和错误码。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.lineup.Lineup;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

final class GuildSocketFieldUtils {
    private GuildSocketFieldUtils() {
    }

    /** 读取独立阵容至玩法允许的格位数，站位和所有权由玩法服务核验。 */
    static List<Lineup.Slot> independentFormationSlots(JsonNode body, String invalid, int limit) {
        var slots = body.path("slots");
        if (!slots.isArray() || slots.size() > limit) {
            throw rejected(invalid);
        }
        var lineup = new ArrayList<Lineup.Slot>(slots.size());
        for (var slot : slots) {
            fields(slot, Set.of("position", "heroId"));
            lineup.add(new Lineup.Slot(operationIndex(slot, "position", invalid), text(slot, "heroId", UUID_PATTERN)));
        }
        return lineup;
    }
}
