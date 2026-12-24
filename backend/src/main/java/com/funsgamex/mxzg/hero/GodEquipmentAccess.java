/**
 * 神装玩法的统一角色与区服门槛，供真实穿戴、探宝、商城购买、升星和诸神遗迹调用。
 * 规则由 GodEquipmentRules 提供，角色与世界等级均来自服务端。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.world.WorldLevelService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
public class GodEquipmentAccess {
    private final GodEquipmentRules rules;
    private final WorldLevelService worldLevels;

    GodEquipmentAccess(GodEquipmentRules rules, WorldLevelService worldLevels) {
        this.rules = rules;
        this.worldLevels = worldLevels;
    }

    /** 检查当前角色和所属区服等级，失败时给出对应的业务错误码。 */
    public void require(RoleProfile role) {
        if (role.level() < rules.requiredRoleLevel()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "GOD_EQUIPMENT_ROLE_LEVEL");
        }
        if (worldLevel(role) < rules.requiredWorldLevel()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "GOD_EQUIPMENT_WORLD_LEVEL");
        }
    }

    /** 读取和门槛校验一致的区服等级，供资产快照展示。 */
    int worldLevel(RoleProfile role) {
        return worldLevels.current(role.serverId()).level();
    }
}
