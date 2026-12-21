// 名册和详情共用持久天赋槽。空槽保留解锁记录，精灵和天赋同技只生效最高等级。
package com.funsgamex.mxzg.talent;

import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.LinkedHashMap;
import java.util.List;

public record HeroTalentState(List<Slot> slots) {
    public record Slot(int slot, int skillType, int level) {}

    public HeroTalentState {
        slots = List.copyOf(slots);
    }

    /** 先装精灵，再按槽位顺序合入天赋。升级同技不改变被动结算顺序。 */
    public List<Skill> mergeSkills(List<Skill> spirits) {
        var levels = new LinkedHashMap<Integer, Integer>();
        for (var skill : spirits) {
            levels.merge(skill.skillId(), skill.level(), Math::max);
        }
        for (var slot : slots) {
            if (slot.level() > 0) {
                levels.merge(slot.skillType(), slot.level(), Math::max);
            }
        }
        return levels.entrySet().stream().map(entry -> new Skill(entry.getKey(), entry.getValue())).toList();
    }
}
