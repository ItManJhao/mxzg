/**
 * B 类全等级竞技场契约。用正式模板的普攻和指定的待测技能组作内存编队，
 * 保持其他尚未支持的技能独立拒绝，逐阶段核算每条真实战报。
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
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;
import static com.funsgamex.mxzg.hero.HeroBattleProphetFixture.*;

@Timeout(30)
class HeroBattleExtendedArenaTest {
    private static final HeroBattleDefenseRules DEFENSE = new HeroBattleDefenseRules(new ObjectMapper());

    static Stream<Arguments> levels() {
        return Stream.concat(
            Stream.of(101050071, 101050203, 101050204, 101050221, 102050093, 102050094, 104050051,
                104050053, 105050041, 105050054).flatMap(id -> ranks(id, 4)),
            Stream.concat(Stream.of(101050233, 101050234, 104050171, 104050183, 104050203, 105050171,
                105050184, 105050201).flatMap(id -> ranks(id, 1)), Stream.of(Arguments.of(105050182, 3))));
    }

    private static Stream<Arguments> ranks(int id, int first) {
        return IntStream.range(first, first + 3).mapToObj(level -> Arguments.of(id, level));
    }

    /** 50 个 B 等级及同形的 C 等级，英雄以真实普通攻击参与多目标对战。 */
    @ParameterizedTest
    @MethodSource("levels")
    void realFormationRoundTrip(int id, int level) throws IOException {
        var selected = new ArrayList<Skill>();
        selected.add(new Skill(id, level));
        if (id == 104050183) {
            selected.add(new Skill(104050181, level));
        }
        var attackers = team(hero(2, id / 10, selected), hero(5, NEUTRAL, List.of()));
        var defenders = team(hero(2, NEUTRAL, List.of()), hero(5, 10405005, List.of()));
        var replay = HeroBattleWaveOneArenaTest.fight(attackers, defenders, chance -> chance > 0);
        assertEquals(4, replay.getUnitsCount());
        var plan = RULES.effectPlan(id, level);
        int expected = plan.arts().getFirst().first().buffId();
        String kind = plan.opening() ? "buff.upsert" : "presentation";
        assertTrue(replay.getPhasesList().stream().flatMap(p -> p.getEventsList().stream())
            .anyMatch(event -> event.getSourceId() == 2 && event.getKind().equals(kind)
                && event.getConfigId() == expected), "未执行待测档位 " + expected);
    }

    private static Unit hero(int position, int template, List<Skill> extra) {
        var profile = new HeroProfile(Integer.toString(template), template, 100, 5, false, true, 5, null, null, null,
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
