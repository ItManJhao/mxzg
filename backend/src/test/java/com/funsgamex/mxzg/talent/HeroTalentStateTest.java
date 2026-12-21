// 精灵穿戴开放前，先锁定精灵与英雄槽同技取高、并列唯一和被动先后顺序。
package com.funsgamex.mxzg.talent;

import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import com.funsgamex.mxzg.talent.HeroTalentState.Slot;
import java.util.List;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class HeroTalentStateTest {
    @Test
    void keepHighestLevelWithoutMovingSpiritSkillOrLearningEmptySlot() {
        var slots = new HeroTalentState(List.of(new Slot(1, 150010001, 3), new Slot(2, 150490001, 1)));
        var speed = new Skill(150010001, 1);
        var shield = new Skill(150490001, 2);
        var spirit = new Skill(150240001, 2);
        assertEquals(List.of(new Skill(150010001, 3), spirit, shield),
                slots.mergeSkills(List.of(speed, spirit, shield)));
        var empty = new HeroTalentState(List.of(new Slot(1, 0, 0), new Slot(2, 150490001, 2)));
        assertEquals(List.of(shield), empty.mergeSkills(List.of(shield)));
        assertEquals(List.of(shield), empty.mergeSkills(List.of()));
    }
}
