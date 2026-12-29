/** 角色锁内冻结女神外观。普通战斗仅展示已穿戴的幻化，公会战沿用报名所选女神。 */
package com.funsgamex.mxzg.goddess;

import com.funsgamex.mxzg.goddess.GoddessRepository.Progress;
import com.funsgamex.mxzg.goddess.GoddessRules.Definition;
import com.funsgamex.mxzg.goddess.GoddessService.BattleGoddess;
import org.springframework.stereotype.Component;

@Component
public class GoddessBattleAppearance {
    private final GoddessRules rules;
    private final GoddessRepository repository;
    private final GoddessFashionRepository fashions;

    GoddessBattleAppearance(GoddessRules rules, GoddessRepository repository, GoddessFashionRepository fashions) {
        this.rules = rules;
        this.repository = repository;
        this.fashions = fashions;
    }

    /** 普通场仅在有幻化时投影默认女神，不将快照绑定到主动技能执行器。 */
    public BattleGoddess current(String role) {
        var id = equippedId(role);
        return id == null ? null : freeze(rules.definition(GoddessRules.DEFAULT_GODDESS), repository.progress(role), id);
    }

    /** 公会战已完成持有校验，未穿戴也保留真实所选女神。 */
    BattleGoddess selected(String role, Definition definition, Progress progress) {
        return freeze(definition, progress, equippedId(role));
    }

    Integer equippedId(String role) {
        return fashions.equippedId(role);
    }

    private BattleGoddess freeze(Definition definition, Progress progress, Integer id) {
        return new BattleGoddess(definition.type(), progress.level(), definition.skillId(), progress.skillLevel(),
                progress.breakLevel(), rules.breakthrough(progress).skin(), rules.attack(definition, progress), id);
    }
}
