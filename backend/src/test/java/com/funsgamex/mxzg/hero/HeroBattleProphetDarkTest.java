/**
 * 卡卡与芭芭拉的真实出手和回合效果。通过固定选择器与概率决策区分 1A 的控制、
 * 迁移和诅咒分支，验证已拍板的 3B 光环去重及唯一扣血结果。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleHealingExecutor.Trace;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.junit.jupiter.api.Assertions.*;

class HeroBattleProphetDarkTest extends HeroBattleProphetFixture {
    /** 151 先治疗再加攻击，禁疗者仍可受益。暗系两人含阵亡者，165 按施放时人数缓存暴击。 */
    @ParameterizedTest
    @CsvSource({"1,680,1500,0,0", "2,820,2000,0,0", "3,980,2500,1600,0",
            "4,1050,2500,1600,1500", "5,1150,3000,1600,2000", "6,1250,3000,1800,2500"})
    void darkCountIncludesTheFallen(int level, int healing, int attack, int critical, int defense) {
        var m = new Match(unit(1, KAKA, 50_000, 1000, new Skill(105050151, level)),
                unit(2, BARBARA, 0, 1000), unit(3, NEUTRAL, 50_000, 1000), unit(9, NEUTRAL));
        m.round(1);
        m.battle.installTreatmentStatus(5153501, 9, 3, 0);
        m.act(1, 9);
        assertEquals(50_000 + healing, m.battle.state(1).hp());
        assertEquals(50_000, m.battle.state(3).hp());
        assertTrue(m.ids(2).isEmpty());
        for (int id : List.of(1, 3)) {
            assertEquals(3, m.only(id, 5151300 + level).expiresAt());
            assertEquals(attack, RULES.controlAttribute(5151300 + level).amount());
            if (critical == 0) {
                assertFalse(m.ids(id).contains(5151400 + level));
            } else {
                assertEquals(critical, m.only(id, 5151400 + level).value());
            }
            if (defense == 0) {
                assertFalse(m.ids(id).contains(5151500 + level));
            } else {
                assertEquals(defense, RULES.controlAttribute(m.only(id, 5151500 + level).spec().id()).amount());
            }
        }
        m.hitDamage(3, 9, 1);
        assertEquals(critical > 0, m.battle.ordinaryResults().getLast().critical());
        m.round(3);
        assertEquals(500, m.hitDamage(3, 9, 1));
        assertTrue(m.ids(3).isEmpty());
    }

    /** 241 只抽一次子组。子动作重新按排位选人，第三组逐人抽减防，等级三仍只减 30%。 */
    @ParameterizedTest
    @CsvSource({"1,900,4500,-2000", "2,1100,5500,-3000", "3,1350,7000,-3000"})
    void oneOfThreeBranchesReselectsItsOwnRow(int level, int damage, int rate, int reduction) {
        for (int branch = 0; branch < 3; branch++) {
            var m = team(unit(1, KAKA, new Skill(105050153, level)));
            m.pick = branch;
            m.round(2);
            m.act(1, 9);
            assertEquals(6, m.battle.damages().size());
            assertTrue(m.battle.damages().stream().allMatch(hit -> hit.incoming() == damage));
            var selected = switch (branch) {
                case 0 -> List.of(13, 14, 15);
                case 1 -> level < 3 ? List.of(9, 10) : List.of(9, 10, 11);
                default -> List.of(9, 10, 11, 13, 14, 15);
            };
            int buff = 5153400 + branch * 100 + level;
            for (int id : m.order) {
                assertEquals(selected.contains(id) ? List.of(buff) : List.of(), m.ids(id));
            }
            if (branch == 2) {
                assertEquals(6, m.draws.get(rate));
                assertEquals(reduction, RULES.controlAttribute(buff).amount());
            }
            m.round(4);
            assertTrue(m.order.stream().allMatch(id -> m.ids(id).isEmpty()));
        }
    }

    /** 5153503 虽标记为 2 类，旧禁疗走专有控制处理。152 不拦截，153 免控才使它失效。 */
    @Test
    void frontRowHealingBlockUsesControlImmunityOnly() {
        var m = new Match(unit(1, KAKA, new Skill(105050153, 3)),
                unit(9, NEUTRAL), unit(10, NEUTRAL), unit(11, NEUTRAL));
        m.pick = 1;
        m.battle.state(9).actor().control(152, true);
        m.battle.state(10).actor().control(153, true);
        m.round(2);
        m.act(1, 9);
        assertEquals(List.of(5153503), m.ids(9));
        assertTrue(m.ids(10).isEmpty());
        assertEquals(List.of(5153503), m.ids(11));
        assertTrue(m.battle.state(9).actor().hasControl(1009));
        assertFalse(m.battle.state(10).actor().hasControl(1009));
    }

    /** 172/173 各自在整次出手后触发一次。多名敌人逐次读取剩余层，L6 无可迁移实例也追加禁疗。 */
    @ParameterizedTest
    @CsvSource({"1,1,3", "2,1,4", "3,1,6", "4,2,6", "5,2,6", "6,3,6"})
    void transferMovesEachEligibleInstanceAtMostOnce(int level, int enemies, int allies) {
        for (boolean active : List.of(false, true)) {
            var m = new Match(unit(1, KAKA, new Skill(105050154, level), new Skill(105050151, 1)),
                    unit(2, NEUTRAL), unit(3, NEUTRAL), unit(4, NEUTRAL), unit(5, NEUTRAL), unit(6, NEUTRAL),
                    unit(9, NEUTRAL), unit(13, NEUTRAL), unit(14, NEUTRAL), unit(15, NEUTRAL));
            m.round(active ? 1 : 2);
            for (int id = 1; id <= 6; id++) {
                m.battle.installTreatmentStatus(5153501, 9, id, 0);
            }
            m.battle.installTreatmentStatus(4163406, 9, 1, 0);
            m.act(1, 9);
            assertTrue(m.ids(1).contains(4163406));
            assertEquals(6 - allies, m.order.stream().filter(id -> id <= 6 && m.ids(id).contains(5153501)).count());
            // 5153501 同冲突组会顶替，按移出记录核对转移次数，不能按最终挂载数推断。
            var moved = m.battle.trace().stream().filter(t -> t.kind().equals("buff.upsert")
                    && t.targetId() > 8 && t.configId() == 5153501).toList();
            assertEquals(allies, moved.size());
            assertTrue(moved.stream().allMatch(t -> t.sourceId() == 9 && t.targetId() == 13));
            var extra = m.order.stream().filter(id -> m.ids(id).contains(5154406)).toList();
            assertEquals(level == 6 ? List.of(13, 14, 15) : List.of(), extra);
            assertEquals(enemies, RULES.battleTargets(5154300 + level).count());
        }
    }

    /** 同一名持有者有三种减益。逐敌重选时才能移出第二、三层，敌方人数按实际进化档位。 */
    @ParameterizedTest
    @CsvSource({"3,1", "4,2", "5,2", "6,3"})
    void selectsDonorsAgainForEveryOpponent(int level, int count) {
        var m = new Match(unit(1, KAKA, new Skill(105050154, level)),
                unit(13, KAKA, new Skill(105050153, 1)), unit(14, NEUTRAL), unit(15, NEUTRAL));
        m.round(2);
        m.act(13, 1);
        m.battle.installTreatmentStatus(5153501, 13, 1, 0);
        m.battle.applyBleed(5051303, 13, 1, m);
        m.act(1, 13);
        var layers = List.of(5153401, 5153501, 5051303);
        for (int i = 0; i < layers.size(); i++) {
            assertEquals(i < count, m.ids(13 + i).contains(layers.get(i)));
            assertEquals(i >= count, m.ids(1).contains(layers.get(i)));
        }
    }

    /** 一层旧减攻击在 R2 施加，R3 迁移，R4 按原期限归还。两侧都用实际伤害验证可逆。 */
    @Test
    void migrationRestoresTheDonorThenTheRecipientAtOriginalExpiry() {
        var m = new Match(unit(1, KAKA, new Skill(105050154, 1)),
                unit(9, KAKA, new Skill(105050153, 3)), unit(13, NEUTRAL));
        m.round(2);
        m.act(9, 1);
        var donor = m.only(1, 5153403);
        assertEquals(400, m.hitDamage(1, 9, 1));
        m.round(3);
        m.act(1, 9);
        var moved = m.only(13, 5153403);
        assertEquals(9, moved.sourceId());
        assertEquals(4, moved.expiresAt());
        assertFalse(m.ids(1).contains(5153403));
        assertEquals(500, m.hitDamage(1, 9, 1));
        assertEquals(400, m.hitDamage(13, 1, 1));
        m.round(4);
        assertEquals(500, m.hitDamage(13, 1, 1));
        assertEquals(500, m.hitDamage(1, 9, 1));
        var history = m.battle.trace().stream().filter(t -> t.configId() == 5153403).toList();
        assertEquals(List.of("buff.upsert", "buff.remove", "buff.upsert", "buff.remove"),
                history.stream().map(Trace::kind).toList());
        assertEquals(List.of(1, 1, 13, 13), history.stream().map(Trace::targetId).toList());
        assertEquals(List.of(donor, donor, moved, moved), history.stream().map(Trace::buff).toList());
        assertEquals("dispel", history.get(1).reason());
        assertEquals("expire", history.getLast().reason());
    }

    /** 161 带子动作的 1207 于 R+2 只执行两条 141，零概率档不加减益，也不触发爆伤。 */
    @ParameterizedTest
    @CsvSource({"1,4,730,4000", "2,4,870,5000", "3,6,1040,7000"})
    void curseWithChildArtOnlyAppliesExpiryDebuffs(int level, int victims, int damage, int rate) {
        var m = team(unit(1, BARBARA, new Skill(105050161, level)));
        m.round(1);
        m.act(1, 9);
        assertEquals(victims, m.battle.damages().size());
        assertEquals(victims * 2, m.draws.get(rate));
        for (var hit : m.battle.damages()) {
            assertEquals(damage, hit.incoming());
            assertEquals(List.of(5161300 + level), m.ids(hit.targetId()));
        }
        m.round(2);
        assertEquals(3, m.only(9, 5161300 + level).expiresAt());
        m.round(3);
        assertEquals(victims, m.battle.damages().size());
        assertEquals(level == 1 ? List.of() : List.of(5161400 + level, 5161500 + level), m.ids(9));
        assertEquals(level == 1 ? 500 : 450, m.hitDamage(9, 1, 1));
        assertEquals(level == 1 ? 500 : 550, m.hitDamage(1, 9, 1));
        m.round(5);
        assertEquals(500, m.hitDamage(9, 1, 1));
        assertEquals(500, m.hitDamage(1, 9, 1));
    }

    /** 1207 的两道概率和 152 负面免疫各自阻断，153 免控本身不拦诅咒。 */
    @Test
    void curseHonorsItsOwnImmunityAndBothRolls() {
        for (int rejected : List.of(1, 2)) {
            var m = new Match(unit(1, BARBARA, new Skill(105050161, 1)), unit(9, NEUTRAL));
            m.rejectRate = 4000;
            m.rejectDraw = rejected;
            m.round(1);
            m.act(1, 9);
            assertEquals(rejected, m.draws.get(4000));
            assertTrue(m.ids(9).isEmpty());
        }
        var m = new Match(unit(1, BARBARA, new Skill(105050161, 1)), unit(9, NEUTRAL), unit(10, NEUTRAL));
        m.battle.state(9).actor().control(152, true);
        m.battle.state(10).actor().control(153, true);
        m.round(1);
        m.act(1, 9);
        assertTrue(m.ids(9).isEmpty());
        assertEquals(List.of(5161301), m.ids(10));
    }

    /** 163 先群伤和首层，再给下一次技伤与追加层，独立按最大生命自疗。无子动作的诅咒在 R+2 逐层爆伤。 */
    @ParameterizedTest
    @CsvSource({"1,1040,1,300,10000", "2,1250,2,300,12000", "3,1500,2,450,15000"})
    void floodSeparatesTheNextSkillBonusAndDelayedDamage(int level, int damage, int layers, int burst, int heal) {
        var m = team(unit(1, BARBARA, 50_000, 1000, new Skill(105050163, level)));
        m.round(2);
        m.act(1, 9);
        assertEquals(6, m.battle.damages().size());
        assertTrue(m.battle.damages().stream().allMatch(hit -> hit.incoming() == damage));
        assertEquals(50_000 + heal, m.battle.state(1).hp());
        assertEquals(level == 1 ? 0L : 3000L, m.battle.onceAttributes(1).getOrDefault(200, 0L));
        m.round(3);
        assertEquals(6, m.battle.damages().size());
        assertEquals(layers, m.ids(9).size());
        m.round(4);
        assertEquals(6 + 6 * layers, m.battle.damages().size());
        assertTrue(m.battle.damages().stream().skip(6).allMatch(hit -> hit.actual() == -burst));
        assertEquals(MAX_HP - damage - (long) layers * burst, m.battle.state(9).hp());
        assertTrue(m.ids(9).isEmpty());
    }

    /** 旧 106 主动引爆时，固定轮诅咒各按原施咒者攻击结算一次，合并扣血，不再执行自然到期的 141 或 195。 */
    @ParameterizedTest
    @CsvSource({"1,2,600", "2,3,900", "3,3,1350"})
    void doombringerConsumesBothKindsOfCurseExactlyOnce(int level, int layers, int damage) {
        var m = new Match(unit(1, BARBARA, new Skill(105050161, level), new Skill(105050163, level),
                        new Skill(105050164, 3)),
                unit(2, 10505006, MAX_HP, 700, new Skill(105050063, level)), unit(9, NEUTRAL));
        m.round(1);
        m.act(1, 9);
        m.round(2);
        m.act(1, 9);
        var curses = m.battle.buffs(9).stream().filter(entry -> entry.spec().type() == 1207).toList();
        assertEquals(layers, curses.size());
        assertEquals(3, m.only(9, 5161300 + level).expiresAt());
        assertEquals(4, m.only(9, 5163400 + level).expiresAt());
        m.act(2, 9);
        var detonations = m.battle.damages().stream().filter(hit -> hit.buffId() == 5063400 + level).toList();
        assertEquals(1, detonations.size());
        assertEquals(2, detonations.getFirst().sourceId());
        assertEquals(-damage, detonations.getFirst().actual());
        assertEquals(curses, m.battle.removals().stream().filter(r -> r.reason().equals("detonate"))
                .map(HeroBattleHealingExecutor.Removal::entry).toList());
        long hp = m.battle.state(9).hp();
        m.round(3);
        m.round(4);
        assertEquals(hp, m.battle.state(9).hp());
        assertTrue(m.ids(9).isEmpty());
        assertFalse(m.battle.signals().stream().anyMatch(signal -> signal.event() == 195));
    }

    /** 已拍板 3B 偏离旧服 Bug 修正。六人携带单一来源也只加一次，两种来源独立，死亡与封印均失效。 */
    @ParameterizedTest
    @CsvSource({"1,single,50", "2,single,100", "3,single,150", "3,double,300", "3,dead,0", "3,sealed,0"})
    void curseAuraCountsEachLivingUnsealedSourceOnce(int level, String mode, int extra) {
        var aura = new Skill(105050164, level);
        var second = mode.equals("double") ? unit(3, BARBARA, aura) : unit(3, NEUTRAL);
        var m = new Match(unit(1, BARBARA, new Skill(105050163, 1)),
                unit(2, BARBARA, mode.equals("dead") ? 100 : MAX_HP, 1000, aura), second,
                unit(4, NEUTRAL), unit(5, NEUTRAL), unit(6, NEUTRAL), unit(9, NEUTRAL));
        for (int id = 1; id <= 6; id++) {
            assertEquals(mode.equals("double") ? 2 : 1,
                    m.battle.buffs(id).stream().filter(b -> b.spec().type() == 510).count());
        }
        m.round(2);
        m.act(1, 9);
        if (mode.equals("dead")) {
            m.hitDamage(9, 2, 1);
            assertTrue(m.battle.state(2).actor().isDead());
        } else if (mode.equals("sealed")) {
            m.battle.state(2).actor().control(1007, true);
        }
        var before = m.battle.state(9).hp();
        int count = m.battle.damages().size();
        m.round(4);
        assertEquals(count + 1, m.battle.damages().size());
        assertEquals(300 + extra, m.battle.damages().getLast().incoming());
        assertEquals(before - 300 - extra, m.battle.state(9).hp());
    }
}
