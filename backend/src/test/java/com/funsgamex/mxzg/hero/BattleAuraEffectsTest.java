/**
 * 用正式动作表验证光环和面板分工、触发者身份、驱散成功集合及职业继承。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.hero.HeroBattleTargetUtils.Plan;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.*;

class BattleAuraEffectsTest extends HeroBattleProphetFixture {
    /** 25 是过滤，不以其他元素补满。0 在友军选择之后才会排掉自己。 */
    @Test
    void selectsOnlySpecifiedElementInDeclaredOrder() {
        var source = target(1, 4);
        var friend = target(2, 4);
        var other = target(3, 1);
        var living = List.of(source, friend, other);
        var filtered = new Plan(1, List.of(2, 4, 0, 25), 6, List.of(4));
        var initial = new Plan(2, List.of(2, 4, 25), 6, List.of(1));
        var changed = new Plan(3, List.of(0, 2, 4, 25), 12, List.of(4));
        assertEquals(List.of(friend), HeroBattleTargetUtils.select(filtered, source, living, List.of(), false, n -> 0));
        assertEquals(List.of(other), HeroBattleTargetUtils.select(initial, source, living, List.of(), false, n -> 0));
        assertEquals(List.of(source, friend), HeroBattleTargetUtils.select(changed, source, living, List.of(source), false, n -> 0));
        assertThrows(IllegalArgumentException.class, () -> new Plan(4, initial.selectors(), 6, List.of(4)));
        assertThrows(IllegalArgumentException.class, () -> new Plan(5, filtered.selectors(), 6, List.of(1)));
    }

    private static HeroBattleTargetUtils.Unit target(int id, int element) {
        return new HeroBattleTargetUtils.Unit(id, 1, id, 10, 10, 10, null, null, null, 1, element);
    }

    /** 替补在入场后才施加同系光环，回合首上限五层，阵亡仅撤掉自身提供的增益。 */
    @Test
    void reserveAuraIsBoundToItsSource() {
        var reserve = unit(1, 10105023, 400, 1000, new Skill(101050234, 1));
        var helper = new Unit(17, 1, 10105023, 100, 5, 5, HeroBattleChapterScenario.RESERVE_POSITION,
                reserve.attributes(), reserve.opening(), reserve.skills());
        var m = new Match(unit(1, NEUTRAL, 0, 1000), unit(2, NEUTRAL), unit(3, 10405005), helper, unit(9, NEUTRAL));
        assertFalse(m.ids(2).contains(1234101));
        for (int round = 1; round <= 6; round++) {
            m.battle.beginRound(round, m.order, ELEMENTS, m, Map.of(17, helper));
            assertEquals(17, m.only(2, 1234101).sourceId());
            assertFalse(m.ids(3).contains(1234101));
            assertEquals(Math.min(round, 5), m.ids(17).stream().filter(id -> id == 1234301).count());
        }
        m.hitDamage(9, 17, 1);
        assertTrue(m.battle.state(17).actor().isDead());
        assertFalse(m.ids(2).contains(1234101));
        assertEquals(500, m.hitDamage(2, 9, 1));
    }

    /** 静态血量、攻击与速度均只入面板。死亡监听在两根与属性子链中复用同一实例。 */
    @Test
    void panelAbsorptionLeavesExactlyOneDeathTrigger() {
        var panel = new HashMap<Integer, Long>();
        RULES.contribute(10505018, 8, 1, (k, v) -> panel.merge(k, v, Long::sum));
        assertEquals(Map.of(102, 4000L, 201, 2000L, 204, 1500L), panel);
        var m = new Match(unit(1, 10505018, 80, 1000, new Skill(105050182, 3)),
                unit(2, NEUTRAL), unit(9, NEUTRAL), unit(10, NEUTRAL));
        assertEquals(List.of(5182403), m.ids(1));
        assertEquals(MAX_HP, m.battle.state(1).maxHp());
        m.round(1);
        m.hitDamage(9, 1, 1);
        for (int target : List.of(9, 10)) {
            assertEquals(3, m.only(target, 5182503).expiresAt());
        }
        m.round(3);
        assertTrue(m.battle.damages().stream().anyMatch(hit -> hit.buffId() == 5182503));
    }

    /** 数字 3 不入面板。群疗以暴击携带者的当次初始伤害为基准，包括过量伤害。 */
    @ParameterizedTest
    @ValueSource(ints = {1, 2, 3})
    void criticalCarrierHealsFromItsOwnDamage(int level) {
        var support = unit(1, 10505018, 50_000, 200, new Skill(105050184, level));
        assertFalse(support.skills().getFirst().countStats());
        var hitter = unit(2, NEUTRAL, 20_000, 2000);
        var stats = new HashMap<>(hitter.attributes());
        stats.put(207, 10000L);
        var m = new Match(support, new Unit(2, 1, NEUTRAL, 100, 5, 5, 2, stats, hitter.opening(), hitter.skills()),
                unit(9, NEUTRAL, 1, 1000), unit(10, NEUTRAL));
        m.round(1);
        m.act(2, 9);
        long damage = m.battle.damages().getFirst().incoming();
        assertTrue(damage > 1);
        var healing = m.battle.recoveries();
        assertEquals(2, healing.size());
        assertTrue(healing.stream().allMatch(r -> r.sourceId() == 2 && r.buffId() == 5184200 + level
                && r.base() == damage * (level + 1) / 20));
        m.battle.signal(174, 2, 10);
        assertEquals(2, m.battle.recoveries().size());
    }

    /** 113 的生命附伤不计入暴击群疗，111 的副目标按本击、主目标按整组计算。 */
    @ParameterizedTest
    @ValueSource(ints = {101050233, 104050181})
    void criticalHealingUsesInitialDamage(int id) {
        var support = unit(1, 10505018, 50_000, 200, new Skill(105050184, 1));
        int template = id / 10;
        boolean split = id == 104050181;
        var hitter = unit(2, template, 20_000, 1000, new Skill(id, split ? 3 : 1));
        var stats = new HashMap<>(hitter.attributes());
        stats.put(207, 10000L);
        var m = new Match(support, new Unit(2, 1, template, 100, 5, 5, 2, stats, hitter.opening(), hitter.skills()),
            unit(9, template), unit(10, template));
        m.round(split ? 1 : 2);
        if (split) {
            m.battle.state(10).actor().treatment(100);
            m.battle.art(new HeroBattleEventProcessor.Invocation(1, 10011201, 10, 10));
        }
        m.act(2, 9);
        var hits = m.battle.damages();
        var healed = m.battle.recoveries().stream().filter(r -> r.targetId() == 1).map(r -> r.base()).toList();
        if (split) {
            assertEquals(4, hits.size());
            long single = hits.getFirst().incoming();
            assertEquals(20, hits.getFirst().absorbed());
            assertEquals(List.of(single / 10, (single * 2 - 20) / 10, single / 10, single * 2 / 10), healed);
        } else {
            assertEquals(1, hits.size());
            assertEquals(List.of((hits.getFirst().incoming() - 3000) / 10), healed);
        }
    }

    /** 永久反击被动在阵亡时保留，复活后同一实例必须能再次触发。 */
    @Test
    void revivedHeroKeepsItsPassive() {
        var m = new Match(unit(1, NEUTRAL, MAX_HP, 200),
            unit(9, 10205009, 100, 1000, new Skill(102050094, 4)),
            unit(10, 10105010, new Skill(101050103, 1)));
        m.round(1);
        var listener = m.only(9, 2094104);
        m.act(1, 9);
        assertTrue(m.battle.state(9).actor().isDead());
        m.round(2);
        m.act(10, 1);
        assertFalse(m.battle.state(9).actor().isDead());
        assertEquals(listener, m.only(9, 2094104));
        m.act(1, 9);
        assertEquals(2095504, m.battle.damages().getLast().buffId());
    }

    /** 同一后排只有一个目标有可移除增益，移除首项才把该目标交给流血。 */
    @Test
    void bleedOnlyFollowsRemovedGain() {
        var m = new Match(unit(1, 10505020, new Skill(105050201, 1)),
                unit(13, 10405005, new Skill(104050051, 5)), unit(14, NEUTRAL));
        m.round(1);
        m.act(13, 1);
        m.battle.dispel(14, 1);
        assertTrue(m.ids(13).containsAll(List.of(4051405, 4051505)));
        m.act(1, 13);
        assertFalse(m.ids(13).contains(4051405));
        m.only(13, 4051505);
        m.only(13, 5201401);
        assertFalse(m.ids(14).contains(5201401));
    }

    /** 即使没有可净化的负面状态，后续同组增益仍生效。战士额外保留独立的暴击组。 */
    @ParameterizedTest
    @ValueSource(ints = {4, 5, 6})
    void classBonusAndCleanse(int level) {
        var m = new Match(unit(1, 10405005, new Skill(104050051, level)),
                unit(2, NEUTRAL), unit(9, 10505004, new Skill(105050041, 4)));
        m.round(1);
        m.act(9, 2);
        assertTrue(m.ids(2).contains(5041504));
        m.battle.dispel(1, 3);
        m.act(1, 9);
        assertFalse(m.ids(2).contains(5041504));
        assertFalse(m.ids(2).contains(5041804));
        m.only(2, 4051500 + level);
        m.only(2, 4051700 + level);
        m.only(2, 4051800 + level);
        assertFalse(m.ids(1).contains(4051700 + level));
    }
}
