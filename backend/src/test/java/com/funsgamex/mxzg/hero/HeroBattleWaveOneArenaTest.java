/**
 * 首批多档被动的真人竞技场回归。用正式技能、属性贡献、战场和回放编码，
 * 只在内存快照里指定待测被动等级，不改英雄升星条件或写入角色数据。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleInputService.Input;
import com.funsgamex.mxzg.hero.HeroBattleInputService.Unit;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.DoublePredicate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.ObjectMapper;

import static com.funsgamex.mxzg.hero.HeroBattleProphetFixture.ELEMENTS;
import static com.funsgamex.mxzg.hero.HeroBattleProphetFixture.RULES;
import static com.funsgamex.mxzg.hero.HeroBattleProphetFixture.SCENARIO;
import static org.junit.jupiter.api.Assertions.*;

@Timeout(30)
class HeroBattleWaveOneArenaTest {
    private static final String ID = "00000000-0000-0000-0000-000000000001";
    private static final HeroBattleDefenseRules DEFENSE = new HeroBattleDefenseRules(new ObjectMapper());

    /** 逐档核对开场监听的携带者和真实子动作。175 装在敌方，治疗仍归施加者。 */
    @ParameterizedTest
    @CsvSource({
        "10104012,1123100,2,1123200,10,buff.upsert",
        "10304005,3053100,10,3053200,10,buff.upsert",
        "10204004,2043100,2,2043300,2,buff.upsert",
        "10204005,2053100,2,2053200,10,buff.upsert",
        "10304012,3123100,10,3123200,2,recovery",
        "10404003,4033100,2,4033200,2,buff.upsert",
        "10504002,5023100,2,5023300,2,buff.upsert",
        "10504012,5123100,2,5123200,10,buff.upsert"
    })
    void installsAndTriggersSelectedLevel(int template, int listener, int carrier, int child,
                                          int target, String kind) throws IOException {
        for (int level : List.of(2, 3)) {
            var replay = fight(team(hero(2, template, level, 12_000)), team(hero(2, 10204012, 1, 200_000)),
                    chance -> chance > 0);
            var opening = replay.getPhases(0);
            assertEquals(0, opening.getSourceId());
            assertEquals(1, opening.getEventsList().stream().filter(event -> event.getKind().equals("buff.upsert")
                    && event.getConfigId() == listener + level && event.getSourceId() == 2
                    && event.getTargetId() == carrier).count());
            var triggered = replay.getPhasesList().stream().flatMap(phase -> phase.getEventsList().stream())
                    .filter(event -> event.getKind().equals(kind) && event.getConfigId() == child + level).toList();
            assertFalse(triggered.isEmpty(), "未触发子动作 " + (child + level));
            assertTrue(triggered.stream().allMatch(event -> event.getSourceId() == 2 && event.getTargetId() == target));
        }
    }

    /** 弥岚二档为 60%，三档为 70%。固定抽样点在两档之间，必须能区分真正施加的燃烧和后续扣血。 */
    @Test
    void burnsOnlyAboveTheChosenRoll() throws IOException {
        for (int level : List.of(2, 3)) {
            var replay = fight(team(hero(2, 10104012, level, 200_000)), team(hero(2, 10204012, 1, 200_000)),
                    chance -> chance > 0.65);
            boolean burned = replay.getPhasesList().stream().flatMap(phase -> phase.getEventsList().stream())
                    .anyMatch(event -> event.getConfigId() == 1123200 + level && event.getKind().equals("damage")
                            && event.getActualHpChange() < 0 && event.getTargetId() == 10);
            assertEquals(level == 3, burned);
        }
    }

    /** 高血量混编双方撑到竞技场上限，验证多目标开场和重复触发仍能正常结算。 */
    @Test
    void resolvesBothFourHeroTeamsAtArenaLimit() throws IOException {
        long hp = 1_000_000;
        var attackers = team(hero(2, 10104012, 2, hp), hero(3, 10304005, 3, hp),
                hero(5, 10204004, 2, hp), hero(6, 10204005, 3, hp));
        var defenders = team(hero(2, 10304012, 3, hp), hero(3, 10404003, 2, hp),
                hero(5, 10504002, 3, hp), hero(6, 10504012, 2, hp));
        var replay = fight(attackers, defenders, chance -> chance > 0);
        assertEquals(8, replay.getUnitsCount());
        assertEquals(20, replay.getRounds());
        assertEquals("DEFENDER_WIN", replay.getOutcome());
        assertTrue(replay.getUnitsList().stream().allMatch(unit -> unit.getFinalHp() > 0));
        assertEquals(4, replay.getPhases(0).getEventsList().stream()
                .filter(event -> event.getConfigId() == 3053103 && event.getKind().equals("buff.upsert")).count());
    }

    /** 以四星三阶的完整技能表为底，仅覆盖第三技能的档位，控制暴击与防御，避免抽样偶然漏触发。 */
    private static Unit hero(int position, int template, int level, long hp) {
        var profile = new HeroProfile(Integer.toString(template), template, 80, 4, false, true, 3, null, null, null,
                new HeroEvolutionRules.State(0, 0, null), null, Map.of(), List.of());
        var selected = RULES.select(template, 4, 3).stream()
                .map(skill -> skill.skillId() == template * 10 + 3 ? new Skill(skill.skillId(), level) : skill).toList();
        var attributes = new HashMap<>(Map.of(101, 200L - position, 150, DEFENSE.coefficient(4),
                207, 10_000L, 220, 1000L, 223, hp, 224, 100L));
        RULES.contribute(template, 4, 3, (key, value) -> attributes.merge(key, value, Math::addExact));
        return new Unit(position, profile, attributes, selected, HeroBattleAttributeUtils.opening(attributes),
                RULES.battleSchedule(selected), ELEMENTS.element(template));
    }

    private static Input team(Unit... units) {
        return new Input(1, 1, 1, List.of(units), List.of());
    }

    /** 按完整回复信封检查大小，逐事件重放带符号的实际生命变化，核对每个阶段与最终结算。 */
    static BattleReplay fight(Input attacker, Input defender, DoublePredicate decision) throws IOException {
        var report = SCENARIO.runArenaFormation("arena:pvp:" + ID, attacker, defender, Map.of(), chance -> {
            assertTrue(Double.isFinite(chance));
            return decision.test(chance);
        }, new java.util.Random(4096));
        assertNotEquals(HeroBattleRoundUtils.Outcome.ONGOING, report.outcome());
        assertTrue(report.rounds() > 0 && report.rounds() <= HeroBattleRoundUtils.ARENA_MAX_ROUNDS);
        var frame = Frame.newBuilder().setVersion(1).setKind("response").setName("arena.replay").setId(ID)
                .setConnectionId("\u3000".repeat(128)).setOk(true)
                .setArenaReplay(HeroBattleReplayProtocolUtils.encode(report)).build();
        byte[] encoded = frame.toByteArray();
        assertTrue(encoded.length <= GameProtocolCodec.FRAME_LIMIT);
        var replay = Frame.parseFrom(encoded).getArenaReplay();
        var hp = new HashMap<Integer, Long>();
        var maximum = new HashMap<Integer, Long>();
        replay.getUnitsList().forEach(unit -> {
            hp.put(unit.getUnitId(), unit.getInitialHp());
            maximum.put(unit.getUnitId(), unit.getMaxHp());
        });
        assertEquals(report.frames().size(), replay.getPhasesCount());
        for (int index = 0; index < replay.getPhasesCount(); index++) {
            for (var event : replay.getPhases(index).getEventsList()) {
                if (event.hasActualHpChange()) {
                    int target = event.getTargetId();
                    long current = hp.merge(target, event.getActualHpChange(), Math::addExact);
                    assertTrue(current >= 0 && current <= maximum.get(target));
                }
            }
            assertEquals(report.frames().get(index).after(), hp);
        }
        assertEquals(report.finalHp(), hp);
        return replay;
    }
}
