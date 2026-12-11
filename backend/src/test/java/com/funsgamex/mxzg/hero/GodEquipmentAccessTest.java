/** 验证神装的共享角色及世界等级门槛，模拟实际统计无法产生的低世界等级。 */
package com.funsgamex.mxzg.hero;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.world.WorldLevelService;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

class GodEquipmentAccessTest {
    private final WorldLevelService world = mock(WorldLevelService.class);
    private final GodEquipmentAccess access = new GodEquipmentAccess(new GodEquipmentRules(new ObjectMapper()), world);

    @Test
    void roleBelowSeventyIsRejectedBeforeWorldLookup() {
        var failure = assertThrows(ResponseStatusException.class, () -> access.require(role(69)));
        assertEquals("GOD_EQUIPMENT_ROLE_LEVEL", failure.getReason());
        verifyNoInteractions(world);
    }

    @Test
    void worldThresholdIsInclusive() {
        when(world.current("local-1")).thenReturn(
                new WorldLevelService.Snapshot("local-1", 0, 0, 0, 1),
                new WorldLevelService.Snapshot("local-1", 1, 0, 0, 2));
        var failure = assertThrows(ResponseStatusException.class, () -> access.require(role(70)));
        assertEquals("GOD_EQUIPMENT_WORLD_LEVEL", failure.getReason());
        assertDoesNotThrow(() -> access.require(role(70)));
    }

    private static RoleProfile role(int level) {
        return new RoleProfile("test-role", "门槛测试", level, 0, 0, "local-1",
                null, true, false, null, "", null);
    }
}
