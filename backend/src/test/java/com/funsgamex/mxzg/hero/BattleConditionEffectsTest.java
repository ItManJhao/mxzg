/**
 * 使用真实战斗夹具核对安装概率、目标上下文、血线临界和回合到期。验证实际属性与生命变化。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.*;

class BattleConditionEffectsTest extends HeroBattleProphetFixture {
    /** 181 的概率只判定一次，攻击事件只执行已安装的燃烧。 */
    @Test
    void rollsWhenInstalledAndNotOnEveryHit() {
        var m = new Match(unit(1, 10104016, new Skill(101040163, 2)), unit(9, NEUTRAL));
        m.only(1, 1163102);
        m.rejectRate = 4000;
        m.battle.signal(181, 1, 9);
        m.battle.signal(181, 1, 9);
        assertEquals(1, m.draws.get(4000));
        m.only(9, 1163202);
    }

    @Test
    void selectsSelfAfterMatchingEnemyJob() {
        var m = new Match(unit(1, NEUTRAL, new Skill(101050081, 4)), unit(13, 10105015));
        m.round(1);
        m.act(1, 13);
        m.only(1, 1081604);
        assertFalse(m.ids(13).contains(1081604));
    }

    /** 死亡回调先中断原目标。222 位于伤害子动作，在外层 restore 前不触发击杀回血。 */
    @Test
    void deathInterruptPrecedesNestedKillCheck() {
        var m = new Match(unit(1, NEUTRAL, 50000, 1000, new Skill(101050083, 4)),
            unit(9, NEUTRAL, 1, 1000), unit(10, NEUTRAL));
        m.round(2);
        m.act(1, 9);
        assertTrue(m.battle.state(9).actor().isDead());
        assertEquals(50000, m.battle.state(1).hp());
        assertFalse(m.battle.onceAttributes(1).containsKey(220));
        var live = new Match(unit(1, NEUTRAL, 50000, 1000, new Skill(101050083, 4)), unit(9, NEUTRAL));
        live.round(2);
        live.act(1, 9);
        assertEquals(50000, live.battle.state(1).hp());
        assertFalse(live.battle.onceAttributes(1).containsKey(220));
    }

    /** 高血线含等号，低一滴就改为依次减甲、减抗。 */
    @Test
    void highAndLowHpBranchesAreExclusive() {
        var m = new Match(unit(1, 10105015, new Skill(101050154, 4)),
            unit(9, NEUTRAL, 70000, 1000), unit(10, NEUTRAL, 69999, 1000));
        m.battle.signal(187, 1, 9);
        assertEquals(2500L, m.battle.onceAttributes(1).get(270));
        assertTrue(m.ids(9).isEmpty());
        m.battle.signal(187, 1, 10);
        assertEquals(List.of(1154604, 1154704), m.ids(10));
    }

    @Test
    void equalSpeedUsesTheLeadingPair() {
        var m = new Match(unit(1, 10105022, new Skill(101050224, 4)), unit(9, NEUTRAL));
        m.battle.setOnceAttribute(9, 101, 199);
        m.round(1);
        m.only(1, 1224304);
        m.only(1, 1224504);
        assertFalse(m.ids(1).contains(1224404));
    }

    @Test
    void criticalListenerInstallsTwoRoundDamageOnCarrier() {
        var m = new Match(unit(1, 10303003, new Skill(103030033, 2)), unit(2, NEUTRAL), unit(9, NEUTRAL));
        m.battle.signal(175, 9, 2);
        assertFalse(m.ids(9).contains(3033202));
        m.battle.signal(175, 9, 1);
        m.only(9, 3033202);
        m.round(1);
        long damage = MAX_HP - m.battle.state(9).hp();
        assertTrue(damage > 0);
        m.round(2);
        assertEquals(MAX_HP - 2 * damage, m.battle.state(9).hp());
        assertEquals(List.of(3033102), m.ids(9));
    }

    @Test
    void expiresSelfAttackInTheSameRound() {
        var m = new Match(unit(1, 10405004, new Skill(104050041, 4)), unit(9, NEUTRAL), unit(10, NEUTRAL));
        m.round(1);
        m.act(1, 9);
        assertEquals(1, m.only(1, 4041404).expiresAt());
        m.battle.expireAt(1);
        assertFalse(m.ids(1).contains(4041404));
    }

    /** 188 没有后继；零属性键不产生任何实际攻击变化，后两级的同级属性只应用一次。 */
    @ParameterizedTest
    @ValueSource(ints = {1, 2, 3})
    void inertAttackListenerDoesNotDispelOnHit(int level) {
        var m = new Match(unit(1, 10405018, new Skill(104050184, level)), unit(9, 10405018));
        m.only(1, 4184100 + level);
        long expected = switch (level) {
            case 1 -> 500;
            case 2 -> 515;
            default -> 525;
        };
        assertEquals(expected, m.hitDamage(1, 9, 1));
        assertEquals(expected, m.hitDamage(1, 9, 1));
    }

    @Test
    void appliesBothArmorChangesWithoutExtraRoll() {
        var m = new Match(unit(1, 10503001, new Skill(105030013, 2)), unit(9, NEUTRAL));
        m.battle.signal(181, 1, 9);
        m.only(1, 5013202);
        // 首组重选本人后，空选择器继承更新后的上下文。
        m.only(1, 5013302);
        assertFalse(m.ids(9).contains(5013302));
        assertFalse(m.draws.containsKey(2500));
    }

    /** 170 没有后继，开场同级的一次性属性不会在每次使用技能时重装。 */
    @Test
    void openingOneShotDoesNotRearm() {
        var m = new Match(unit(1, 10505017, new Skill(105050174, 4)), unit(9, NEUTRAL));
        assertEquals(2000L, m.battle.onceAttributes(1).get(270));
        m.hitDamage(1, 9, 1);
        m.battle.signal(170, 1, 9);
        assertFalse(m.battle.onceAttributes(1).containsKey(270));
    }
}
