/** 录像馆沿用原分类编号。启动时核对同源生效表，避免客户端门禁与服务端容量漂移。 */
package com.funsgamex.mxzg.video;

import java.io.IOException;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
class VideoRules {
    static final int ARENA = 1;
    static final int PLUNDER = 2;
    // 旧版签 3、4、5 保留，接入真实结算源后才能加入启用列表。
    static final List<Integer> ENABLED = List.of(ARENA, PLUNDER);
    static final int HISTORY = 1;
    static final int FAVORITES = 2;

    final int level;
    final int capacity;

    VideoRules(ObjectMapper mapper) throws IOException {
        var gate = row(mapper, "opencondition", "atom", "main_video_studio");
        var limit = row(mapper, "system", "key", "video_max_count");
        level = integer(gate.path("condition_value"));
        capacity = integer(limit.path("value"));
        if (integer(gate.path("condition_type")) != 1 || level != 18 || capacity != 30) {
            throw new IllegalStateException("录像馆开放条件或留存数量与生效规格不一致");
        }
    }

    private static int integer(JsonNode node) {
        return node.isIntegralNumber() && node.canConvertToInt() ? node.asInt() : -1;
    }

    private static JsonNode row(ObjectMapper mapper, String table, String key, String value) throws IOException {
        try (var input = VideoRules.class.getResourceAsStream("/gameplay/" + table + ".json")) {
            if (input != null) {
                var found = mapper.readTree(input).path("rows").valueStream()
                        .filter(item -> value.equals(item.path(key).asString())).toList();
                if (found.size() == 1) {
                    return found.getFirst();
                }
            }
            throw new IllegalStateException("录像馆配置缺失或重复 " + value);
        }
    }
}
