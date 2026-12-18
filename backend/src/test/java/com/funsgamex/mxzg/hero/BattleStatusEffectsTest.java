/**
 * 条件状态及概率回归。沿真实技能计划出手，用固定抽样核对入口概率、处理器抗性和后续动作。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleHealingExecutor.Damage;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.*;

class BattleStatusEffectsTest extends HeroBattleProphetFixture {
    /** 封魂可先挂在活人身上，诅咒没有专属抗性。入口失败不再抽，处理器失败不挂状态。 */
    @ParameterizedTest
    @CsvSource({"105050171,4,1,328,3000", "104050173,1,2,328,4000",
        "105050093,4,2,1207,5800", "105050093,6,2,1207,8000"})
    void checksBothRollsBeforeInstallation(int skill, int level, int round, int status, int chance) {
        for (int rejected : List.of(1, 2, 3)) {
            var m = new Match(unit(1, NEUTRAL, new Skill(skill, level)), unit(9, NEUTRAL));
            m.round(round);
            m.rejectRate = chance;
            m.rejectDraw = rejected;
            m.act(1, 9);
            assertEquals(Math.min(2, rejected), m.draws.get(chance));
            assertEquals(rejected == 3, m.battle.buffs(9).stream().anyMatch(e -> e.spec().type() == status));
            if (status == 1207) {
                assertEquals(rejected == 3, m.ids(9).contains(5093604));
                assertEquals(1, m.draws.get(level == 4 ? 3000 : 4000));
            }
        }
    }

    /** 受击指定技继承攻击者，感电第二抽独立于第一抽，并应用抗性 324。 */
    @Test
    void counterRollsElectricityTwiceAgainstAttacker() {
        for (boolean resist : List.of(false, true)) {
            var m = new Match(unit(1, NEUTRAL), unit(2, NEUTRAL), unit(9, NEUTRAL, new Skill(104050094, 4)));
            m.round(1);
            m.battle.setOnceAttribute(1, 324, 2000);
            m.rejectRate = resist ? 4000 : -1;
            m.rejectDraw = 1;
            m.act(1, 9);
            assertEquals(1, m.draws.get(5000));
            assertEquals(1, m.draws.get(4000));
            assertEquals(!resist, m.ids(1).contains(4095304));
            assertTrue(m.ids(2).isEmpty());
        }
    }

    /** 先对全组抽基础控制，再对已有状态的目标追加抽。额外冰冻失败不影响同级一次性降防。 */
    @ParameterizedTest
    @CsvSource({"102050223,1202,4000,6000,2223304", "104050063,1204,4500,2666,4063304"})
    void rollsConditionalControlAfterBaseAndBeforeNewMark(int skill, int status, int base, int extra, int primary) {
        var m = new Match(unit(1, NEUTRAL, new Skill(skill, 4)), unit(9, NEUTRAL), unit(10, NEUTRAL));
        m.round(2);
        m.battle.state(9).actor().control(status, true);
        m.rejectRate = extra;
        m.rejectDraw = 1;
        m.act(1, 9);
        assertEquals(2, m.draws.get(base));
        assertEquals(1, m.draws.get(extra));
        m.only(9, primary);
        m.only(10, primary);
        if (status == 1202) {
            assertEquals(-1500L, m.battle.onceAttributes(9).get(202));
            assertFalse(m.battle.onceAttributes(10).containsKey(202));
        } else {
            m.only(10, 4063604);
        }
    }

    /** 第二项 1206 也满足 219；伤害结束后用原始暴击值回血，叠加项为攻击 201。 */
    @ParameterizedTest
    @ValueSource(ints = {1203, 1206})
    void eitherStateGrantsCritThenRecoveryAndAttack(int status) {
        var m = new Match(unit(1, NEUTRAL, 50_000, 1000, new Skill(103050083, 4)), unit(9, NEUTRAL));
        m.round(2);
        m.battle.state(9).actor().control(status, true);
        m.act(1, 9);
        assertTrue(m.battle.ordinaryResults().getFirst().critical());
        assertEquals(6358, m.battle.damages().getFirst().incoming());
        assertEquals(53179, m.battle.state(1).hp());
        m.only(1, 3083804);
        assertEquals(505, m.hitDamage(1, 9, 1));
    }

    /** 两个目标符合条件时只重选一次自己。先自身受击，再添加一次性攻击，最后原组依次受击。 */
    @Test
    void preservesRepeatedDamageInSelfBranchAndOuterGroup() {
        var m = new Match(unit(1, NEUTRAL, new Skill(103050103, 6)), unit(9, NEUTRAL), unit(10, NEUTRAL));
        m.round(2);
        m.battle.state(9).actor().control(1203, true);
        m.battle.state(10).actor().control(1206, true);
        m.act(1, 9);
        var hits = m.battle.damages();
        assertEquals(List.of(1, 9, 10), hits.stream().map(Damage::targetId).toList());
        assertEquals(List.of(1905L, 1460L, 1270L), hits.stream().map(Damage::incoming).toList());
    }

    /** 普攻替换沿用被动等级；多次眩晕只产生一层自增益。倍率和控制均取现表。 */
    @ParameterizedTest
    @CsvSource({"4,1100,2000", "5,1250,2000", "6,1400,2500"})
    void replacesAttackAndReselectsSelfOnce(int level, int damage, int rate) {
        var m = team(unit(1, NEUTRAL, new Skill(103050152, level)));
        m.round(1);
        m.act(1, 9);
        assertEquals(103050155, m.battle.state(1).actor().generalAttack().skillId());
        assertEquals(4, m.draws.get(rate));
        assertEquals(4, m.battle.damages().size());
        assertTrue(m.battle.damages().stream().allMatch(d -> d.incoming() == damage));
        m.only(1, 3155500 + level);
    }

    /** 替换普攻的先回血后死亡检查必须保留，同一目标的封魂不能被死亡中断吞掉。 */
    @Test
    void lethalReplacementHealsThenSeals() {
        var m = new Match(unit(1, NEUTRAL, 50_000, 1000, new Skill(101050134, 4)),
            unit(9, NEUTRAL, 1, 1000), unit(10, NEUTRAL));
        m.round(1);
        m.act(1, 9);
        assertEquals(50_390, m.battle.state(1).hp());
        assertEquals(2, m.draws.get(3000));
        m.only(9, 1135604);
    }

    /** 超过万分比的 162 直接生效；219 即使石化已命中也不通过零概率。 */
    @Test
    void guaranteesReplacementAndNeverTriggersZeroChance() {
        var m = new Match(unit(1, NEUTRAL, new Skill(105050042, 6)), unit(9, NEUTRAL), unit(10, NEUTRAL));
        m.round(1);
        m.act(1, 9);
        assertEquals(105050045, m.battle.state(1).actor().generalAttack().skillId());
        m.only(9, 5042406);
        m.only(10, 5042406);
        assertFalse(m.ids(1).contains(5042706));
    }

    /** 感电附加一次性易伤；未标记时按原表倍率执行，伤害转治疗与独立沉默都能触发。 */
    @ParameterizedTest
    @CsvSource({"4,1600", "5,1920", "6,2300"})
    void recoversFromInitialDamageAndRollsSilenceSeparately(int level, int incoming) {
        var m = new Match(unit(1, NEUTRAL, 50_000, 1000, new Skill(104050091, level)), unit(9, NEUTRAL));
        m.round(1);
        m.act(1, 9);
        assertEquals(incoming, m.battle.damages().getFirst().incoming());
        assertEquals(incoming * 3 / 10, m.battle.recoveries().getFirst().actual());
        m.only(9, 4091700 + level);
    }

    /** 被动入口没有继承目标。第一根明确选自己，第二根空选人不能装主动监听。 */
    @Test
    void emptyOpeningRootDoesNotInheritPreviousTarget() {
        var m = new Match(unit(1, NEUTRAL, new Skill(105050174, 4)), unit(9, NEUTRAL));
        m.round(1);
        assertFalse(m.ids(1).contains(5174604));
        m.battle.signal(182, 1, 9);
        assertFalse(m.ids(9).contains(5174704));
        m.battle.signal(181, 1, 9);
        m.only(9, 5174504);
    }

    /** 同批 171 监听中，感电先致死清除冰冻，后续不得再扣已经移除的冰冻实例。 */
    @Test
    void lethalShockInvalidatesPendingFreeze() {
        var m = new Match(unit(1, NEUTRAL, new Skill(104050063, 4)),
                unit(2, NEUTRAL, new Skill(102050223, 4)), unit(3, NEUTRAL),
                unit(9, NEUTRAL, 4100, 1000));
        m.round(2);
        m.act(1, 9);
        m.act(2, 9);
        assertEquals(1100, m.battle.state(9).hp());
        m.act(3, 9);
        assertTrue(m.battle.state(9).actor().isDead());
        assertFalse(m.battle.state(9).actor().hasControl(1004));
    }

    /** 封魂随存活者正常到期，阵亡者不进入普通过期队列，跨回合仍不能复活。 */
    @Test
    void sealSoulSurvivesDeathButExpiresOnLiving() {
        for (boolean killed : List.of(true, false)) {
            var m = new Match(unit(1, NEUTRAL, new Skill(104050173, 1)), unit(2, NEUTRAL, MAX_HP, MAX_HP * 5),
                    unit(9, NEUTRAL), unit(10, NEUTRAL, new Skill(104050143, 4)));
            m.round(2);
            m.act(1, 9);
            m.only(9, 4173301);
            if (killed) {
                m.hitDamage(2, 9, 1);
                assertEquals(0, m.battle.state(9).hp());
            }
            m.round(4);
            assertEquals(killed, m.ids(9).contains(4173301));
            m.act(10, 1);
            assertEquals(killed, m.battle.state(9).actor().isDead());
        }
    }

    /** 无抗性减益走两次判定，受 152 免疫阻止，不受 153 免控阻止，也不能触发控制事件。 */
    @Test
    void passiveSealUsesDebuffImmunityAndDoesNotReportControl() {
        var m = new Match(unit(1, NEUTRAL, new Skill(105050174, 1)), unit(9, NEUTRAL), unit(10, NEUTRAL));
        m.round(1);
        m.battle.state(9).actor().control(152, true);
        m.battle.state(10).actor().control(153, true);
        m.battle.signal(181, 1, 9);
        assertFalse(m.battle.state(9).actor().hasControl(1007));
        assertEquals(1, m.draws.get(4000));
        m.battle.signal(181, 1, 10);
        assertTrue(m.battle.state(10).actor().hasControl(1007));
        assertEquals(3, m.draws.get(4000));
        assertNull(m.battle.lastControl(10));
        m.round(3);
        assertFalse(m.battle.state(10).actor().hasControl(1007));
    }

    /** 1001 以减益类型配置时由沉默抗性单抽，中性配置时先抽配置概率，第二抽才应用抗性。 */
    @Test
    void silenceUsesItsResistanceAfterOptionalOuterRoll() {
        var single = new Match(unit(1, NEUTRAL, new Skill(101050081, 4)), unit(13, NEUTRAL));
        single.round(1);
        single.act(1, 13);
        assertEquals(1, single.draws.get(5900));
        single.only(13, 1081504);
        var twice = new Match(unit(1, NEUTRAL, new Skill(104050091, 4)), unit(9, NEUTRAL));
        twice.round(1);
        twice.battle.state(9).actor().control(1204, true);
        twice.battle.setOnceAttribute(9, 213, 5000);
        twice.rejectRate = 1500;
        twice.rejectDraw = 1;
        twice.act(1, 9);
        // 1600 × 1.15 按日服 double 运算后向零截断。
        assertEquals(1839, twice.battle.damages().getFirst().incoming());
        assertEquals(1, twice.draws.get(3000));
        assertEquals(1, twice.draws.get(1500));
        assertFalse(twice.battle.state(9).actor().hasControl(1001));
    }

    /** 诅咒与免伤、免控分属两组。免伤按 20% 结算，诅咒在两回合后爆发。 */
    @Test
    void curseAndProtectionHaveIndependentTargets() {
        var m = new Match(unit(1, NEUTRAL, new Skill(105050091, 6)), unit(9, NEUTRAL));
        m.round(1);
        m.act(1, 9);
        assertEquals(400, m.hitDamage(9, 1, 1));
        m.only(1, 5091606);
        m.round(3);
        assertEquals(300, m.battle.damages().getLast().incoming());
        assertEquals(500, m.hitDamage(9, 1, 1));
    }

    /** 受击后降甲降攻两回合，燃烧独立保留第三回合。 */
    @Test
    void retaliationLowersArmorAndAttackUntilBeforeBurnEnds() {
        var m = new Match(unit(1, NEUTRAL), unit(9, NEUTRAL, new Skill(105050144, 6)));
        m.round(1);
        m.act(1, 9);
        assertEquals(202, RULES.controlAttribute(m.only(1, 5144206).spec().id()).attribute());
        assertEquals(400, m.hitDamage(1, 9, 1));
        m.round(3);
        assertEquals(List.of(5144306), m.ids(1));
        assertEquals(500, m.hitDamage(1, 9, 1));
        m.round(4);
        assertTrue(m.ids(1).isEmpty());
    }
}
