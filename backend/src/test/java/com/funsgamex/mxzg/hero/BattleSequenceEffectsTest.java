/**
 * 多段伤害、独立目标组与条件时序的战场回归。所有伤害和驱散均走生产执行器。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleHealingExecutor.Damage;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.*;

class BattleSequenceEffectsTest extends HeroBattleProphetFixture {
    /** 首段职业优先，击杀后随机段只从存活者中抽，第四段未附着也不能进入第五段。 */
    @Test
    void selectsAgainAndStopsOnFailedAttachment() {
        var m = new Match(unit(1, 10105022, new Skill(101050221, 4)),
                unit(9, NEUTRAL), unit(10, 10405005, 1, 1000), unit(11, NEUTRAL));
        m.round(1);
        m.rejectRate = 5000;
        m.rejectDraw = 1;
        m.pick = 1;
        m.act(1, 9);
        assertEquals(List.of(10, 11, 11), m.battle.damages().stream().map(Damage::targetId).toList());
        assertTrue(m.battle.state(10).actor().isDead());
        assertTrue(m.ids(10).isEmpty());
        assertTrue(m.battle.state(11).actor().hasControl(1013));
        // 只剩同阵营 9 号可被叛变改选。
        m.act(11, 1);
        assertEquals(9, m.battle.damages().getLast().targetId());
        m.battle.dispel(11, 3);
        assertFalse(m.battle.state(11).actor().hasControl(1013));
    }

    /** 投掷表现和治疗含自己，后续速度和嵌套属性都排己，各自到期。 */
    @Test
    void projectileRebuildsTheAllyGroup() {
        var m = new Match(unit(1, 10105020, 50_000, 1000, new Skill(101050203, 4)),
                unit(2, NEUTRAL, 10_000, 1000), unit(3, NEUTRAL), unit(9, NEUTRAL));
        m.round(2);
        m.act(1, 9);
        assertEquals(3, m.battle.presentations().size());
        assertEquals(51_420, m.battle.state(1).hp());
        assertEquals(11_420, m.battle.state(2).hp());
        assertTrue(m.ids(1).isEmpty());
        for (int target : List.of(2, 3)) {
            m.only(target, 1203304);
            m.only(target, 1203404);
            m.only(target, 1203504);
        }
        m.round(3);
        assertEquals(List.of(1203304), m.ids(2));
        m.round(4);
        assertTrue(m.ids(2).isEmpty());
    }

    /** 100 的 round 不延迟伤害，222 收集死亡者后以自身为单个新目标，零倍率不发治疗事件。 */
    @ParameterizedTest
    @ValueSource(ints = {1, 2, 3})
    void deadTargetsGateOneMaximumHpRecovery(int level) {
        var m = new Match(unit(1, 10405020, 50_000, 1000, new Skill(104050203, level)),
                unit(9, NEUTRAL, 1, 1000), unit(10, NEUTRAL), unit(11, NEUTRAL, 1, 1000));
        m.round(2);
        m.act(1, 9);
        assertEquals(3, m.battle.damages().size());
        assertEquals(level == 3 ? 60_000 : 50_000, m.battle.state(1).hp());
        assertEquals(level == 3 ? 1 : 0, m.battle.recoveries().size());
        assertTrue(m.ids(9).isEmpty());
        assertTrue(m.ids(11).isEmpty());
        m.only(10, 4203300 + level);
    }

    /** 只有石化命中继承降甲。第三根没有显式选择器或反击目标，不使用普通出手传入的靶子。 */
    @Test
    void noEffectAngerAndNoLeakingTargetAcrossRoots() {
        var m = new Match(unit(1, 10505004, new Skill(105050041, 4)), unit(9, NEUTRAL), unit(10, NEUTRAL));
        m.rejectRate = 3000;
        m.round(1);
        m.act(1, 10);
        m.only(1, 5041704);
        m.only(9, 5041504);
        m.only(9, 5041804);
        assertTrue(m.ids(10).isEmpty());
        assertTrue(m.battle.trace().stream().noneMatch(event -> event.configId() == 5041304));
        assertTrue(m.battle.removals().isEmpty());
        m.round(3);
        assertFalse(m.battle.state(9).actor().hasControl(1006));
        assertTrue(m.ids(9).isEmpty());
    }

    /** 第二个目标判定时抛错，前一个目标的伤害、控制、属性和轨迹均应退回出手前。 */
    @Test
    void failedPetrificationRollsBackAllTargets() {
        var m = new Match(unit(1, 10505004, new Skill(105050041, 4)), unit(9, NEUTRAL), unit(10, NEUTRAL));
        m.round(1);
        var before = List.copyOf(m.battle.trace());
        int[] calls = {0};
        assertThrows(ArithmeticException.class, () -> m.battle.act(1, 9, 100, ELEMENTS, chance -> {
            if (chance == 0.3 && ++calls[0] == 2) {
                throw new ArithmeticException("注入第二个目标判定失败");
            }
            return chance > 0;
        }));
        assertEquals(2, calls[0]);
        assertEquals(before, m.battle.trace());
        assertTrue(m.battle.damages().isEmpty());
        for (int target : List.of(9, 10)) {
            assertEquals(MAX_HP, m.battle.state(target).hp());
            assertFalse(m.battle.state(target).actor().hasControl(1006));
            assertTrue(m.ids(target).isEmpty());
        }
        m.act(1, 10);
        m.only(9, 5041804);
        m.only(10, 5041804);
    }

    /** 181 和 182 都在该击判定之后设置下一击的 270，等于门槛不生效。 */
    @ParameterizedTest
    @ValueSource(ints = {181, 182})
    void oneShotDamageIsConsumedAtTheNextCalculation(int event) {
        var m = new Match(unit(1, 10505005, new Skill(105050054, 4)),
                unit(9, NEUTRAL, 40_000, 1000), unit(10, NEUTRAL, 39_999, 1000));
        m.round(1);
        m.battle.signal(event, 1, 9);
        assertTrue(m.battle.onceAttributes(1).isEmpty());
        m.battle.signal(event, 1, 10);
        assertEquals(Map.of(270, 3000L), m.battle.onceAttributes(1));
        assertTrue(m.battle.buffs(1).stream().anyMatch(e -> e.spec().type() == 167));
        long increased = m.hitDamage(1, 9, 1);
        assertTrue(m.battle.onceAttributes(1).isEmpty());
        assertTrue(increased > m.hitDamage(1, 9, 1));
    }
}
