/** 录像馆沿用原分类编号。启动时核对同源生效表，避免客户端门禁与服务端容量漂移。 */
package com.funsgamex.mxzg.video;

import com.funsgamex.mxzg.chat.ChatChannel;
import com.funsgamex.mxzg.chat.ChatService;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.io.IOException;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
class VideoRules implements ChatService.ShareAccess {
    static final int ARENA = 1;
    static final int PLUNDER = 2;
    // 旧版签 3、4、5 保留，接入真实结算源后才能加入启用列表。
    static final List<Integer> ENABLED = List.of(ARENA, PLUNDER);
    static final int HISTORY = 1;
    static final int FAVORITES = 2;

    private final WorldLevelService worlds;
    private final int level;
    private final int worldShareLevel;
    private final int clanShareLevel;
    final int capacity;

    VideoRules(ObjectMapper mapper, WorldLevelService worlds) throws IOException {
        this.worlds = worlds;
        var conditions = rows(mapper, "opencondition");
        level = level(conditions, "main_video_studio");
        worldShareLevel = level(conditions, "main_chat_world_share");
        clanShareLevel = level(conditions, "main_chat_clan_share");
        var limit = row(rows(mapper, "system"), "key", "video_max_count");
        capacity = integer(limit.path("value"));
        if (level != 18 || capacity != 30) {
            throw new IllegalStateException("录像馆开放条件或留存数量与生效规格不一致");
        }
    }

    /** 战报卡和录像馆共用门槛，不受英雄分享两键变化影响。 */
    @Override
    public boolean videoAllowed(RoleProfile role) {
        return role.level() >= level;
    }

    /** 发送、查看镜像和聊天摘要投影共用同一频道的英雄门槛。 */
    @Override
    public boolean heroAllowed(RoleProfile role, ChatChannel channel) {
        boolean unlocked = switch (channel) {
            case WORLD -> role.level() >= worldShareLevel;
            case GUILD -> role.level() >= clanShareLevel;
            default -> false;
        };
        return unlocked && worlds.current(role.serverId()).level() >= 1;
    }

    /** 同服两频道可分别调整角色等级，均限定为世界 1 的等级条件。 */
    private static int level(JsonNode conditions, String atom) {
        var gate = row(conditions, "atom", atom);
        int required = integer(gate.path("condition_value"));
        if (integer(gate.path("condition_type")) != 1 || integer(gate.path("world_level")) != 1
                || required < 1 || required > 300) {
            throw new IllegalStateException("录像或英雄分享开放条件无效 " + atom);
        }
        return required;
    }

    private static int integer(JsonNode node) {
        return node.isIntegralNumber() && node.canConvertToInt() ? node.asInt() : -1;
    }

    private static JsonNode rows(ObjectMapper mapper, String table) throws IOException {
        try (var input = VideoRules.class.getResourceAsStream("/gameplay/" + table + ".json")) {
            if (input == null) {
                throw new IllegalStateException("录像馆配置缺失 " + table);
            }
            return mapper.readTree(input).path("rows");
        }
    }

    private static JsonNode row(JsonNode rows, String key, String value) {
        var found = rows.valueStream().filter(item -> value.equals(item.path(key).asString())).toList();
        if (found.size() != 1) {
            throw new IllegalStateException("录像馆配置缺失或重复 " + value);
        }
        return found.getFirst();
    }
}
