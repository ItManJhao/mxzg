/**
 * 群体血线与三技能同步变身回归。用真实执行器核对护盾取值、受击时点及四回合后的原等级恢复。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.junit.jupiter.api.Assertions.*;

class BattleFormEffectsTest extends HeroBattleProphetFixture {
    /** 总生命等于一半时攻击，低一点评估为护盾。阵亡者不计入在场队伍上限，也不获得护盾。 */
    @ParameterizedTest
    @CsvSource({"1,800", "2,1000", "3,1200"})
    void checksLivingTeamHealthBeforeChoosingOneBranch(int level, long shield) {
        for (int loss : List.of(0, 1)) {
            var m = new Match(unit(1, NEUTRAL, MAX_HP / 2 - loss, 1000, new Skill(105050213, level)),
                unit(2, NEUTRAL, 0, 1000), unit(9, NEUTRAL));
            m.round(2);
            m.act(1, 9);
            assertTrue(m.ids(2).isEmpty());
            if (loss == 0) {
                assertTrue(m.ids(1).isEmpty());
                assertEquals(1, m.battle.damages().size());
                m.only(9, 5213700 + level);
            } else {
                assertEquals(shield, m.only(1, 5213500 + level).value());
                assertTrue(m.battle.damages().isEmpty());
            }
        }
    }

    /** 变身后同样只用在场活人，主动满血友军可把低血施法者拉回攻击分支。 */
    @Test
    void transformedBranchIncludesLivingAlliesAndExcludesDeadOnes() {
        var m = new Match(unit(1, NEUTRAL, 20000, 1000, new Skill(105050218, 2)),
            unit(2, NEUTRAL, 80000, 1000), unit(3, NEUTRAL, 0, 1000), unit(9, NEUTRAL));
        m.round(2);
        m.act(1, 9);
        assertEquals(1, m.battle.damages().size());
        assertTrue(m.ids(2).isEmpty());
        assertTrue(m.ids(3).isEmpty());
    }

    /** 第三槽缺失时整击回滚，前两次换技和队列不能泄漏到后续出手。 */
    @Test
    void missingLastSlotRollsBackAlreadySwitchedSlots() {
        var m = new Match(unit(1, NEUTRAL), unit(9, 10505021, 50_000, 1000,
            new Skill(105050211, 2), new Skill(105050214, 1)));
        m.round(1);
        var actor = m.battle.state(9).actor();
        var before = actor.checkpoint();
        var trace = m.battle.trace();
        assertThrows(IllegalStateException.class, () -> m.act(1, 9));
        assertEquals(before, actor.checkpoint());
        assertEquals(trace, m.battle.trace());
        assertEquals(50_000, m.battle.state(9).hp());
    }

    /** 普攻和两个主动分别保留自己的档位，变身状态才允许 171 施加叛变，到期同步逆切。 */
    @Test
    void transformsAllSlotsAtTheirActualLevelsAndRestoresThem() {
        var m = new Match(unit(1, NEUTRAL), unit(9, 10505021, 50_000, 1000,
            new Skill(105050211, 2), new Skill(105050213, 3), new Skill(105050214, 1)));
        m.round(1);
        var actor = m.battle.state(9).actor();
        m.battle.signal(171, 9, 1);
        assertFalse(m.ids(1).contains(5214701));
        m.act(1, 9);
        m.only(1, 5214701);
        assertEquals(105050216, actor.generalAttack().skillId());
        assertEquals(0, actor.generalAttack().level());
        m.round(2);
        m.act(9, 1);
        assertEquals(1320, m.only(9, 5218503).value());
        m.round(3);
        m.act(9, 1);
        m.only(9, 5217302);
        m.round(5);
        assertEquals(105050210, actor.generalAttack().skillId());
        var restored = actor.checkpoint().skills().stream().filter(skill -> skill.activeType() == 1)
            .map(skill -> new Skill(skill.skillId(), skill.level())).toList();
        assertEquals(List.of(new Skill(105050211, 2), new Skill(105050213, 3)), restored);
        m.act(9, 1);
        assertEquals(2, m.battle.presentations().stream().filter(p -> p.buffId() == 5215101).count());
        m.battle.signal(171, 9, 1);
        assertFalse(m.ids(1).contains(5214701));
    }
}
