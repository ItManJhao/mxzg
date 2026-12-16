/**
 * 先知光系三人和蒂芬妮的真实技能回归。通过出手、反击、击杀、复活和移除验证
 * 1A 的等级与事件边界，并锁定已拍板的 2B 偏离旧服 Bug 修正。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.hero.HeroBattleEventProcessor.Invocation;
import com.funsgamex.mxzg.hero.HeroBattleEventProcessor.Listener;
import com.funsgamex.mxzg.hero.HeroBattleHealingExecutor.Damage;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.junit.jupiter.api.Assertions.*;

class HeroBattleProphetLightTest extends HeroBattleProphetFixture {
    /** 1A 樱 161 的防御覆盖只供本击消费，目标先有禁疗才可能眩晕，进化加攻独立于条件。 */
    @ParameterizedTest
    @CsvSource({"1,2000,2000", "2,3000,3600", "3,4000,4200", "4,4500,4600", "5,5000,5000", "6,5000,5400"})
    void stormUsesConfiguredRateAndZeroRoundStun(int level, int reduction, int damage) {
        for (boolean blocked : List.of(false, true)) {
            var m = new Match(unit(1, SAKURA, new Skill(104050161, level)), unit(9, NEUTRAL));
            m.round(1);
            if (blocked) {
                m.battle.installTreatmentStatus(5153501, 1, 9, 0);
            }
            m.act(1, 9);
            assertEquals(-reduction, RULES.onceDamageAttribute(4161200 + level).amount());
            assertFalse(m.battle.onceAttributes(9).containsKey(202));
            assertEquals(damage, m.battle.damages().getFirst().incoming());
            assertEquals(blocked ? 2 : 0, m.draws.getOrDefault(3000, 0));
            assertEquals(blocked, m.battle.state(9).actor().hasControl(1005));
            if (blocked) {
                assertEquals(1, m.only(9, 4161500 + level).expiresAt());
                m.act(9, 1);
                assertEquals(1, m.battle.damages().size());
            }
            if (level > 3) {
                assertEquals(3, m.only(1, 4161600 + level).expiresAt());
                assertEquals((level - 3) * 500L, RULES.controlAttribute(4161600 + level).amount());
            } else {
                assertTrue(m.ids(1).isEmpty());
            }
            m.round(2);
            assertFalse(m.battle.state(9).actor().hasControl(1005));
        }
    }

    /** 旧伤害顺序在判定闪避前已经读取防御。未命中也不能把这次降防留给下一击。 */
    @Test
    void missingStillConsumesTheSingleDefenseOverride() {
        var m = new Match(unit(1, SAKURA, new Skill(104050161, 1)), unit(9, NEUTRAL));
        m.round(1);
        m.battle.setOnceAttribute(9, 227, 10000);
        m.act(1, 9);
        assertTrue(m.battle.ordinaryResults().getFirst().missed());
        assertTrue(m.battle.damages().isEmpty());
        assertTrue(m.battle.onceAttributes(9).isEmpty());
    }

    /** 163 两个后继都继承同一批伤害目标，禁疗先于减防到期。 */
    @ParameterizedTest
    @CsvSource({"1,2,1300,7000", "2,2,1500,8000", "3,2,1700,9000", "4,3,1800,10000",
            "5,3,1900,10000", "6,3,2000,10000"})
    void dawnDebuffsFollowOnlyTheDamagedTargets(int level, int count, int damage, int rate) {
        var m = team(unit(1, SAKURA, new Skill(104050163, level)));
        m.round(2);
        m.act(1, 15);
        var victims = m.battle.damages().stream().map(Damage::targetId).toList();
        assertEquals(List.of(9, 10, 11).subList(0, count), victims);
        assertTrue(m.battle.damages().stream().allMatch(d -> d.incoming() == damage));
        assertEquals(level < 5 ? -2000 : -2500, RULES.controlAttribute(4163300 + level).amount());
        if (rate < 10000) {
            assertEquals(count * 2, m.draws.get(rate));
        }
        for (int target : m.order) {
            if (victims.contains(target)) {
                assertEquals(5, m.only(target, 4163300 + level).expiresAt());
                assertEquals(4, m.only(target, 4163400 + level).expiresAt());
                assertTrue(m.battle.state(target).actor().hasControl(1009));
            } else {
                assertTrue(m.ids(target).isEmpty());
            }
        }
        m.round(4);
        assertFalse(m.battle.state(9).actor().hasControl(1009));
        assertEquals(List.of(4163300 + level), m.ids(9));
        m.round(5);
        assertTrue(m.ids(9).isEmpty());
    }

    /** 默认类眩晕与禁疗必须通过第二道判定，免控 153 独立阻断，旧 3 类眩晕只抽一次。 */
    @Test
    void controlGatesAreLocalToTheDefaultClass() {
        for (int skill : List.of(104050161, 104050163)) {
            for (boolean immune : List.of(false, true)) {
                var m = new Match(unit(1, SAKURA, new Skill(skill, 1)), unit(9, NEUTRAL));
                boolean storm = skill == 104050161;
                m.round(storm ? 1 : 2);
                if (storm) {
                    m.battle.installTreatmentStatus(5153501, 1, 9, 0);
                }
                m.battle.state(9).actor().control(153, immune);
                if (!immune) {
                    m.rejectRate = storm ? 3000 : 7000;
                }
                m.act(1, 9);
                if (!immune) {
                    assertEquals(2, m.draws.get(m.rejectRate));
                }
                assertFalse(m.battle.state(9).actor().hasControl(storm ? 1005 : 1009));
            }
        }
        var old = new Match(unit(1, SAKURA), unit(9, NEUTRAL));
        old.rejectRate = 3500;
        old.battle.applyDizzy(1041301, 1, 9, old);
        assertEquals(1, old.draws.get(3500));
        assertTrue(old.battle.state(9).actor().hasControl(1005));
        old.battle.setOnceAttribute(9, 325, 2000);
        old.battle.applyBleed(5051303, 1, 9, old);
        assertEquals(1, old.draws.get(8000));
        assertTrue(old.ids(9).contains(5051303));
    }

    /** 170 在非反击出手结束时只看自己，严格低于 30% 才给下一次伤害。 */
    @ParameterizedTest
    @CsvSource({"1,2000", "2,2500", "3,3000"})
    void bloodIsCheckedAfterAttacking(int level, int bonus) {
        for (long hp : List.of(30_000L, 29_999L)) {
            var m = new Match(unit(1, SAKURA, hp, 1000, new Skill(104050164, level)),
                    unit(9, NEUTRAL, MAX_HP - hp, 1000));
            m.round(1);
            m.act(1, 9);
            assertEquals(1000, m.battle.damages().getFirst().incoming());
            assertEquals(hp == 30_000 ? 0L : bonus, m.battle.onceAttributes(1).getOrDefault(270, 0L));
            assertEquals(hp == 30_000 ? 500 : 500 + bonus / 20, m.hitDamage(1, 9, 1));
            assertFalse(m.battle.onceAttributes(1).containsKey(270));
        }
    }

    /** 190 独立于残血。成功时 328 在死亡清理后仍阻止复活，第二抽失败则由琪亚娜真实复活。 */
    @ParameterizedTest
    @CsvSource({"1,3000", "2,5000", "3,7000"})
    void soulSealSurvivesDeathAndPreventsRevival(int level, int rate) {
        for (boolean sealed : List.of(true, false)) {
            var m = new Match(unit(1, SAKURA, new Skill(104050164, level)), unit(9, NEUTRAL, 100, 1000),
                    unit(10, 10105010, new Skill(101050103, 1)));
            m.round(1);
            m.rejectRate = sealed ? -1 : rate;
            m.act(1, 9);
            assertTrue(m.battle.state(9).actor().isDead());
            assertEquals(2, m.draws.get(rate));
            assertEquals(sealed, m.ids(9).contains(4164500 + level));
            m.round(2);
            m.act(10, 1);
            assertEquals(sealed ? 0 : 1100, m.battle.state(9).hp());
            assertEquals(!sealed, m.battle.trace().stream().anyMatch(t -> t.kind().equals("revival") && t.targetId() == 9));
        }
    }

    /** 无替补的最后一敌倒下后，普通与主动出手都不再执行击杀、低血强化和普攻叠层子动作。 */
    @Test
    void finalKillStopsAfterActionAndKillListeners() {
        for (int round : List.of(1, 2)) {
            var m = new Match(unit(1, FOX, 20_000, 1000, new Skill(104050161, 1), new Skill(104050164, 3),
                    new Skill(104040133, 1), new Skill(105050154, 6)), unit(9, NEUTRAL, 100, 1000));
            m.round(round);
            m.act(1, 9);
            assertTrue(m.battle.state(9).actor().isDead());
            assertFalse(m.ids(9).contains(4164503));
            assertFalse(m.draws.containsKey(7000));
            assertFalse(m.ids(1).contains(4133301));
            assertFalse(m.battle.onceAttributes(1).containsKey(270));
        }
    }

    /** 日服占位保护。模拟替补已占原站位的场内快照，第一名倒下者仍在场内记录，但不能顶掉替补。 */
    @Test
    void doesNotReviveIntoAnOccupiedPosition() {
        var dead = unit(2, NEUTRAL, 0, 1000);
        var fallen = new Unit(2, 1, NEUTRAL, 100, 5, 5, 3, dead.attributes(), dead.opening(), dead.skills());
        var m = new Match(unit(1, 10105010, new Skill(101050103, 1)), fallen, unit(3, NEUTRAL),
                unit(4, NEUTRAL, 0, 1000), unit(9, NEUTRAL));
        m.round(2);
        m.act(1, 9);
        assertEquals(0, m.battle.state(2).hp());
        assertEquals(MAX_HP, m.battle.state(3).hp());
        assertEquals(1100, m.battle.state(4).hp());
    }

    /** 将两种真实监听放到同一低血量反击者，确认有反击伤害且 170、172 都未触发。 */
    @Test
    void counterattackSkipsBothAfterActionListeners() {
        var m = new Match(unit(1, NEUTRAL), unit(9, FOX, 20_000, 1000,
                new Skill(104040133, 1), new Skill(104050164, 1)));
        m.battle.state(9).actor().listen(new Listener(99, 9, RULES.battleTrigger(1093101)));
        m.round(1);
        m.battle.setOnceAttribute(1, 207, 10000);
        m.act(1, 9);
        assertEquals(List.of(9, 1), m.battle.damages().stream().map(Damage::targetId).toList());
        assertFalse(m.battle.onceAttributes(9).containsKey(270));
        assertFalse(m.ids(9).contains(4133301));
        m.act(9, 1);
        assertEquals(2000L, m.battle.onceAttributes(9).get(270));
        assertTrue(m.ids(9).contains(4133301));
    }

    /** 群攻首目标被暴击后排队反击，后目标的 236 若已反杀施法者，出队时不得再对尸体发动技能。 */
    @Test
    void skipsQueuedCounterattackWhenAnotherTargetReflectedLethalDamage() {
        for (long hp : List.of(100L, MAX_HP)) {
            var m = new Match(unit(1, BARBARA, hp, 1000, new Skill(105050161, 1)),
                    unit(2, NEUTRAL, MAX_HP, 2000), unit(3, NEUTRAL, MAX_HP, 2000),
                    unit(9, NEUTRAL), unit(10, GENESIS, new Skill(104050151, 2)));
            m.battle.state(9).actor().listen(new Listener(99, 9, RULES.battleTrigger(1093101)));
            m.round(1);
            // 先打两名高攻队友得到 236，保证待验证的低血施法者不被提前命中。
            m.act(10, 1);
            assertEquals(hp, m.battle.state(1).hp());
            m.battle.setOnceAttribute(1, 207, 10000);
            m.act(1, 9);
            assertTrue(m.battle.signals().stream().anyMatch(s -> s.event() == 175 && s.carrierId() == 9));
            var reflected = m.battle.damages().stream().filter(d -> d.buffId() == 4151402 && d.targetId() == 1)
                    .findFirst().orElseThrow();
            assertEquals(hp == 100, reflected.dead());
            var counters = m.battle.trace().stream().filter(t -> t.sourceId() == 9 && t.kind().equals("skill.begin"))
                    .toList();
            assertEquals(hp == 100 ? 0 : 1, counters.size());
        }
    }

    /** 火狐表级 L2–3 和蒂芬妮复用同一结构，普攻后叠层，第十一层仅替换第一层。 */
    @ParameterizedTest
    @CsvSource({"104040133,1,4133301", "104040133,2,4133302", "104040133,3,4133303",
            "104040023,2,4023302", "104040023,3,4023303"})
    void sacredDamageStacksAtMostTenTimes(int skill, int level, int buff) {
        var m = new Match(unit(1, skill / 10, new Skill(skill, level)), unit(9, NEUTRAL));
        assertFalse(m.ids(1).contains(buff));
        for (int round = 1; round <= 11; round++) {
            m.round(round);
            m.act(1, 9);
            assertEquals(Math.min(10, round), m.ids(1).stream().filter(id -> id == buff).count());
        }
        assertEquals(1000, m.battle.damages().getFirst().incoming());
        assertEquals(1058, m.battle.damages().get(1).incoming());
        assertEquals(1588, m.battle.damages().getLast().incoming());
        assertEquals(794, m.hitDamage(1, 9, 1));
        assertEquals(1000, m.battle.removals().getFirst().entry().expiresAt());
    }

    /** 已拍板 2B 偏离旧服 Bug 修正。单敌必触顶，多敌先整除再算伤，副先主后，仅主目标判定降命中。 */
    @ParameterizedTest
    @CsvSource({"1,52100,0", "2,62600,2000", "3,75100,3000"})
    void splitDamageCapsEachVictimAndKeepsTheOriginalPrimary(int level, int rate, int blind) {
        var source = unit(1, GENESIS, new Skill(104050153, level));
        var duel = new Match(source, unit(9, NEUTRAL));
        duel.round(2);
        duel.act(1, 9);
        assertEquals(4000, duel.battle.damages().getFirst().incoming());
        assertEquals(MAX_HP - 4000, duel.battle.state(9).hp());

        var m = team(source);
        m.pick = 1;
        m.round(2);
        m.act(1, 15);
        assertEquals(List.of(9, 11, 13, 14, 15, 10), m.battle.damages().stream().map(Damage::targetId).toList());
        for (var hit : m.battle.damages()) {
            assertEquals((long) (1000 * ((rate / 6) / 10000D)), hit.incoming());
            assertEquals(level > 1 && hit.targetId() == 10, m.ids(hit.targetId()).contains(4153300 + level));
        }
        if (level > 1) {
            assertEquals(1, m.draws.get(blind));
            assertEquals(4, m.only(1, 4151400 + level).expiresAt());
        } else {
            assertTrue(m.ids(1).isEmpty());
        }
    }

    /** 两人都闪避时，旧 111 副目标按 addDamageBuff 扣 1，主目标走普通未命中分支，不扣血。 */
    @Test
    void splitDamageKeepsTheLegacySecondaryMissPoint() {
        var m = new Match(unit(1, GENESIS, new Skill(104050153, 1)), unit(9, NEUTRAL), unit(10, NEUTRAL));
        m.round(2);
        m.battle.setOnceAttribute(9, 227, 10000);
        m.battle.setOnceAttribute(10, 227, 10000);
        m.act(1, 9);
        assertEquals(MAX_HP, m.battle.state(9).hp());
        assertEquals(MAX_HP - 1, m.battle.state(10).hp());
        assertEquals(1, m.battle.damages().size());
        var hit = m.battle.damages().getFirst();
        assertEquals(10, hit.targetId());
        assertEquals(4153201, hit.buffId());
        assertEquals(-1, hit.actual());
    }

    /** 2B 的 4 倍上限作用于每人的最终伤害。双敌时仅受元素克制的目标触顶，主副顺序不改变金额。 */
    @Test
    void capsOnlyTheTargetWhoseFinalDamageExceedsTheLimit() {
        for (int primary : List.of(0, 1)) {
            var m = new Match(unit(1, GENESIS, new Skill(104050153, 3)), unit(9, KAKA), unit(10, NEUTRAL));
            m.pick = primary;
            m.round(2);
            m.act(1, 9);
            assertEquals(9 + primary, m.battle.damages().getLast().targetId());
            assertEquals(MAX_HP - 4000, m.battle.state(9).hp());
            assertEquals(MAX_HP - 3755, m.battle.state(10).hp());
        }
    }

    /** 已拍板 2B 偏离旧服 Bug 修正。501.272 只增加持有者所受魔法伤害，驱散后恢复。 */
    @ParameterizedTest
    @CsvSource({"1,1370,525", "2,1650,525", "3,1980,550"})
    void magicExposureOnlyAffectsIncomingSpells(int level, int damage, int exposed) {
        var m = new Match(unit(1, GENESIS, new Skill(104050151, level)), unit(2, SAKURA),
                unit(9, NEUTRAL, MAX_HP, 900), unit(10, NEUTRAL), unit(11, NEUTRAL));
        m.round(1);
        m.act(1, 9);
        assertEquals(List.of(10, 11), m.battle.damages().stream().map(Damage::targetId).toList());
        assertTrue(m.battle.damages().stream().allMatch(d -> d.incoming() == damage));
        assertEquals(level == 1 ? List.of() : List.of(4151400 + level), m.ids(1));
        assertTrue(m.ids(9).isEmpty());
        assertEquals(3, m.only(10, 4151300 + level).expiresAt());
        assertEquals(3, m.only(11, 4151300 + level).expiresAt());
        m.act(2, 9);
        assertEquals(10, m.battle.damages().getLast().targetId());
        assertEquals(exposed * 2, m.battle.damages().getLast().incoming());
        assertEquals(exposed, m.hitDamage(2, 10, 2));
        assertEquals(500, m.hitDamage(2, 10, 1));
        assertEquals(500, m.hitDamage(10, 2, 2));
        m.battle.dispel(10, 2);
        assertEquals(500, m.hitDamage(2, 10, 2));
        m.round(3);
        assertEquals(500, m.hitDamage(2, 11, 2));
    }

    /** 501 是可驱散属性效果。152 不阻断其挂载，2B 的受击魔法增幅在驱散前有效。 */
    @Test
    void magicExposureBypassesDebuffImmunityButCanBeDispelled() {
        var m = new Match(unit(1, GENESIS, new Skill(104050151, 2)), unit(9, NEUTRAL));
        m.battle.state(9).actor().control(152, true);
        m.round(1);
        m.act(1, 9);
        assertEquals(List.of(4151302), m.ids(9));
        assertEquals(525, m.hitDamage(1, 9, 2));
        m.battle.dispel(9, 2);
        assertEquals(500, m.hitDamage(1, 9, 2));
    }

    /** 两侧均持有 236，101 先减 30 再反弹 21，盾仅吸收剩余 71 中的 20，反弹不得重入。 */
    @Test
    void reflectionTruncatesBeforeShieldAndDoesNotReenter() {
        var m = new Match(unit(1, GENESIS, new Skill(104050151, 2)),
                unit(9, GENESIS, MAX_HP, 202, new Skill(104050151, 2)));
        m.round(1);
        m.act(1, 9);
        m.act(9, 1);
        m.battle.state(1).actor().treatment(100);
        m.battle.art(new Invocation(1, 10011201, 1, 1));
        int previous = m.battle.damages().size();
        assertEquals(71, m.hitDamage(9, 1, 1));
        assertEquals(previous + 2, m.battle.damages().size());
        var reflection = m.battle.damages().get(previous);
        assertEquals(9, reflection.targetId());
        assertEquals(-21, reflection.actual());
        var direct = m.battle.damages().getLast();
        assertEquals(20, direct.absorbed());
        assertEquals(-51, direct.reported());
    }

    /** 选择器 25 只排除施法实例，同模板光系队友保留，百回合效果不可驱散。 */
    @ParameterizedTest
    @CsvSource({"1,1000,300", "2,1500,600", "3,2000,1000"})
    void openingStatsOnlyReachOtherLightAllies(int level, int self, int ally) {
        var m = new Match(unit(1, GENESIS, new Skill(104050154, level)), unit(2, GENESIS),
                unit(3, KAKA), unit(9, NEUTRAL));
        assertEquals(List.of(4154100 + level, 4154200 + level), m.ids(1));
        assertEquals(List.of(4154300 + level), m.ids(2));
        assertTrue(m.ids(3).isEmpty());
        assertTrue(m.ids(9).isEmpty());
        assertEquals(self, RULES.controlAttribute(4154100 + level).amount());
        m.battle.dispel(1, 1);
        m.battle.dispel(2, 1);
        assertEquals(100, m.only(2, 4154300 + level).expiresAt());
        assertEquals(500 + self / 20, m.hitDamage(1, 9, 1));
        assertEquals(500 + ally / 20, m.hitDamage(2, 9, 1));
        m.battle.expireAt(100);
        assertEquals(500, m.hitDamage(1, 9, 1));
        assertEquals(500, m.hitDamage(2, 9, 1));
    }
}
