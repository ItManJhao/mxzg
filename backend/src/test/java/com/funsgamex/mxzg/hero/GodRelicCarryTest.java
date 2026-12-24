/** 遗迹双波对象边界。验证上一波限次、控制、阵亡归属且下一次挑战无跨次污染。 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleEventProcessor.Actor;
import com.funsgamex.mxzg.hero.HeroBattleHealingExecutor.State;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

class GodRelicCarryTest {
    /** 两波用同一站位和开场生命，第二队守军不继承上一队的单位状态。 */
    @Test
    void survivingActorsRetainLimitsAndControlButNotWaveInterrupts() {
        var rules = new HeroSkillPanelRules(new ObjectMapper());
        var first = wave(rules);
        var hero = first.state(1).actor();
        assertTrue(hero.useLimitedEffect(8131101, 1));
        assertTrue(first.state(9).actor().useLimitedEffect(8131101, 1));
        first.applyFrozen(2234801, 9, 1, ignored -> true);
        hero.interrupt(9);
        var second = wave(rules);
        second.inheritRuinsAttackers(first);
        var carried = second.state(1).actor();
        assertFalse(carried.useLimitedEffect(8131101, 1));
        assertFalse(carried.interrupted(9));
        assertEquals(35L, second.state(1).hp());
        assertTrue(second.state(2).actor().isDead());
        assertEquals(0L, second.state(2).hp());
        assertTrue(carried.hasControl(1004));
        assertEquals(first.buffs(1), second.buffs(1));
        assertEquals("buff.upsert", second.trace().getFirst().kind());
        assertTrue(second.state(9).actor().useLimitedEffect(8131101, 1));
        assertTrue(wave(rules).state(1).actor().useLimitedEffect(8131101, 1));
    }

    private HeroBattleHealingExecutor wave(HeroSkillPanelRules rules) {
        var engine = new HeroBattleHealingExecutor(rules, List.of(
                new State(new Actor(1, List.of()), 1, 1, 35, 100, 10, 0, 0, 0),
                new State(new Actor(2, List.of()), 1, 2, 0, 100, 10, 0, 0, 0),
                new State(new Actor(9, List.of()), 2, 1, 100, 100, 10, 0, 0, 0)));
        engine.state(2).actor().setDead(true);
        for (int id : List.of(1, 2, 9)) {
            engine.bindCombatData(id, 10105006, Map.of(101, 100L, 220, 10L, 223, 100L));
        }
        return engine;
    }
}
