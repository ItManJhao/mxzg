/**
 * 伤害与受控监听的真实配置回归。夹具固定双方生命和随机抽样，检查实例归属、事件时点和到期。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class BattleDamageListenersTest extends HeroBattleProphetFixture {
    /** 同源的攻击与暴伤两项合计最多十个，替换须同时撤回旧属性。攻击前不消费实例。 */
    @Test
    void angerSharesLayerLimitAcrossAttributes() {
        var m = new Match(unit(1, 10105021, new Skill(101050214, 4)), unit(9, NEUTRAL));
        for (int i = 0; i < 6; i++) {
            m.battle.signal(171, 1, 9);
        }
        m.battle.setOnceAttribute(1, 207, 10000);
        assertEquals(990, m.hitDamage(1, 9, 1));
        assertEquals(5, m.ids(1).stream().filter(id -> id == 1214204).count());
        assertEquals(5, m.ids(1).stream().filter(id -> id == 1214304).count());
        assertEquals(2, m.battle.removals().size());
        m.battle.expireAt(100);
        assertEquals(500, m.hitDamage(1, 9, 1));
    }

    /** 187 的 target 是受击者，352 以攻击者失血折算，但一次性暴击写给 target。 */
    @Test
    void lastStandAddsCriticalToDamageTargetOnce() {
        var m = new Match(unit(1, 10405019, 50_000, 1000, new Skill(104050194, 1)),
                unit(9, 10405019));
        assertEquals(500, m.hitDamage(1, 9, 1));
        assertEquals(500L, m.battle.onceAttributes(9).get(207));
        assertFalse(m.battle.onceAttributes(1).containsKey(207));
        assertEquals(675, m.hitDamage(9, 1, 1));
        assertEquals(450, m.hitDamage(9, 1, 1));
    }

    /** 失血比例不足一个完整步长不进位，减伤按当前伤害乘比例后向零截断。 */
    @Test
    void unyieldingScalesWithMissingHealth() {
        var m = new Match(unit(1, 10505019, 50_000, 1000, new Skill(105050194, 2)),
                unit(9, 10505019, MAX_HP, 1010));
        assertEquals(425, m.hitDamage(9, 1, 1));
        var full = new Match(unit(1, 10505019, new Skill(105050194, 2)), unit(9, 10505019));
        assertEquals(500, full.hitDamage(9, 1, 1));
    }

    /** 351 只是标志，231 转移经 291 减免后的整笔伤害，第二档取表中 100。 */
    @Test
    void markerCarriesNoShieldAndShelterTransfersRemainder() {
        var m = new Match(unit(1, 10505019, new Skill(105050194, 2)),
                unit(2, 10505019, 49_000, 1000), unit(9, 10505019));
        m.round(1);
        assertEquals(0, m.only(2, 5194602).value());
        assertEquals(0, m.hitDamage(9, 2, 1));
        assertEquals(99_505, m.battle.state(1).hp());
        assertEquals(49_000, m.battle.state(2).hp());
        m.battle.expireAt(2);
        assertFalse(m.ids(2).contains(5194602));
    }

    /** 熊生命扣至零保留，下次严格溢出才消失，冷却三回合后重召。 */
    @Test
    void bearStaysAtZeroThenTransfersOnlyOverflow() {
        var m = new Match(unit(1, 10405020, new Skill(104050204, 1)),
                unit(2, 10405020, 90_000, 1000), unit(9, 10405020, MAX_HP, 80_000));
        m.round(1);
        assertEquals(20_000, m.only(1, 4204201).value());
        assertEquals(20_000, m.hitDamage(9, 2, 1));
        assertEquals(0, m.only(1, 4204201).value());
        assertEquals(MAX_HP, m.battle.state(1).hp());
        assertEquals(20_000, m.hitDamage(9, 2, 1));
        assertFalse(m.ids(1).contains(4204201));
        assertEquals(80_000, m.battle.state(1).hp());
        assertEquals(50_000, m.battle.state(2).hp());
        m.round(2);
        m.round(3);
        assertFalse(m.ids(1).contains(4204201));
        m.round(4);
        assertEquals(20_000, m.only(1, 4204201).value());
    }

    /** 同伤害编号沿用首次选中的最低血量比例，不能逐目标重新选人。 */
    @Test
    void bearProtectsOneTargetForSameDamageId() {
        var m = new Match(unit(1, 10405020, new Skill(104050204, 1)),
                unit(2, 10405020, 98_000, 1000), unit(9, 10405020, MAX_HP, 10_000));
        m.round(1);
        assertEquals(5000, m.hitDamage(9, 1, 1));
        assertEquals(2500, m.hitDamage(9, 2, 1));
        assertEquals(17_500, m.only(1, 4204201).value());
    }

    /** 第一目标已令小熊阵亡，第二目标计算失败时回滚宠物、召唤者生命、冷却与选人记录。 */
    @Test
    void bearCooldownRollsBackWithFailedAction() {
        var m = new Match(unit(1, 10405020, new Skill(104050204, 1)),
                unit(2, 10405020, 90_000, 1000), unit(9, 10405020, MAX_HP, 100_000));
        m.round(1);
        var bear = m.only(1, 4204201);
        assertThrows(IllegalStateException.class, () -> m.battle.ordinaryDamage(
                5081501, 9, List.of(2, 1), 1, false, 0, ELEMENTS, chance -> {
                    if (!m.battle.damages().isEmpty()) {
                        throw new IllegalStateException("第二目标计算失败");
                    }
                    return m.test(chance);
                }));
        assertEquals(bear, m.only(1, 4204201));
        assertTrue(m.battle.damages().isEmpty());
        assertEquals(MAX_HP, m.battle.state(1).hp());
        assertEquals(90_000, m.battle.state(2).hp());
        m.round(2);
        assertEquals(3, m.only(1, 4204201).expiresAt());
    }

    /** 104 仅覆盖本次防御读取，通用命中、暴击和后续攻击仍按战斗属性处理。 */
    @Test
    void ignoreDefenseStillRollsHitAndCritical() {
        var m = new Match(unit(1, 10505019, new Skill(105050193, 1)), unit(9, 10505019),
                unit(10, 10505019));
        m.round(2);
        m.battle.setOnceAttribute(9, 224, 500);
        m.battle.setOnceAttribute(10, 224, 500);
        m.battle.setOnceAttribute(10, 227, 10000);
        m.battle.setOnceAttribute(1, 207, 10000);
        m.act(1, 9);
        assertEquals(1, m.battle.damages().size());
        assertEquals(1650, m.battle.damages().getFirst().incoming());
        assertTrue(m.battle.ordinaryResults().getFirst().critical());
        assertTrue(m.battle.ordinaryResults().getLast().missed());
        assertFalse(m.battle.onceAttributes(9).containsKey(224));
        assertFalse(m.battle.onceAttributes(10).containsKey(224));
        m.battle.setOnceAttribute(9, 224, 500);
        assertEquals(250, m.hitDamage(1, 9, 1));
    }

    /** 111 沿用非负攻击基数，即便一次属性使攻击跌到负数也不能倒扣护盾。 */
    @Test
    void averageDamageNeverUsesANegativeCap() {
        var m = new Match(unit(1, 10505020, new Skill(105050203, 3)), unit(9, 10505020));
        m.round(2);
        m.battle.setOnceAttribute(1, 220, -10);
        m.act(1, 9);
        assertTrue(m.battle.damages().isEmpty());
        assertEquals(MAX_HP, m.battle.state(9).hp());
    }

    /** 111 的单人绝对值上限是攻击四倍，多人先均摊后各自封顶。 */
    @Test
    void averageDamageCapsEachEnemyIndependently() {
        var source = unit(1, 10505020, new Skill(105050203, 3));
        var single = new Match(source, unit(9, 10505020));
        single.round(2);
        single.act(1, 9);
        assertEquals(4000, single.battle.damages().getFirst().incoming());
        var pair = new Match(source, unit(9, 10505020), unit(10, 10505020));
        pair.round(2);
        pair.battle.setOnceAttribute(1, 207, 10000);
        pair.act(1, 9);
        assertEquals(List.of(3600L, 4000L), pair.battle.damages().stream()
                .map(HeroBattleHealingExecutor.Damage::incoming).sorted().toList());
    }

    /** 196 只在有可移除控制时清理控制与减益，然后自身消失，后续两项分别是攻击和免控。 */
    @Test
    void controlCleanseRequiresRemovableControlAndFiresOnce() {
        var m = new Match(unit(1, 10405017, new Skill(104050174, 1)), unit(9, 10405017));
        m.battle.applyBleed(5051303, 9, 1, m);
        m.battle.signal(185, 1, 9);
        m.only(1, 5051303);
        m.only(1, 4174101);
        m.battle.applyDizzy(1041301, 9, 1, m);
        assertEquals(List.of(4174201, 4174301), m.ids(1));
        assertEquals(525, m.hitDamage(1, 9, 1));
        m.battle.applyDizzy(1041301, 9, 1, m);
        m.only(1, 1041301);
        assertTrue(m.draws.containsKey(3325));
    }

    /** 601 按己方存活同系人数给携带者一次性破甲，解控与免控来自同一被动的 196。 */
    @Test
    void haloCountsLivingAlliesAndCleanseGrantsImmunity() {
        var m = new Match(unit(1, 10505020, new Skill(105050204, 1)), unit(2, 10505020),
                unit(3, NEUTRAL), unit(4, 10505020, 0, 1000), unit(9, 10505020));
        m.battle.signal(187, 1, 9);
        assertEquals(600L, m.battle.onceAttributes(1).get(203));
        assertTrue(m.battle.onceAttributes(9).isEmpty());
        m.battle.applyDizzy(1041301, 9, 1, m);
        m.only(1, 5204701);
        m.battle.applyDizzy(1041301, 9, 1, m);
        assertFalse(m.ids(1).contains(1041301));
        assertEquals(575, m.hitDamage(1, 9, 1));
        assertFalse(m.battle.onceAttributes(1).containsKey(203));
    }

    /** 170 随机选一名队友。1102 未命中或没有可移除状态时不加攻，成功时仅给净化对象加攻。 */
    @Test
    void afterAttackGrantsAttackOnlyOnSuccessfulCleanse() {
        var m = new Match(unit(1, 10505020, new Skill(105050204, 1)),
                unit(2, 10505020), unit(9, 10505020));
        m.pick = 1;
        m.battle.signal(170, 1, 1);
        assertTrue(m.ids(2).isEmpty());
        m.battle.applyBleed(5051303, 9, 2, m);
        m.rejectRate = 1000;
        m.battle.signal(170, 1, 1);
        assertEquals(List.of(5051303), m.ids(2));
        m.battle.signal(170, 1, 1);
        assertEquals(List.of(5204301), m.ids(2));
        assertFalse(m.ids(1).contains(5204301));
        assertEquals(525, m.hitDamage(2, 9, 1));
    }

    /** 雷暴替换同组状态及双方暗系伤害加成，首击没有按速度附伤。 */
    @Test
    void thunderstormOnlyAppliesStatusAndElementBonus() {
        var m = new Match(unit(1, 10505017, new Skill(105050173, 1)), unit(2, NEUTRAL),
                unit(9, 10505017));
        m.round(2);
        m.act(1, 9);
        assertEquals(1500, m.battle.damages().getFirst().incoming());
        m.only(1, 5173501);
        m.only(1, 5173601);
        m.only(9, 5173601);
        assertFalse(m.ids(2).contains(5173601));
        assertEquals(600, m.hitDamage(1, 9, 1));
    }

    /** 灵魂印记安装免伤、施疗、免控，阵亡时先查询印记再清理，施加者获得额外施疗。 */
    @Test
    void soulMarkUsesTableBonusesAndRunsBeforeDeathCleanup() {
        var m = new Match(unit(1, 10405014, new Skill(104050141, 4)),
                unit(2, 10405014, 10_000, 1000), unit(9, 10405014, MAX_HP, 100_000));
        m.round(1);
        m.act(1, 9);
        m.only(2, 4141304);
        m.battle.applyDizzy(1041301, 9, 2, m);
        assertTrue(m.draws.containsKey(2800));
        assertEquals(42_500, m.hitDamage(9, 2, 1));
        assertFalse(m.ids(2).contains(4141304));
        m.only(1, 4141604);
        m.act(1, 9);
        assertEquals(1470, m.battle.recoveries().getLast().reported());
        m.battle.expireAt(3);
        assertFalse(m.ids(1).contains(4141304));
        assertEquals(50_000, m.hitDamage(9, 1, 1));
    }
}
