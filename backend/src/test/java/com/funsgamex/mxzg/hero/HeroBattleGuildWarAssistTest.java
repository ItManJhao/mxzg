/** 公会战助战效果的确定性引擎验收，真实出手、增益及换位进入相同战报。 */
package com.funsgamex.mxzg.hero;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class HeroBattleGuildWarAssistTest {
    /** 合法回放编号只绑定本次引擎夹具。 */
    private static final String SCENARIO = "guild-war:00000000-0000-4000-8000-000000000001";

    /** 助战首回合不攻击或承伤；次回合补最低阵亡位并应用七星实表增益。 */
    @Test
    void movesHelperIntoFallenPositionBeforeRoundActions() throws IOException {
        var scenario = new HeroBattleChapterScenario(JsonMapper.builder().build());
        var original = scenario.initial().getFirst();
        var front = unit(original, 2, 5, 90, 1, 50);
        var second = unit(original, 5, 5, 1000, 1, 70);
        var helper = unit(original, 9, 7, 2000, 5000, 350);
        var enemy = unit(original, 2, 5, 2000, 600, 300);
        var battle = scenario.runGuildWarFormation(SCENARIO, List.of(front, second, helper), List.of(enemy),
                Map.of(), Map.of(), new Random(42));
        var replay = HeroBattleReplayProtocolUtils.encode(battle);
        assertEquals("ATTACKER_WIN", replay.getOutcome());
        var phase = replay.getPhasesList().stream().filter(value -> value.getEventsList().stream()
                .anyMatch(event -> event.getKind().equals("helper-enter"))).findFirst().orElseThrow();
        assertEquals(2, phase.getRound());
        assertEquals(0, phase.getSourceId());
        var entry = phase.getEventsList().stream().filter(event -> event.getKind().equals("helper-enter"))
                .findFirst().orElseThrow();
        assertEquals(17, entry.getSourceId());
        assertEquals(2, entry.getTargetId());
        assertEquals(13_000_001, entry.getConfigId());
        assertTrue(phase.getEventsList().stream().anyMatch(event -> event.getKind().equals("buff.upsert")
                && event.getConfigId() == 13_070_001 && event.getTargetId() == 17));
        assertTrue(phase.getEventsList().stream().anyMatch(event -> event.getKind().equals("buff.upsert")
                && event.getConfigId() == 13_070_001 && event.getTargetId() == 5));
        assertFalse(replay.getPhasesList().stream().filter(value -> value.getRound() == 1)
                .flatMap(value -> value.getEventsList().stream())
                .anyMatch(event -> event.getKind().equals("damage") && (event.getSourceId() == 17 || event.getTargetId() == 17)));
        assertTrue(replay.getPhasesList().stream().anyMatch(value -> value.getRound() == 2 && value.getSourceId() == 17));
        String export = System.getProperty("mxzg.test.guild-war.battle-fixture-directory");
        if (export != null) {
            var directory = Files.createDirectories(Path.of(export));
            Files.write(directory.resolve("guild-war-helper.pb"), replay.toByteArray());
        }
    }

    /** 使用实际普攻排期，通过确定攻防速控制各回合的死亡和换位。 */
    private static Unit unit(Unit original, int position, int star, long hp, long attack, long speed) {
        var attributes = new HashMap<>(original.attributes());
        attributes.put(223, hp);
        attributes.put(220, attack);
        attributes.put(101, speed);
        attributes.put(150, 100L);
        attributes.put(224, 0L);
        attributes.put(102, 0L);
        var ordinary = original.skills().stream().filter(skill -> skill.activeType() == 2).toList();
        return new Unit(position, 2, original.template(), 80, star, 0, position, attributes,
                HeroBattleAttributeUtils.opening(attributes), ordinary);
    }
}
