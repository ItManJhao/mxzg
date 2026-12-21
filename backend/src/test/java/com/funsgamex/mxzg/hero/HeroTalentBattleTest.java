/** 天赋回归。三级逐项读取同源技能，经过正式预检、面板和战场结算。 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.*;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

import static org.junit.jupiter.api.Assertions.*;

class HeroTalentBattleTest extends HeroBattleProphetFixture {
    private static IntStream talents() {
        return IntStream.range(0, 147);
    }

    private static Skill talent(int family, int level) {
        return new Skill(150000001 + family * 10000, level);
    }

    /** 覆盖每个独立技能等级，面板增量与战斗监听使用同一份正式技能引用。 */
    @ParameterizedTest
    @MethodSource("talents")
    void allSkillsCompileAndExecute(int index) {
        int family = index / 3 + 1;
        int level = index % 3 + 1;
        var ref = talent(family, level);
        var skill = RULES.battleSchedule(List.of(ref)).getFirst();
        var plan = RULES.effectPlan(ref.skillId(), level);
        assertNotNull(plan, ref.toString());
        SCENARIO.requireSupportedSkill(skill);
        var panel = new HashMap<Integer, Long>();
        var combat = RULES.contributeTalents(List.of(ref), panel::put);
        assertEquals(plan.opening() ? List.of(ref) : List.of(), combat);
        assertEquals(skill.countStats(), family == 20 || !panel.isEmpty());
        var battle = new Match(unit(1, NEUTRAL, ref), unit(9, NEUTRAL));
        battle.round(1);
        battle.act(1, 9);
        assertFalse(battle.battle.damages().isEmpty());
        check(family, level, panel);
    }

    /** 挑衅影响治疗和契约的显式选择器。只有控制标志却无来源实例时保留原拒绝。 */
    @Test
    void provokeRedirectsActionsToItsActualSource() {
        var m = new Match(unit(1, NEUTRAL, 50000, 1000, talent(34, 1)), unit(9, NEUTRAL));
        m.act(1, 9);
        m.battle.art(new HeroBattleEventProcessor.Invocation(1063201, 1063201, 9, 9));
        assertEquals(50500, m.battle.state(1).hp());
        assertEquals(1, m.battle.contractArt(5181303, 9, 9).getFirst().carrierId());

        var invalid = duel(0, 0, 1);
        invalid.battle.state(9).actor().control(1015, true);
        assertThrows(UnsupportedOperationException.class, () -> invalid.act(9, 1));
        assertThrows(UnsupportedOperationException.class, () -> invalid.battle.contractArt(5181303, 9, 9));
        assertTrue(invalid.battle.damages().isEmpty());
    }

    @Test
    void fourthTierNeverEntersLoadout() {
        for (int family = 1; family <= 49; family++) {
            var invalid = talent(family, 4);
            assertThrows(IllegalArgumentException.class, () -> RULES.contributeTalents(List.of(invalid), (k, v) -> {}));
        }
    }

    /** 只按面板贡献和战斗现象核对数值，不拿执行器输出回填期望。 */
    private void check(int family, int lv, Map<Integer, Long> panel) {
        long tier = lv;
        switch (family) {
            case 1 -> assertEquals(Map.of(101, 10 * tier, 204, tier * 600 - 300), panel);
            case 2 -> {
                assertEquals(Map.of(201, tier * 200), panel);
                var m = duel(0, 2, lv);
                m.battle.setOnceAttribute(1, 220, 100_000);
                assertEquals((long) (50000 * (1D - (0.2D + lv / 10D))), m.hitDamage(1, 9, 1));
            }
            case 4 -> assertEquals(Map.of(201, tier * 400, 220, lv == 3 ? 350L : 100 * tier), panel);
            case 5 -> assertEquals(Map.of(270, tier * 500, 220, lv == 3 ? 350L : 100 * tier), panel);
            case 6 -> assertEquals(Map.of(200, tier * 1000), panel);
            case 8 -> assertEquals(Map.of(222, tier * 1000), panel);
            case 9 -> assertEquals(Map.of(207, tier * 600 - 100), panel);
            case 12 -> {
                assertEquals(Map.of(227, tier * 400 + 200), panel);
                assertEquals(500 - lv * 25, duel(4, 12, lv).hitDamage(1, 9, 1));
            }
            case 15 -> {
                assertEquals(Map.of(102, tier * 200), panel);
                var m = duel(0, 15, lv);
                assertEquals(1, m.battle.buffs(9).size());
                assertEquals(329, m.battle.buffs(9).getFirst().spec().type());
            }
            case 16 -> assertEquals(Map.of(226, tier * 400 - 100, 207, -1000L), panel);
            case 19 -> assertEquals(Map.of(208, tier * 500), panel);
            case 21 -> assertEquals(Map.of(205, tier * 500, 206, tier * 500), panel);
            case 22 -> assertEquals(Map.of(204, -1000L, 102, tier * 600 - 300), panel);
            case 23 -> assertEquals(Map.of(203, tier * 1000), panel);
            case 31 -> assertEquals(Map.of(212, tier * 800 - 400), panel);
            case 41 -> assertEquals(Map.of(241, tier * 500), panel);
            case 42 -> assertEquals(Map.of(240, tier * 500), panel);
            case 46 -> {
                assertEquals(Map.of(226, tier * 400 + 200), panel);
                assertEquals(500 + lv * 25, duel(46, 1, lv).hitDamage(1, 9, 1));
            }
            default -> checkTrigger(family, lv);
        }
    }

    private Match duel(int attacking, int defending, int lv) {
        return new Match(attacking == 0 ? unit(1, NEUTRAL) : unit(1, NEUTRAL, talent(attacking, lv)),
            defending == 0 ? unit(9, NEUTRAL) : unit(9, NEUTRAL, talent(defending, lv)));
    }

    private void checkTrigger(int family, int lv) {
        var m = duel(family, 0, lv);
        var ref = talent(family, lv);
        switch (family) {
            case 3 -> {
                m.battle.applyBleed(5051303, 9, 1, m);
                m.round(1);
                assertFalse(m.ids(1).contains(5051303));
                assertTrue(m.draws.containsKey(lv * 1500 + 1500));
            }
            case 7 -> {
                m.battle.setOnceAttribute(1, 207, 10000);
                m.act(1, 9);
                assertEquals(2, m.battle.damages().size());
                assertTrue(m.draws.containsKey(lv * 2000 + 2000));
            }
            case 10 -> {
                m.act(1, 9);
                m.only(9, 8101300 + lv);
                m.only(9, 8101400 + lv);
                assertTrue(m.draws.containsKey(lv * 800 + 1200));
            }
            case 11, 13, 18, 39 -> {
                var revive = family == 18 ? ref : talent(13, lv);
                var dying = family == 11 || family == 39 ? unit(9, NEUTRAL, 1, 1000, revive, ref)
                    : unit(9, NEUTRAL, 1, 1000, revive);
                var fight = new Match(unit(1, NEUTRAL), dying, unit(10, NEUTRAL));
                fight.round(1);
                fight.act(1, 9);
                assertEquals(family == 18 ? new int[]{5000, 7000, 11000}[lv - 1] : 20000 + lv * 10000,
                    fight.battle.state(9).hp());
                if (family == 11 || family == 39) {
                    // 日服同一次死亡先派发 191 重生，再清理刚附加的短期效果。
                    int id = (family == 11 ? 8111200 : 8391200) + lv;
                    assertTrue(fight.battle.removals().stream().anyMatch(r -> r.entry().spec().id() == id
                        && r.reason().equals("death")));
                }
            }
            case 14 -> {
                var fight = new Match(unit(1, NEUTRAL), unit(9, NEUTRAL, 1, 1000, ref), unit(10, NEUTRAL));
                fight.act(1, 9);
                fight.only(10, 8141200 + lv);
                assertTrue(fight.draws.containsKey(lv * 1000 + 2000));
            }
            case 17, 30 -> {
                var fight = new Match(unit(1, NEUTRAL, 50000, 1000, talent(17, lv), talent(30, lv)), unit(9, NEUTRAL));
                fight.battle.applyBleed(5051303, 9, 1, fight);
                fight.round(1);
                // 旧服在回合开始时固定本轮执行列表，清心得手后本次已排队的流血仍执行一次。
                assertEquals(50000 + 2000 * lv - 150, fight.battle.state(1).hp());
                assertTrue(fight.draws.containsKey(lv * 1000 + 1000));
                assertFalse(fight.ids(1).contains(5051303));
            }
            case 20 -> {
                var fight = new Match(unit(1, NEUTRAL), unit(9, NEUTRAL, 1, 1000, ref), unit(10, NEUTRAL));
                fight.round(1);
                fight.act(1, 9);
                assertTrue(fight.battle.state(9).actor().isDead());
                fight.round(2);
                assertEquals(10000 + lv * 5000, fight.battle.state(9).hp());
                assertEquals("trigger-limit", fight.battle.trace().getLast().reason());
                var banished = new Match(unit(1, NEUTRAL, talent(43, lv)), unit(9, NEUTRAL, 1, 1000, ref),
                    unit(10, NEUTRAL));
                banished.round(1);
                banished.act(1, 9);
                assertTrue(banished.battle.trace().stream().anyMatch(event -> event.kind().equals("buff.remove")
                    && event.configId() == 8201100 + lv && event.reason().equals("dispel")));
                banished.round(2);
                assertTrue(banished.battle.state(9).actor().isDead());
            }
            case 24 -> assertEquals(500 - lv * 50, m.hitDamage(9, 1, 1));
            case 25, 35 -> {
                var active = new Skill(family == 25 ? 101050081 : 104050161, 1);
                var fight = new Match(unit(1, family == 25 ? NEUTRAL : SAKURA, 50000, 1000, active, ref), unit(9, NEUTRAL));
                fight.round(1);
                fight.act(1, 9);
                long basis = family == 25 ? 1000 : Math.abs(fight.battle.ordinaryResults().getLast().initialDamage());
                long rate = (family == 25 ? 1500 : 500) + lv * 500L;
                assertEquals(basis * rate / 10000, fight.battle.recoveries().getLast().base());
            }
            case 26 -> {
                m.act(9, 1);
                assertEquals(250 + 50 * lv, m.battle.damages().getLast().incoming());
                assertTrue(m.draws.containsKey(1500 + lv * 1000));
            }
            case 27, 28 -> assertEquals(500 + lv * 50, m.hitDamage(1, 9, family - 26));
            case 29 -> {
                var fight = new Match(unit(1, NEUTRAL, MAX_HP / 2, 1000, ref), unit(9, NEUTRAL));
                assertEquals(500 + lv * 25, fight.hitDamage(1, 9, 1));
            }
            case 32 -> {
                var fight = duel(32, 24, lv);
                fight.act(1, 9);
                assertTrue(fight.ids(9).isEmpty());
                assertTrue(fight.draws.containsKey(lv * 1000));
            }
            case 33 -> assertEquals(550 + lv * 25, duel(33, 21, lv).hitDamage(1, 9, 1));
            case 34 -> {
                m.act(1, 9);
                assertTrue(m.battle.state(9).actor().hasControl(1015));
                assertTrue(m.draws.containsKey(lv * 400));
                m.act(9, 1);
                assertEquals(1, m.battle.damages().getLast().targetId());
            }
            case 36 -> {
                m.act(1, 9);
                m.only(9, 8361200 + lv);
                assertEquals(171, m.battle.currentSpeed(9));
            }
            case 37 -> {
                var fight = duel(37, 13, lv);
                assertEquals(500 + lv * 25, fight.hitDamage(1, 9, 1));
                fight.only(9, 8371200 + lv);
            }
            case 38 -> {
                m.battle.setOnceAttribute(1, 220, 50000);
                m.act(1, 9);
                assertTrue(m.battle.state(9).actor().hasControl(1005));
                assertTrue(m.draws.containsKey(lv * 1000 + 1000));
            }
            case 40 -> {
                var fight = new Match(unit(1, NEUTRAL, ref), unit(9, NEUTRAL, 1, 1000), unit(10, NEUTRAL));
                fight.act(1, 9);
                assertEquals(2, fight.battle.damages().size());
                assertEquals(10, fight.battle.damages().getLast().targetId());
            }
            case 43 -> assertEquals(500 + lv * 50, duel(43, 20, lv).hitDamage(1, 9, 1));
            case 44 -> assertEquals(500 - lv * 50, duel(9, 44, lv).hitDamage(1, 9, 1));
            case 45 -> {
                var fight = new Match(unit(1, SAKURA, ref), unit(9, SAKURA));
                assertEquals(425 + lv * 25, fight.hitDamage(1, 9, 2));
            }
            case 47, 48 -> {
                int template = family == 47 ? NEUTRAL : SAKURA;
                var fight = new Match(unit(1, template, ref), unit(9, template));
                fight.act(1, 9);
                var hits = fight.battle.damages();
                assertEquals(2, hits.size());
                assertEquals(hits.getFirst().incoming() / 2, hits.getLast().incoming());
                assertTrue(fight.draws.containsKey(lv * 1000 + 1000));
            }
            case 49 -> assertEquals(4000 * lv, m.only(1, 8491100 + lv).value());
            default -> fail("缺少天赋断言 " + family);
        }
    }
}
