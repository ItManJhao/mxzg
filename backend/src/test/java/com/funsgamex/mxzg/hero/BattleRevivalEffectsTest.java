/**
 * 复活、临时位移、死亡回调与契约的战斗回归。走真实技能排期，死亡样本沿用战场已有编号。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.hero.HeroBattleHealingExecutor.Recovery;
import com.funsgamex.mxzg.hero.HeroBattleTargetUtils.Plan;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.*;

class BattleRevivalEffectsTest extends HeroBattleProphetFixture {
    /** 构造位移后的战场切片，阵亡单位和仍在前排的替入单位共享当前格。 */
    private static Unit occupyingFront() {
        var rear = unit(5, NEUTRAL, 10_000, 1000);
        return new Unit(rear.id(), rear.faction(), rear.template(), rear.level(), rear.star(), rear.stage(),
                1, rear.attributes(), rear.opening(), rear.skills());
    }

    /** 先选阵亡者，再检查占位。不得改选下一个阵亡者或触发存活治疗。 */
    @ParameterizedTest
    @ValueSource(ints = {102050113, 104050143})
    void occupiedPositionRejectsRevivalAndDoesNotRetarget(int id) {
        var source = unit(2, id / 10, new Skill(id, 4));
        var occupied = new Match(unit(1, NEUTRAL, 0, 1000), source, occupyingFront(),
                unit(3, NEUTRAL, 0, 1000), unit(9, NEUTRAL));
        occupied.round(2);
        occupied.act(2, 9);
        assertTrue(occupied.battle.recoveries().isEmpty());
        assertTrue(occupied.battle.state(1).actor().isDead());
        assertTrue(occupied.ids(1).isEmpty());
        assertTrue(occupied.battle.state(3).actor().isDead());
        assertEquals(10_000, occupied.battle.state(5).hp());
        assertEquals(1, occupied.battle.state(5).position());

        var free = new Match(unit(1, NEUTRAL, 0, 1000), source, unit(9, NEUTRAL));
        free.round(2);
        free.act(2, 9);
        assertEquals(id == 102050113 ? 2460 : 2280, free.battle.state(1).hp());
        assertFalse(free.battle.state(1).actor().isDead());
        assertEquals(1, free.battle.trace().stream().filter(event -> event.kind().equals("revival")).count());
    }

    /** 无阵亡者时重选生命比例最低者治疗并加属性，外层同级 160 仍跟随原随机目标。 */
    @Test
    void livingBranchReselectsAndKeepsSiblingOnOriginalTarget() {
        var m = new Match(unit(1, 10405014, new Skill(104050143, 4)),
                unit(2, NEUTRAL, 1000, 1000), unit(9, NEUTRAL));
        m.round(2);
        m.act(1, 9);
        assertEquals(4000, m.battle.state(2).hp());
        assertEquals(List.of(4143404), m.ids(2));
        assertEquals(List.of(4143404), m.ids(1));
    }

    /** 650 按存活名单填前排空位，选择器立即看到位置变更，到期还原。 */
    @Test
    void fillsFrontInRosterOrderAndRestoresOnExpiry() {
        var m = new Match(unit(1, NEUTRAL), unit(2, 10405020, new Skill(104050201, 1)),
                unit(10, NEUTRAL), unit(14, NEUTRAL), unit(13, NEUTRAL));
        m.round(1);
        m.act(2, 10);
        assertEquals(1, m.battle.state(14).position());
        assertEquals(3, m.battle.state(13).position());
        assertEquals(6, m.only(14, 4201301).value());
        assertEquals(5, m.only(13, 4201301).value());
        m.act(1, 10);
        assertEquals(14, m.battle.damages().getLast().targetId());
        m.round(2);
        assertEquals(6, m.battle.state(14).position());
        assertEquals(5, m.battle.state(13).position());
    }

    /** 位移尚未到期就结束战斗，初始后排格和对应单位生命仍能从战报逐人结算。 */
    @Test
    void settlesOnInitialPositionWhileDisplacementIsActive() {
        var report = SCENARIO.runIndependentTeams(List.of(unit(1, 10405020, 1, 1000, new Skill(104050201, 1)),
                unit(13, NEUTRAL)), chance -> chance > 0);
        assertEquals(1, report.rounds());
        assertTrue(report.frames().stream().flatMap(frame -> frame.trace().stream())
                .anyMatch(event -> event.configId() == 4201301 && event.kind().equals("buff.upsert")));
        var replay = HeroBattleReplayProtocolUtils.encode(report);
        var survivor = replay.getUnitsList().stream().filter(unit -> unit.getUnitId() == 13).findFirst().orElseThrow();
        assertEquals(5, survivor.getPosition());
        assertEquals(report.finalHp().get(13).longValue(), survivor.getFinalHp());
        assertTrue(survivor.getFinalHp() > 0 && survivor.getFinalHp() < MAX_HP);
    }

    /** 199 关联后排，40% 转伤超过 3 倍攻击也全额转移，只有第三档启用反向治疗。 */
    @ParameterizedTest
    @ValueSource(ints = {1, 2, 3})
    void contractHealsFromAttackAndTransfersWithoutCap(int level) {
        var m = new Match(unit(1, 10505018, new Skill(105050181, level)),
                unit(2, NEUTRAL, 1000, 1000), unit(5, NEUTRAL, 40_000, 1000), unit(9, NEUTRAL, MAX_HP, 20_000));
        m.round(1);
        m.act(1, 9);
        long heal = switch (level) {
            case 1 -> 750;
            case 2 -> 900;
            default -> 1100;
        };
        assertEquals(1000 + heal, m.battle.state(2).hp());
        assertEquals(List.of(5181300 + level), m.ids(5));
        assertEquals(level == 3 ? List.of(5181303, 5181503) : List.of(5181300 + level), m.ids(9));
        m.battle.realDamage(9011201, 9, 5);
        long transferred = level == 1 ? 6000 : 8000;
        assertEquals(MAX_HP - transferred, m.battle.state(9).hp());
        assertEquals(20_000 + heal + transferred, m.battle.state(5).hp());
    }

    /** 对方只剩替补时，前段治疗保留，契约不能绑定到未出场的英雄。 */
    @Test
    void contractCannotSelectAnUndeployedReserve() {
        var enemy = unit(9, NEUTRAL);
        var reserve = new Unit(enemy.id(), enemy.faction(), enemy.template(), enemy.level(), enemy.star(), enemy.stage(),
                HeroBattleChapterScenario.RESERVE_POSITION, enemy.attributes(), enemy.opening(), enemy.skills());
        var m = new Match(unit(1, 10505018, 10_000, 1000, new Skill(105050181, 1)), reserve);
        m.round(1);
        m.act(1, 9);
        assertEquals(10_750, m.battle.state(1).hp());
        assertTrue(m.ids(1).isEmpty());
        assertTrue(m.ids(9).isEmpty());
    }

    /** 205 优先尝试复活，被占位时不切换到治疗，原位空闲时按攻击倍率复活。 */
    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void sacrificeUsesTheSameOccupiedPositionGuard(boolean occupied) {
        var m = new Match(unit(1, NEUTRAL, 0, 1000), unit(2, 10505018, new Skill(105050183, 3)),
                occupied ? occupyingFront() : unit(5, NEUTRAL, 10_000, 1000),
                unit(9, 10505018, 2000, 1000), unit(10, NEUTRAL));
        m.round(2);
        m.act(2, 9);
        m.only(9, 5183403);
        assertTrue(m.battle.recoveries().isEmpty());
        m.battle.realDamage(9011201, 5, 9);
        assertTrue(m.battle.state(9).actor().isDead());
        assertEquals(occupied ? 0 : 1480, m.battle.state(1).hp());
        assertEquals(occupied ? List.of() : List.of(5183503), m.battle.recoveries().stream().map(Recovery::buffId).toList());
    }

    /** 205 正好到达上限仅阵亡触发，超过上限则扣血前、阵亡各一次，最后一个敌人也执行专用回调。 */
    @ParameterizedTest
    @ValueSource(longs = {100_000, 100_001})
    void sacrificeDistinguishesStrictThresholdAndDeath(long incoming) {
        var m = new Match(unit(1, 10505018, new Skill(105050183, 3)),
                unit(2, NEUTRAL, 10_000, incoming - 10_000), unit(3, NEUTRAL, MAX_HP, 10_000),
                unit(9, 10505018));
        m.round(2);
        m.act(1, 9);
        m.battle.realDamage(9011201, 3, 9);
        assertEquals(10_000, m.only(9, 5183403).value());
        assertTrue(m.battle.recoveries().isEmpty());
        m.battle.realDamage(9011201, 2, 9);
        assertEquals(incoming == 100_000 ? 12_200 : 14_400, m.battle.state(2).hp());
        assertTrue(m.battle.state(9).actor().isDead());
    }

    /** 没有本次扣血上下文时拒绝 205，不污染本场的累计值或事件序列。 */
    @Test
    void sacrificeRequiresDamageContext() {
        var m = new Match(unit(1, 10505018, new Skill(105050183, 3)), unit(9, 10505018));
        m.round(2);
        m.act(1, 9);
        int before = m.battle.signals().size();
        assertThrows(IllegalStateException.class, () -> m.battle.signal(189, 9, 1));
        assertEquals(0, m.only(9, 5183403).value());
        assertEquals(before, m.battle.signals().size());
    }

    /** 140 到期恢复要沿用已验证动作中的属性，不能按编号固化数值。 */
    @Test
    void expiresDeathMarkOnLivingOpponent() {
        var m = new Match(unit(1, 10505010, new Skill(105050104, 4)), unit(9, NEUTRAL));
        m.round(1);
        m.act(1, 9);
        m.only(9, 5104604);
        m.round(3);
        assertFalse(m.ids(9).contains(5104604));
        assertEquals(-2000, RULES.controlAttribute(5104604).amount());
    }

    /** 215 未命中印记只中断自身本次治疗，130 结束即恢复，160 仍影响自身。 */
    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void deathInterruptOnlySkipsOriginalCasterForOneEffect(boolean marked) {
        var m = new Match(unit(1, 10505010, 10_000, 1000, new Skill(105050104, 4)),
                unit(2, NEUTRAL, 10_000, 10_000), unit(9, NEUTRAL, 5000, 1000), unit(10, NEUTRAL));
        m.round(1);
        if (marked) {
            m.act(1, 9);
            m.only(9, 5104604);
        }
        m.battle.realDamage(9011201, 2, 9);
        assertEquals(marked ? 11_200 : 10_000, m.battle.state(1).hp());
        assertEquals(11_200, m.battle.state(2).hp());
        m.only(1, 5104704);
        m.only(2, 5104704);
        assertFalse(m.battle.state(1).actor().interrupted(1));
    }

    /** 5 的阵亡列表全被封魂时返回空，只有原本无阵亡者时才回退到存活者。 */
    @Test
    void sealedFallenDoNotTriggerLivingFallback() {
        var source = new HeroBattleTargetUtils.Unit(1, 1, 1, 1, 1, 1);
        var sealed = new HeroBattleTargetUtils.Unit(2, 1, 2, 1, 0, 1, null, null, type -> type == 328);
        var plan = new Plan(1, List.of(2, 5), 1);
        assertTrue(HeroBattleTargetUtils.select(plan, source, List.of(source), List.of(sealed), List.of(),
                false, bound -> 0).isEmpty());
        assertEquals(List.of(source), HeroBattleTargetUtils.select(plan, source, List.of(source), List.of(), false));
    }

    /** 25 的双阵营目标保留原筛选顺序，非法元素参数仍拒绝。 */
    @Test
    void filtersBothFactionsByElement() {
        var source = new HeroBattleTargetUtils.Unit(1, 1, 1, 1, 1, 1, null, null, null, 1, 5);
        var enemy = new HeroBattleTargetUtils.Unit(9, 2, 1, 1, 1, 1, null, null, null, 1, 5);
        var other = new HeroBattleTargetUtils.Unit(2, 1, 2, 1, 1, 1, null, null, null, 1, 4);
        var selectors = List.of(2, 3, 4, 25);
        var plan = new Plan(1, selectors, 12, List.of(5));
        assertEquals(List.of(source, enemy), HeroBattleTargetUtils.select(plan, source,
                List.of(enemy, other, source), List.of(), false));
        assertThrows(IllegalArgumentException.class, () -> new Plan(1, selectors, 12, List.of(4)));
    }
}
