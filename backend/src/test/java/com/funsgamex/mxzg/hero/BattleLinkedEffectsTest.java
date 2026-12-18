/**
 * 保护、印记和条件附伤的真实战场回归。核对实例归属、伤害先后、撤销及到期后的真实属性。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.*;

class BattleLinkedEffectsTest extends HeroBattleProphetFixture {
    /** 庇护选攻击最高的两位友军，即使自己攻击更高也不得占位。 */
    @ParameterizedTest
    @CsvSource({"4,5500", "6,6000"})
    void shelterExcludesCasterAndUnwindsBothGroups(int level, int rate) {
        var m = new Match(unit(1, 10105007, MAX_HP, 4000, new Skill(101050071, level)),
            unit(2, NEUTRAL), unit(3, NEUTRAL, MAX_HP, 2000), unit(4, NEUTRAL, MAX_HP, 3000), unit(9, NEUTRAL));
        m.round(1);
        m.act(1, 9);
        assertTrue(m.ids(2).isEmpty());
        assertEquals(List.of(1071500 + level, 1071600 + level, 1071800 + level), m.ids(1));
        for (int friend : List.of(3, 4)) {
            assertEquals(List.of(1071200 + level, 1071300 + level, 1071400 + level, 1071700 + level), m.ids(friend));
            assertEquals(1, m.only(friend, 1071200 + level).sourceId());
        }
        m.hitDamage(9, 3, 1);
        var hits = m.battle.damages();
        assertEquals(List.of(1, 3), hits.stream().map(d -> d.targetId()).toList());
        long total = hits.getFirst().incoming() + hits.getLast().incoming();
        assertTrue(total > 0);
        assertEquals(total * rate / 10_000, hits.getFirst().incoming());
        m.battle.dispel(3, 0);
        m.hitDamage(9, 3, 1);
        assertEquals(3, m.battle.damages().size());
        m.round(3);
        for (int id : List.of(1, 3, 4)) {
            assertTrue(m.ids(id).isEmpty());
        }
    }

    /** 亚瑟对最高攻击友军先解除控制再按施法者生命上限回复，独立自身属性不附加庇护实例。 */
    @Test
    void shelterCleansesAndHealsOneAlly() {
        var m = new Match(unit(1, 10205009, new Skill(102050093, 6)), unit(2, NEUTRAL, 60_000, 1200),
            unit(3, NEUTRAL), unit(9, NEUTRAL));
        m.round(2);
        m.battle.applyDizzy(1041301, 9, 2, m);
        assertTrue(m.battle.state(2).actor().hasControl(1005));
        m.act(1, 9);
        assertFalse(m.battle.state(2).actor().hasControl(1005));
        assertEquals(65_000, m.battle.state(2).hp());
        assertEquals(List.of(2093206, 2093406, 2093506), m.ids(2));
        assertEquals(List.of(2093606, 2093706), m.ids(1));
        assertTrue(m.ids(3).isEmpty());
    }

    /** 林之印每层强化自己。第三层触发易伤后才刷新降甲，另一施法者不计入层数。 */
    @Test
    void forestThresholdUsesOnlySameSource() {
        var passive = new Skill(101050204, 6);
        var m = new Match(unit(1, 10105020, passive), unit(2, 10105020, passive), unit(9, NEUTRAL));
        m.round(1);
        m.battle.signal(181, 1, 9);
        m.battle.signal(182, 2, 9);
        m.battle.signal(182, 1, 9);
        assertFalse(m.ids(1).contains(1204506));
        m.battle.signal(181, 1, 9);
        assertEquals(3, m.ids(1).stream().filter(id -> id == 1204406).count());
        assertEquals(4, m.ids(9).stream().filter(id -> id == 1204306).count());
        assertEquals(9, m.only(1, 1204506).sourceId());
        assertTrue(m.only(1, 1204506).instanceId() < m.only(9, 1204606).instanceId());
        m.battle.signal(181, 1, 9);
        assertEquals(5, m.ids(9).stream().filter(id -> id == 1204306).count());
        m.only(1, 1204506);
    }

    /** 火印只在眩晕目标身上出现，由下个攻击者消耗并获得治疗。附伤上限只截取最大生命部分。 */
    @ParameterizedTest
    @CsvSource({"1000,5300", "2000,9600"})
    void fireMarkFollowsStunAndHealsAttacker(long attack, long expected) {
        var m = new Match(unit(1, 10105023, MAX_HP, attack, new Skill(101050233, 1)),
            unit(2, NEUTRAL, 50_000, 1000), unit(9, NEUTRAL));
        m.round(2);
        m.battle.applyDizzy(1041301, 1, 9, m);
        m.act(1, 9);
        assertEquals(expected, m.battle.damages().getFirst().incoming());
        m.only(9, 1233401);
        m.act(2, 9);
        assertEquals(50_200, m.battle.state(2).hp());
        var heal = m.battle.recoveries().getFirst();
        assertEquals(1233401, heal.buffId());
        assertEquals(1, heal.sourceId());
        assertEquals(2, heal.targetId());
        assertFalse(m.ids(9).contains(1233401));
        m.round(3);
        m.act(2, 9);
        assertEquals(1, m.battle.recoveries().size());
    }

    /** 第一组先打副目标，必须在火印回调前写入其真实扣盾后伤害。 */
    @Test
    void splitSecondaryHitConsumesFireMark() {
        var m = new Match(unit(1, 10105023, new Skill(101050233, 1)),
            unit(2, 10405018, 50_000, 1000, new Skill(104050181, 3)), unit(9, 10405018), unit(10, 10405018));
        m.round(2);
        m.pick = 1;
        m.battle.applyDizzy(1041301, 1, 10, m);
        m.act(1, 10);
        m.only(10, 1233401);
        m.round(3);
        m.round(4);
        m.act(2, 9);
        var secondary = m.battle.damages().get(1);
        assertEquals(4181203, secondary.buffId());
        assertEquals(10, secondary.targetId());
        assertEquals(50_000 + secondary.incoming() / 5, m.battle.state(2).hp());
        assertFalse(m.ids(10).contains(1233401));
    }

    @Test
    void noStunNoFireMark() {
        var m = new Match(unit(1, 10105023, new Skill(101050233, 3)), unit(9, NEUTRAL));
        m.round(2);
        m.act(1, 9);
        assertFalse(m.ids(9).contains(1233403));
    }

    /** 双星结界按存活持有者分摊；不可驱散，施法者解除只触发一次群疗与免控增量。 */
    @Test
    void wardSplitsAndHealsOnlyWhenSelfEntryExpires() {
        var m = new Match(unit(1, 10405005, 60_000, 1000, new Skill(104050053, 6)),
            unit(2, NEUTRAL, 60_000, 1000), unit(9, NEUTRAL));
        m.round(2);
        m.act(1, 9);
        m.hitDamage(9, 2, 1);
        assertEquals(2, m.battle.damages().size());
        assertEquals(m.battle.state(1).hp(), m.battle.state(2).hp());
        long hp = m.battle.state(2).hp();
        assertTrue(hp < 60_000);
        m.battle.dispel(2, 0);
        assertTrue(m.battle.recoveries().isEmpty());
        m.only(1, 4053306);
        m.only(2, 4053306);
        m.only(2, 4053206);
        m.round(4);
        assertFalse(m.ids(2).contains(4053206));
        m.round(5);
        assertEquals(2, m.battle.recoveries().size());
        for (int id : List.of(1, 2)) {
            assertEquals(hp + 1300, m.battle.state(id).hp());
            assertEquals(List.of(4053506), m.ids(id));
        }
    }

    /** 队友的结界随阵亡移除，不提前结算施法者的后继。 */
    @Test
    void wardOnFallenAllyCannotFireTheCastersRemovalAction() {
        var m = new Match(unit(1, 10405005, 60_000, 1000, new Skill(104050053, 6)),
            unit(2, NEUTRAL, 100, 1000), unit(9, NEUTRAL));
        m.round(2);
        m.act(1, 9);
        m.hitDamage(9, 2, 1);
        assertEquals(0, m.battle.state(2).hp());
        assertTrue(m.battle.recoveries().isEmpty());
        m.only(1, 4053306);
        m.round(5);
        assertEquals(1, m.battle.recoveries().size());
        assertEquals(1, m.battle.recoveries().getFirst().targetId());
    }

    /** 不同来源在同一人身上的偷速分别返还，不能误清幸存者的实例。 */
    @Test
    void fallenThiefOnlyUnwindsItsOwnSpeedTransfer() {
        var m = new Match(unit(1, 10405017, 100, 1000, new Skill(104050171, 1)),
            unit(2, 10405017, new Skill(104050171, 3)), unit(9, 10405017));
        m.round(1);
        m.act(1, 9);
        m.act(2, 9);
        assertEquals(258, m.battle.currentSpeed(1));
        assertEquals(297, m.battle.currentSpeed(2));
        assertEquals(38, m.battle.currentSpeed(9));
        m.hitDamage(9, 1, 1);
        assertEquals(199, m.battle.currentSpeed(1));
        assertEquals(297, m.battle.currentSpeed(2));
        assertEquals(95, m.battle.currentSpeed(9));
        assertEquals(List.of(4171303), m.ids(9));
        m.round(3);
        assertEquals(198, m.battle.currentSpeed(2));
        assertEquals(191, m.battle.currentSpeed(9));
    }

    /** 受术者持有唯一实例。驱散、到期和任一方阵亡都对两侧撤销一次。 */
    @ParameterizedTest
    @ValueSource(strings = {"dispel", "expire", "source", "target"})
    void speedStealMustRefundBothEnds(String cause) {
        var m = new Match(unit(1, 10405017, 100, 1000, new Skill(104050171, 3)),
            unit(9, 10405017, 2900, 1000));
        m.round(1);
        m.act(1, 9);
        m.only(9, 4171303);
        assertEquals(298, m.battle.currentSpeed(1));
        assertEquals(95, m.battle.currentSpeed(9));
        switch (cause) {
            case "dispel" -> m.battle.dispel(9, 0);
            case "expire" -> m.round(3);
            case "source" -> m.hitDamage(9, 1, 1);
            case "target" -> m.hitDamage(1, 9, 1);
        }
        assertEquals(199, m.battle.currentSpeed(1));
        assertEquals(191, m.battle.currentSpeed(9));
        assertTrue(m.ids(9).isEmpty());
        assertEquals(1, m.battle.removals().size());
        assertEquals(cause.equals("source") || cause.equals("target") ? "death" : cause,
            m.battle.removals().getFirst().reason());
    }

    /** 反伤会在子动作前完成阵亡清理，已倒下的施法者不可再次建立双端偷速。 */
    @Test
    void reflectionCannotLeaveAnOrphanedSpeedSteal() {
        var m = new Match(unit(1, 10405017, 100, 1000, new Skill(104050171, 1)),
            unit(2, NEUTRAL, MAX_HP, 2000), unit(3, NEUTRAL, MAX_HP, 2000),
            unit(9, GENESIS, new Skill(104050151, 2)));
        m.round(1);
        m.act(9, 1);
        m.act(1, 9);
        assertTrue(m.battle.state(1).actor().isDead());
        assertFalse(m.battle.buffs(9).stream().anyMatch(e -> e.spec().type() == 159));
    }

    /** 只随机一次。三段逐段按实时速度追加伤害，眩晕子动作始终继承该目标。 */
    @Test
    void allSpeedHitsAndStunsUseSameTarget() {
        var m = new Match(unit(1, 10505017, new Skill(105050171, 1)), unit(9, 10505017), unit(10, 10505017));
        m.round(1);
        m.act(1, 9);
        var hits = m.battle.damages();
        var base = List.of(1000, 1200, 1500);
        assertEquals(3, hits.size());
        for (int i = 0; i < 3; ++i) {
            assertEquals(hits.getFirst().targetId(), hits.get(i).targetId());
            assertEquals(base.get(i) + (long) (base.get(i) * (199D / 6199D)), hits.get(i).incoming());
        }
        m.only(hits.getFirst().targetId(), 5171501);
        assertEquals(3, m.draws.get(1500));
    }
}
