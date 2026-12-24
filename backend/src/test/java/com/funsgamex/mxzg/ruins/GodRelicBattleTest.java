/** 遗迹战斗全量预检。逐关执行原表守军技能，按需只向指定验证目录导出标准二进制战报。 */
package com.funsgamex.mxzg.ruins;

import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroBattleRoundUtils;
import com.funsgamex.mxzg.hero.HeroSkillPanelRules;
import com.funsgamex.mxzg.ruins.GodRelicTargets.Fighter;
import com.funsgamex.mxzg.ruins.GodRelicTargets.Wave;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

class GodRelicBattleTest {
    /** 仅给测试攻方提高生命与攻击，低速让守军先行动；敌方不改属性、技能或概率。 */
    private List<Unit> attackers(ObjectMapper mapper, boolean weak) {
        var panel = new HeroSkillPanelRules(mapper);
        var team = new ArrayList<Unit>();
        int[] templates = {10204013, 10105010, 10205011, 10105011, 10305010, 10205023};
        int[] positions = {2, 3, 5, 6, 7, 8};
        for (int i = 0; i < templates.length; i++) {
            var ordinary = panel.battleSchedule(panel.select(templates[i], 9, 3)).stream()
                    .filter(skill -> skill.activeType() == 2).toList();
            var attributes = Map.of(101, 5L, 150, 500L, 220, weak ? 1L : 100_000_000L,
                    223, weak ? 1L : 100_000_000L, 224, 100L);
            team.add(new Unit(positions[i], 1, templates[i], 100, 9, 3, positions[i], attributes,
                    HeroBattleAttributeUtils.opening(attributes), ordinary));
        }
        return team;
    }

    /** 验证 360 次挑战的 396 份标准战报，并断言首波失败不会进入第二波。 */
    @Test
    void everyMissionAndBothWavesUseTheRealGuards() throws Exception {
        var mapper = new ObjectMapper();
        var engine = new HeroBattleChapterScenario(mapper);
        var team = attackers(mapper, false);
        var destination = System.getProperty("ruins.replay.dir");
        if (destination != null) {
            Files.createDirectories(Path.of(destination));
        }
        GodRelicRules.Config config;
        try (var source = getClass().getResourceAsStream("/gameplay/god-relic-rules.json")) {
            config = mapper.readValue(source, GodRelicRules.Config.class);
        }
        int guards = 0;
        int doubleWaves = 0;
        int injured = 0;
        for (var mission : config.missions()) {
            int id = mission.missionId();
            var waves = GodRelicBattle.enemies(mission);
            var reports = assertDoesNotThrow(() -> engine.runRuinsWaves(id, team, waves, new Random(id)), "关卡 " + id);
            assertEquals(id % 10 == 0 ? 2 : 1, reports.size(), "关卡 " + id);
            for (int i = 0; i < reports.size(); i++) {
                var report = reports.get(i);
                assertEquals("ruins:" + id + ":" + (i + 1), report.scenario());
                assertTrue(report.turns().stream().anyMatch(turn -> turn.sourceId() > 8), report.scenario());
                assertEquals(HeroBattleRoundUtils.Outcome.ATTACKER_WIN, report.outcome(), report.scenario());
                for (var unit : report.initial()) {
                    if (unit.faction() == 2) {
                        guards++;
                        assertEquals(unit.opening().maxHp(), unit.opening().hp());
                    } else if (i > 0) {
                        assertEquals(reports.getFirst().finalHp().get(unit.id()).longValue(), unit.opening().hp());
                        if (unit.opening().hp() < unit.opening().maxHp()) {
                            injured++;
                        }
                    }
                }
                var wire = assertDoesNotThrow(() -> HeroBattleReplayProtocolUtils.encode(report), report.scenario());
                if (destination != null) {
                    Files.write(Path.of(destination, "ruins-" + id + "-" + (i + 1) + ".bin"), wire.toByteArray());
                }
            }
            if (reports.size() == 2) {
                doubleWaves++;
            }
        }
        assertEquals(2376, guards);
        assertEquals(36, doubleWaves);
        assertTrue(injured > 0);
        var failed = engine.runRuinsWaves(10, attackers(mapper, true),
                GodRelicBattle.enemies(config.missions().get(9)), new Random(10));
        assertEquals(1, failed.size());
        assertNotEquals(HeroBattleRoundUtils.Outcome.ATTACKER_WIN, failed.getFirst().outcome());
    }

    private boolean passes(int target, Wave... waves) {
        return GodRelicTargets.completed(GodRelicTargets.definition(target), List.of(waves));
    }

    /** 半血边界逐人逐波，不能用平均值；实际回合求和，所有阵亡条件都基于波末。 */
    @Test
    void starsUseEveryFinalSnapshotAndTotalRounds() {
        var half = new Fighter(50, 100, 1, 1);
        var healthy = new Wave(true, 4, List.of(half));
        var injured = new Wave(true, 5, List.of(new Fighter(50, 101, 1, 1), new Fighter(100, 100, 2, 2)));
        var fallen = new Wave(true, 1, List.of(half, new Fighter(0, 100, 2, 2)));
        assertTrue(passes(1, healthy, healthy));
        assertFalse(passes(1, healthy, new Wave(false, 1, List.of(half))));
        assertTrue(passes(2, healthy, healthy));
        assertFalse(passes(2, injured, healthy));
        assertTrue(passes(3, healthy, healthy));
        assertFalse(passes(3, healthy, injured));
        assertTrue(passes(4, healthy, injured));
        assertFalse(passes(4, fallen, healthy));
        assertTrue(passes(6, fallen));
        assertThrows(IllegalArgumentException.class, () -> GodRelicTargets.definition(35));
    }

    /** 五个元素和五个职业分别验证 0、1、3、4 人边界，并验证波间不能互补。 */
    @Test
    void elementAndJobDictionaryUsesAllWaves() {
        for (int i = 0; i < 10; i++) {
            var unit = new Fighter(100, 100, i < 5 ? i + 1 : 1, i >= 5 ? i - 4 : 1);
            var absent = new Wave(true, 1, List.of(new Fighter(100, 100, unit.element() % 5 + 1, unit.job() % 5 + 1)));
            var one = new Wave(true, 1, List.of(unit));
            var three = new Wave(true, 1, Collections.nCopies(3, unit));
            var four = new Wave(true, 1, Collections.nCopies(4, unit));
            assertTrue(passes(5 + i, one));
            assertFalse(passes(5 + i, absent, one));
            assertTrue(passes(15 + i, absent));
            assertFalse(passes(15 + i, absent, one));
            assertTrue(passes(25 + i, three));
            assertFalse(passes(25 + i, four, three));
        }
    }
}
