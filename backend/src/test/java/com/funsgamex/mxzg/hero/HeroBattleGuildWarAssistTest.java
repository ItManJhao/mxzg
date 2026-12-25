/** 公会战助战效果的确定性引擎验收，真实出手、增益及换位进入相同战报。 */
package com.funsgamex.mxzg.hero;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.goddess.GoddessService.BattleGoddess;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.GoddessCombatant;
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

    /** 十三星有最后一档增益，十四星仍接管阵亡位且出手，但不能回退套用十三星增益。 */
    @Test
    void fourteenStarHelperTakesOverWithoutThirteenStarBuff() {
        var scenario = new HeroBattleChapterScenario(JsonMapper.builder().build());
        var original = scenario.initial().getFirst();
        var front = unit(original, 2, 5, 90, 1, 50);
        var second = unit(original, 5, 5, 1000, 1, 70);
        var enemy = unit(original, 2, 5, 2000, 600, 300);
        for (int star : List.of(13, 14)) {
            var helper = unit(original, 9, star, 2000, 5000, 350);
            var battle = scenario.runGuildWarFormation(SCENARIO, List.of(front, second, helper), List.of(enemy),
                    Map.of(), Map.of(), new Random(42));
            var replay = HeroBattleReplayProtocolUtils.encode(battle);
            var events = replay.getPhasesList().stream().flatMap(phase -> phase.getEventsList().stream()).toList();
            assertTrue(events.stream().anyMatch(event -> event.getKind().equals("helper-enter")
                    && event.getSourceId() == 17 && event.getTargetId() == 2));
            assertTrue(replay.getPhasesList().stream().anyMatch(phase -> phase.getRound() == 2 && phase.getSourceId() == 17));
            assertEquals(star == 13, events.stream().anyMatch(event -> event.getKind().equals("buff.upsert")
                    && event.getConfigId() == 13_130_001));
        }
    }

    /** 五系原表女神达到三点能量后实际释放技能，女神不出现在英雄名单或受击目标中。 */
    @Test
    void castsAllFiveGoddessesAtThirdPreRound() throws IOException {
        var mapper = JsonMapper.builder().build();
        var rules = new HeroSkillPanelRules(mapper);
        var scenario = new HeroBattleChapterScenario(mapper);
        var original = scenario.initial().getFirst();
        var ally = unit(original, 2, 5, 100_000, 1, 300);
        var enemy = unit(original, 2, 5, 100_000, 1, 200);
        for (int family = 1; family <= 5; family++) {
            int skillId = 200_000_001 + family * 10_000;
            for (int level = 1; level <= 12; level++) {
                assertFalse(rules.guildWarGoddessArts(skillId, level).isEmpty(), "技能配置 " + skillId + "/" + level);
            }
            var goddess = new BattleGoddess(10_001 + family * 100, 100, skillId, 12, 1, 2, 4_000);
            var battle = scenario.runGuildWarFormation(SCENARIO, List.of(ally), List.of(enemy),
                    Map.of(), Map.of(), new GoddessCombatant(goddess, 0), null, new Random(42) {
                        /** 保证真实技能和周期附加概率的判定可重复。 */
                        @Override
                        public double nextDouble() {
                            return 0;
                        }
                    });
            var replay = HeroBattleReplayProtocolUtils.encode(battle);
            assertEquals(2, replay.getUnitsCount());
            assertEquals(19, replay.getGoddesses(0).getUnitId());
            assertEquals(0, replay.getGoddesses(0).getInitialEnergy());
            var events = replay.getPhasesList().stream().flatMap(phase -> phase.getEventsList().stream()).toList();
            assertEquals(List.of(1, 2, 0), events.stream().filter(event -> event.getKind().equals("goddess-energy"))
                    .limit(3).map(event -> event.getGoddessEnergy()).toList());
            var thirdRound = replay.getPhasesList().stream()
                    .filter(phase -> phase.getRound() == 3 && phase.getSourceId() == 0)
                    .findFirst().orElseThrow().getEventsList();
            assertTrue(thirdRound.stream().anyMatch(event -> event.getKind().equals("skill.begin")
                    && event.getConfigId() == skillId && event.getSourceId() == 19), "技能族 " + family);
            assertTrue(thirdRound.stream().anyMatch(event -> event.getKind().equals("damage")
                    && event.getSourceId() == 19 && event.getTargetId() == 10
                    && event.getActualHpChange() == -4_000), "实际出手 " + family);
            int attachedBuff = 9_011_312 + (family - 1) * 10_000;
            if (family == 3) {
                assertFalse(thirdRound.stream().anyMatch(event -> event.getKind().equals("recovery")
                        && event.getSourceId() == 19), "原版女神一点最大生命的治疗值向下取整");
            } else {
                assertTrue(thirdRound.stream().anyMatch(event -> event.getKind().equals("buff.upsert")
                        && event.getConfigId() == attachedBuff && event.getTargetId() == 10), "技能附加 " + family);
            }
            if (family == 1) {
                assertTrue(replay.getPhasesList().stream().filter(phase -> phase.getRound() == 4)
                        .flatMap(phase -> phase.getEventsList().stream())
                        .anyMatch(event -> event.getKind().equals("damage") && event.getSourceId() == 19
                                && event.getConfigId() == attachedBuff + 100 && event.getActualHpChange() == -4_000));
            }
            assertFalse(events.stream().anyMatch(event -> event.getTargetId() == 19
                    && !event.getKind().equals("goddess-energy")));
            String export = System.getProperty("mxzg.test.guild-war.battle-fixture-directory");
            if (export != null) {
                var directory = Files.createDirectories(Path.of(export));
                Files.write(directory.resolve("guild-war-goddess-" + family + ".pb"), replay.toByteArray());
            }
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
