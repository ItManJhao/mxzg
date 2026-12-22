/** 庇护所标准战报场景与双侧续战。固定输入只决定边界，不改写真实技能效果。 */
package com.funsgamex.mxzg.hero;

import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class HeroShelterBattleTest extends HeroBattleProphetFixture {
    @Test
    void replayOnlyAcceptsTheTwoShelterPositionsAndValidStage() {
        var duel = SCENARIO.runIndependentDuel(List.of(unit(1, NEUTRAL, 90000, 1000),
                unit(14, NEUTRAL, 80000, 1000)), chance -> false);
        validate("shelter:1:1", duel);
        validate("shelter:200:5", duel);
        assertThrows(IllegalArgumentException.class, () -> validate("shelter:201:1", duel));
        assertThrows(IllegalArgumentException.class, () -> validate("shelter:0:5", duel));
        assertThrows(IllegalArgumentException.class, () -> validate("shelter:1:6", duel));
        var misplaced = SCENARIO.runIndependentDuel(List.of(unit(2, NEUTRAL), unit(13, NEUTRAL)), chance -> false);
        assertThrows(IllegalArgumentException.class, () -> validate("shelter:1:1", misplaced));
    }

    @Test
    void exhaustedReviveDoesNotResetForEitherSide() {
        var skill = new HeroEvolutionRules.Skill(150130001, 1);
        var carried = Map.of(8131101, 2);
        var first = duel(skill, carried, carried);
        assertEquals(15, first.report().rounds());
        assertEquals(Map.of(8131101, 3), first.heroUses());
        assertEquals(Map.of(8131101, 3), first.bossUses());
        var heroOnly = duel(skill, first.heroUses(), Map.of());
        assertEquals(0L, heroOnly.report().finalHp().get(1));
        assertTrue(heroOnly.report().finalHp().get(14) > 0L);
        var bossOnly = duel(skill, Map.of(), first.bossUses());
        assertEquals(0L, bossOnly.report().finalHp().get(14));
        assertTrue(bossOnly.report().finalHp().get(1) > 0L);
    }

    @Test
    void partiallyUsedReviveStartsAtInheritedCount() {
        var skill = new HeroEvolutionRules.Skill(150180001, 3);
        Map<Integer, Integer> uses = Map.of();
        for (int used = 1; used <= 3; used++) {
            var fight = duel(skill, uses, uses);
            assertEquals(Map.of(8181103, used), fight.heroUses());
            assertEquals(Map.of(8181103, used), fight.bossUses());
            uses = fight.heroUses();
        }
        var spent = duel(skill, uses, uses);
        assertEquals(1, spent.report().rounds());
        assertEquals(0L, spent.report().finalHp().get(14));
    }

    /** 双方各剩 1 点，第一击触发复活，低攻击使本场后续伤害不足以触发第二次。 */
    private HeroBattleChapterScenario.ShelterResult duel(HeroEvolutionRules.Skill skill,
            Map<Integer, Integer> heroUses, Map<Integer, Integer> bossUses) {
        var hero = unit(1, NEUTRAL, 1, 100, skill);
        var boss = unit(14, NEUTRAL, 1, 100, skill);
        return SCENARIO.runShelter(1, 1, hero, boss, heroUses, bossUses, new Random(1) {
            @Override
            public double nextDouble() {
                return 0.0001;
            }
        });
    }

    private void validate(String scene, HeroBattleChapterScenario.Result duel) {
        HeroBattleReplayUtils.validate(new HeroBattleChapterScenario.Result(scene, duel.outcome(), duel.rounds(),
                duel.initial(), duel.turns(), duel.damages(), duel.frames(), duel.finalHp(), duel.recoveries()));
    }
}
