/** 从打包表复制两份独立的分享条件，验证原键读取与世界门槛，不修改原表或运行中的服务。 */
package com.funsgamex.mxzg.video;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.funsgamex.mxzg.chat.ChatChannel;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.io.IOException;
import java.io.InputStream;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

class VideoRulesTest {
    private final WorldLevelService worlds = mock(WorldLevelService.class);

    /** 刻意让两个原键分居录像馆门槛两侧，同一角色可区分串键、反接与误读录像馆。 */
    @Test
    void channelsBindTheirOwnSourceKeys() throws IOException {
        var conditions = table("opencondition");
        gate(conditions, "main_chat_world_share").put("condition_value", 17);
        gate(conditions, "main_chat_clan_share").put("condition_value", 19);
        var rules = load(conditions);
        when(worlds.current("local-1")).thenReturn(new WorldLevelService.Snapshot("local-1", 1, 1, 0, 1));
        assertTrue(rules.heroAllowed(role(17), ChatChannel.WORLD));
        assertFalse(rules.videoAllowed(role(17)));
        assertTrue(rules.videoAllowed(role(18)));
        assertFalse(rules.heroAllowed(role(18), ChatChannel.GUILD));
        assertTrue(rules.heroAllowed(role(19), ChatChannel.GUILD));
        assertFalse(rules.heroAllowed(role(19), ChatChannel.CROSS));
        when(worlds.current("local-1")).thenReturn(new WorldLevelService.Snapshot("local-1", 0, 0, 0, 2));
        assertFalse(rules.heroAllowed(role(19), ChatChannel.WORLD));
        assertFalse(rules.heroAllowed(role(19), ChatChannel.GUILD));
    }

    /** 任一原键缺失或条件类型、数值、世界门槛不合法都不得借另一个键启动。 */
    @Test
    void invalidOrMissingKeysStopStartup() throws IOException {
        var conditions = table("opencondition");
        var world = gate(conditions, "main_chat_world_share");
        var guild = gate(conditions, "main_chat_clan_share");
        world.put("condition_type", 2);
        assertThrows(IllegalStateException.class, () -> load(conditions));
        world.put("condition_type", 1).put("condition_value", "18");
        assertThrows(IllegalStateException.class, () -> load(conditions));
        world.put("condition_value", 18);
        guild.put("world_level", 0);
        assertThrows(IllegalStateException.class, () -> load(conditions));
        guild.put("world_level", 1).put("atom", "missing");
        assertThrows(IllegalStateException.class, () -> load(conditions));
    }

    private VideoRules load(JsonNode conditions) throws IOException {
        var mapper = spy(new ObjectMapper());
        doReturn(conditions, table("system")).when(mapper).readTree(any(InputStream.class));
        return new VideoRules(mapper, worlds);
    }

    private static JsonNode table(String name) throws IOException {
        try (var input = VideoRulesTest.class.getResourceAsStream("/gameplay/" + name + ".json")) {
            assertNotNull(input);
            return new ObjectMapper().readTree(input);
        }
    }

    private static ObjectNode gate(JsonNode table, String atom) {
        return (ObjectNode) table.path("rows").valueStream()
                .filter(row -> atom.equals(row.path("atom").asString())).findFirst().orElseThrow();
    }

    private static RoleProfile role(int level) {
        return new RoleProfile("role", "", level, 0, 0, "local-1", null, false, false, "", "", null);
    }
}
