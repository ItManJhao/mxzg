/**
 * 指定反击与限次变身回归。用真实配置、出手队列与到期移除链检查目标继承、换技和回滚。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.goddess.GoddessService.BattleGoddess;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.ContinuedHealth;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.GoddessCombatant;
import com.funsgamex.mxzg.hero.HeroBattleHealingExecutor.Damage;
import com.funsgamex.mxzg.hero.HeroBattleHealingExecutor.Trace;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.junit.jupiter.api.Assertions.*;

class HeroBattleQueuedSkillTest extends HeroBattleProphetFixture {
    private static final int ARTHUR = 10205009;
    private static final int DRAGON = 10405018;

    /** 群攻须在根动作完成后按受击顺序反击。两侧均有反击被动，队列动作不能反向再次入队。 */
    @Test
    void twoDefendersReplyInOrderWithoutCounterLoops() {
        var m = new Match(unit(1, NEUTRAL, new Skill(104050071, 4), new Skill(102050094, 4)),
            unit(9, ARTHUR, new Skill(102050094, 5)), unit(10, ARTHUR, new Skill(102050094, 6)));
        m.round(1);
        m.act(1, 9);
        assertEquals(List.of(9, 10, 1, 1), m.battle.damages().stream().map(Damage::targetId).toList());
        assertEquals(List.of(1, 9, 10), casts(m).stream().map(Trace::sourceId).toList());
        assertEquals(List.of(2095505, 2095506), m.battle.damages().stream().skip(2).map(Damage::buffId).toList());
        for (int id : List.of(9, 10)) {
            assertEquals(99_999L, m.battle.onceAttributes(id).get(226));
            assertFalse(m.battle.onceAttributes(id).containsKey(207));
        }
        m.only(9, 2094305);
        m.only(9, 2094405);
        m.only(10, 2094306);
        m.only(10, 2094406);
        assertTrue(m.battle.onceAttributes(1).isEmpty());
        // 首段针对职业 1 的临时暴击已由指定反击消费。
        assertEquals(2, m.battle.signals().stream().filter(s -> s.event() == 171).count());
        assertEquals(2, m.battle.ordinaryResults().stream().skip(2).filter(r -> r.critical()).count());
    }

    /** 同一出手五段命中同一人，只在首个开放反击的命中安装增益并追加一次行动。 */
    @Test
    void multiHitQueuesOnlyOneReplyAfterAllSegments() {
        var m = new Match(unit(1, ARTHUR, new Skill(101050221, 4)), unit(9, ARTHUR, new Skill(102050094, 4)));
        m.round(1);
        m.battle.act(1, 9, 100, ELEMENTS, chance -> chance > 0.3);
        assertEquals(List.of(9, 9, 9, 9, 9, 1), m.battle.damages().stream().map(Damage::targetId).toList());
        assertEquals(List.of(101050221, 102050095), casts(m).stream().map(Trace::configId).toList());
        assertFalse(m.battle.ordinaryResults().getLast().critical());
        m.only(9, 2094304);
        m.only(9, 2094404);
        assertEquals(99_999L, m.battle.onceAttributes(9).get(226));
    }

    /** 亚瑟受控时不出指定技能，独立的加速加攻动作仍在 171 当下完成。 */
    @Test
    void disabledCounterKeepsIndependentAttributes() {
        var m = new Match(unit(1, NEUTRAL), unit(9, ARTHUR, new Skill(102050094, 4)));
        m.round(1);
        m.battle.state(9).actor().control(1006, true);
        m.act(1, 9);
        assertEquals(1, casts(m).size());
        assertTrue(m.battle.onceAttributes(9).isEmpty());
        m.only(9, 2094304);
        m.only(9, 2094404);
    }

    /** 原主动按前排每个主目标分别分摊，后排不受损。单人时五参 111 不套用创世的四倍上限。 */
    @Test
    void splitDamageUsesEachFrontPrimaryAndAppliesLinkedStun() {
        var m = new Match(unit(1, DRAGON, new Skill(104050181, 3)), unit(9, DRAGON), unit(10, DRAGON),
            unit(13, DRAGON));
        m.round(1);
        m.act(1, 13);
        assertEquals(List.of(10, 9, 9, 10), m.battle.damages().stream().map(Damage::targetId).toList());
        assertTrue(m.battle.damages().stream().allMatch(hit -> hit.incoming() == 2500));
        m.only(9, 4181303);
        m.only(10, 4181303);
        assertTrue(m.ids(13).isEmpty());
        var rearOnly = new Match(unit(1, DRAGON, new Skill(104050181, 3)), unit(13, DRAGON));
        rearOnly.round(1);
        rearOnly.act(1, 13);
        assertEquals(5000, rearOnly.battle.damages().getFirst().incoming());
    }

    /** 变身计次独立于原主动等级。解除占一个行动，恢复后的主动仍按原始排期施放。 */
    @ParameterizedTest
    @CsvSource({"1,15000", "2,20000", "3,25000"})
    void forcedTransformationSwitchesAtOriginalLevelAndExpiresOnce(int level, int healing) {
        var m = new Match(unit(1, DRAGON), unit(5, DRAGON), unit(9, DRAGON, 50_000, 1000,
            new Skill(104050181, 3), new Skill(104050183, level)), unit(10, GENESIS), unit(11, NEUTRAL));
        m.round(1);
        var actor = m.battle.state(9).actor();
        actor.control(1006, true);
        m.act(1, 9);
        actor.control(1006, false);
        assertEquals(104050186, casts(m).getLast().configId());
        assertEquals(9999, actor.skillEnergy());
        assertEquals(healing, m.battle.recoveries().getFirst().actual());
        assertFalse(m.ids(9).contains(4183100 + level));
        for (int id : List.of(9, 10)) {
            m.only(id, 4183900 + level);
        }
        assertFalse(m.ids(11).contains(4183900 + level));
        assertEquals(5, m.only(9, 4183800 + level).expiresAt());
        m.only(9, 4183700 + level);
        m.round(2);
        m.act(9, 1);
        assertEquals(104050185, casts(m).getLast().configId());
        assertEquals(3, casts(m).getLast().skill().level());
        assertEquals(List.of(5, 1), m.battle.damages().stream().filter(d -> d.buffId() == 4185203)
            .map(Damage::targetId).toList());
        m.only(1, 4185303);
        m.only(5, 4185303);
        m.round(5);
        assertTrue(m.ids(9).isEmpty());
        assertTrue(m.ids(10).isEmpty());
        m.act(9, 1);
        assertEquals(104050186, casts(m).getLast().configId());
        assertEquals(2, m.battle.presentations().stream().filter(p -> p.buffId() == 4186100 + level).count());
        m.round(7);
        m.act(9, 1);
        assertEquals(104050181, casts(m).getLast().configId());
    }

    /** 变身中阵亡须撤销换技，不排入新的解除动作。 */
    @Test
    void deathRestoresOriginalActiveWithoutSchedulingReversion() {
        var m = new Match(unit(1, DRAGON), unit(2, DRAGON, MAX_HP, 1_000_000),
            unit(9, DRAGON, 50_000, 1000, new Skill(104050181, 3), new Skill(104050183, 2)));
        m.round(1);
        m.act(1, 9);
        m.only(9, 4183802);
        m.act(2, 9);
        var actor = m.battle.state(9).actor();
        assertTrue(actor.isDead());
        assertTrue(m.ids(9).isEmpty());
        assertEquals(List.of(104050181), actor.checkpoint().skills().stream()
            .filter(skill -> skill.activeType() == 1).map(skill -> skill.skillId()).toList());
        assertNull(actor.checkpoint().pendingTransformation());
    }

    /** 背叛把 1452 挂到队友，实际换技仍在施法者。旧服解除只查携带者，不能回滚整场。 */
    @Test
    void betrayedTransformationExpiresOnAllyWithoutRevertingCaster() {
        var m = new Match(unit(1, DRAGON), unit(9, DRAGON, 50_000, 1000,
            new Skill(104050181, 3), new Skill(104050183, 2)), unit(10, GENESIS));
        var dragon = m.battle.state(9).actor();
        var ally = m.battle.state(10).actor();
        var original = ally.checkpoint().skills();
        m.round(1);
        dragon.control(1013, true);
        m.act(1, 9);
        dragon.control(1013, false);
        m.only(9, 4183202);
        assertEquals(5, m.only(10, 4183802).expiresAt());
        m.round(5);
        assertTrue(m.ids(10).isEmpty());
        assertEquals(original, ally.checkpoint().skills());
        assertTrue(dragon.checkpoint().skills().stream().anyMatch(skill -> skill.skillId() == 104050185));
    }

    /** 女神直接伤害先于普通出手完成额外变身；回合持续伤害触发的变身会占用原英雄当轮动作。 */
    @ParameterizedTest
    @CsvSource({"52000,3,0", "56000,4,9"})
    void goddessAndPeriodicHpCrossingsUseLegacyQueueTiming(long hp, int round, int phaseSource) {
        var ally = unit(1, DRAGON, MAX_HP, 1);
        var enemy = unit(9, DRAGON, new Skill(104050181, 3), new Skill(104050183, 2));
        var goddess = new BattleGoddess(10101, 100, 200010001, 12, 1, 2, 4000);
        var result = SCENARIO.runGuildWarFormation("guild-war:00000000-0000-4000-8000-000000000001",
            List.of(ally), List.of(enemy), Map.of(), Map.of(1, new ContinuedHealth(hp, MAX_HP, 0)),
            new GoddessCombatant(goddess, 0), null, new Random(42) {
                @Override
                public double nextDouble() {
                    return 0;
                }
            });
        var replay = HeroBattleReplayProtocolUtils.encode(result);
        var transformation = replay.getPhasesList().stream().filter(phase -> phase.getEventsList().stream()
            .anyMatch(event -> event.getKind().equals("skill.begin") && event.getConfigId() == 104050186))
            .findFirst().orElseThrow();
        assertEquals(round, transformation.getRound());
        assertEquals(phaseSource, transformation.getSourceId());
    }

    /** 缺少原主动时必须拒绝并回滚，不能留下治疗、半变身或失效监听。 */
    @Test
    void failedSwitchRollsBackWholeHit() {
        var m = new Match(unit(1, DRAGON), unit(9, DRAGON, 50_000, 1000, new Skill(104050183, 2)));
        m.round(1);
        var before = m.battle.trace();
        assertThrows(IllegalStateException.class, () -> m.act(1, 9));
        assertEquals(before, m.battle.trace());
        assertEquals(50_000, m.battle.state(9).hp());
        assertEquals(List.of(4183102), m.ids(9));
    }

    private static List<Trace> casts(Match m) {
        return m.battle.trace().stream().filter(trace -> trace.kind().equals("skill.begin")).toList();
    }
}
