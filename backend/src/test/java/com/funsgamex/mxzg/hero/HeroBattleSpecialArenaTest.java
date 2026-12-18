/**
 * 按正式模板和直挂等级复现复杂效果在竞技场中的调度，逐场检查真实 Protobuf 战报及生命账。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleInputService.Input;
import com.funsgamex.mxzg.hero.HeroBattleInputService.Unit;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;
import static com.funsgamex.mxzg.hero.HeroBattleProphetFixture.*;

@Timeout(30)
class HeroBattleSpecialArenaTest {
    private static final HeroBattleDefenseRules DEFENSE = new HeroBattleDefenseRules(new ObjectMapper());

    static Stream<Arguments> levels() {
        return Stream.of(
            ranks(101040163, 2, 3), ranks(101040173, 2, 3), ranks(102030032, 2, 3),
            ranks(101050081, 4, 6), ranks(101050083, 4, 6), ranks(101050134, 4, 6),
            ranks(105050171, 4, 6), ranks(101050154, 4, 6), ranks(101050214, 4, 6),
            ranks(101050224, 4, 6), ranks(102050113, 4, 6), ranks(104050143, 4, 6),
            ranks(102050211, 4, 6), ranks(102050223, 4, 6), ranks(103030033, 2, 3),
            ranks(103050083, 4, 6), ranks(103050103, 4, 6), ranks(103050152, 4, 6),
            ranks(104050041, 4, 6), ranks(104050063, 4, 6), ranks(104050091, 4, 6),
            ranks(104050094, 4, 6), ranks(104050141, 4, 6), ranks(104050173, 1, 3),
            ranks(104050174, 1, 3), ranks(104050184, 1, 3), ranks(104050194, 1, 3),
            ranks(104050201, 1, 3), ranks(104050204, 1, 3), ranks(105030013, 2, 3),
            ranks(105050042, 4, 6), ranks(105050091, 4, 6), ranks(105050093, 4, 6),
            ranks(105050104, 4, 6), ranks(105050144, 4, 6), ranks(105050173, 1, 3),
            ranks(105050174, 1, 6), ranks(105050181, 1, 3), ranks(105050183, 1, 3),
            ranks(105050193, 1, 3), ranks(105050194, 1, 3), ranks(105050203, 1, 3),
            ranks(105050204, 1, 3), ranks(105050213, 1, 3), ranks(105050214, 1, 3)).flatMap(stream -> stream);
    }

    private static Stream<Arguments> ranks(int id, int first, int last) {
        return IntStream.rangeClosed(first, last).mapToObj(level -> Arguments.of(id, level));
    }

    /** 41 组共 133 档，替换普攻、变身与纯监听同样必须完成排期。 */
    @ParameterizedTest
    @MethodSource("levels")
    void realFormationRoundTrip(int id, int level) throws IOException {
        var selected = new ArrayList<Skill>();
        selected.add(new Skill(id, level));
        var plan = RULES.effectPlan(id, level);
        assertNotNull(plan, "预检缺少 " + id + ":" + level);
        var root = plan.arts().getFirst().first();
        if (root.type() == 177) {
            root.children().getFirst().effects().stream()
                .filter(e -> e.type() == 1452 && RULES.effectPlan(e.value(0), level) != null)
                .forEach(e -> selected.add(new Skill(e.value(0), level)));
        }
        var attackers = team(hero(2, id / 10, selected), hero(5, NEUTRAL, List.of()));
        var defenders = team(hero(2, NEUTRAL, List.of()), hero(5, 10405005, List.of()));
        var replay = HeroBattleWaveOneArenaTest.fight(attackers, defenders, chance -> chance > 0);
        assertEquals(4, replay.getUnitsCount());
        int expected = plan.opening() ? root.type() == 162 ? root.value(0) : root.buffId() : id;
        String kind = plan.opening() && root.type() != 162 ? "buff.upsert" : "skill.begin";
        assertTrue(replay.getPhasesList().stream().flatMap(phase -> phase.getEventsList().stream())
            .anyMatch(e -> e.getSourceId() == 2 && e.getKind().equals(kind) && e.getConfigId() == expected),
            "待测技能未实际执行 " + id + ":" + level);
    }

    /** 变身主动槽必须来自真实阵容，不得等到濒死时才发现反向装配或缺槽。 */
    @Test
    void invalidFormLoadoutFailsBeforeAnyAction() {
        var defenders = team(hero(2, NEUTRAL, List.of()));
        for (var slots : List.of(List.of(new Skill(105050211, 1)),
                List.of(new Skill(105050217, 1), new Skill(105050213, 1)),
                List.of(new Skill(105050211, 1), new Skill(105050213, 1), new Skill(105050217, 1)))) {
            var skills = new ArrayList<>(slots);
            skills.add(new Skill(105050214, 1));
            var attackers = team(hero(2, 10505021, skills));
            var error = assertThrows(IllegalArgumentException.class, () -> SCENARIO.runArenaFormation(
                    "arena:pvp:00000000-0000-0000-0000-000000000001", attackers, defenders, Map.of(),
                    chance -> fail("校验失败前不应抽样")));
            assertTrue(error.getMessage().contains("换技槽"));
        }
    }

    private static Unit hero(int position, int template, List<Skill> extra) {
        var profile = new HeroProfile(template + ":" + position, template, 100, 5, false, true, 5, null, null, null,
                new HeroEvolutionRules.State(0, 0, null), null, Map.of(), List.of());
        var selected = new ArrayList<>(extra);
        selected.add(new Skill(template * 10, 0));
        var attributes = new HashMap<>(Map.of(101, 200L - position, 150, DEFENSE.coefficient(5),
                207, 10_000L, 220, 1000L, 223, 40_000L, 224, 100L));
        return new Unit(position, profile, attributes, selected, HeroBattleAttributeUtils.opening(attributes),
                RULES.battleSchedule(selected), ELEMENTS.element(template));
    }

    private static Input team(Unit... units) {
        return new Input(1, 1, 1, List.of(units), List.of());
    }
}
