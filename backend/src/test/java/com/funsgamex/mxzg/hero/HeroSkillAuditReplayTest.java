/**
 * 技能验收台的竞技场实战样本。仅在内存中指定双方属性与技能档位，
 * 由正式排期、战场和协议生成完整战报。用 -Dmxzg.skill.audit.output 指定导出目录。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleInputService.Input;
import com.funsgamex.mxzg.hero.HeroBattleInputService.Unit;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.function.DoublePredicate;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static com.funsgamex.mxzg.hero.HeroBattleProphetFixture.ELEMENTS;
import static com.funsgamex.mxzg.hero.HeroBattleProphetFixture.RULES;
import static org.junit.jupiter.api.Assertions.*;

class HeroSkillAuditReplayTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final HeroBattleDefenseRules DEFENSE = new HeroBattleDefenseRules(MAPPER);
    private static final int[] POSITIONS = {2, 5, 3, 6, 1, 7};
    private final Set<Cast> missing = new LinkedHashSet<>();
    private final Map<String, BattleReplay> samples = new LinkedHashMap<>();
    private final Map<Integer, Integer> ordinary = new LinkedHashMap<>();

    private record Setup(long hp, long critical, DoublePredicate decision) {}

    private record Cast(int hero, int skill, int level) {}

    private record Loadout(int hero, List<Skill> skills) {
        Loadout(int hero, Skill... skills) {
            this(hero, List.of(skills));
        }
    }

    /** 仅当全部直挂等级真实出手后才允许导出。默认单测在内存中验收。 */
    @Test
    void replayEveryConfiguredCast() throws IOException {
        loadTargets();
        assertEquals(109, missing.stream().map(Cast::hero).distinct().count());
        assertEquals(260, missing.stream().map(Cast::skill).distinct().count());
        assertEquals(685, missing.size());
        specialMatches();
        mixedMatches();
        assertTrue(missing.isEmpty(), () -> "未实际出手的技能等级 " + missing);

        String output = System.getProperty("mxzg.skill.audit.output");
        if (output != null && !output.isBlank()) {
            Path directory = Files.createDirectories(Path.of(output));
            for (var sample : samples.entrySet()) {
                Files.write(directory.resolve("audit-" + sample.getKey() + ".pb"), sample.getValue().toByteArray());
            }
        }
    }

    /** 按正式英雄五槽展开配置。被动、变身衍生技能和非英雄模板不计入直挂目标。 */
    private void loadTargets() throws IOException {
        var templates = new LinkedHashMap<Integer, Integer>();
        for (var row : rows("herotype")) {
            if (row.path("kind").asInt() != 1) {
                continue;
            }
            int hero = row.path("type").asInt();
            ordinary.put(hero, row.path("skill_5").asInt());
            for (int slot = 1; slot <= 5; slot++) {
                int id = row.path("skill_" + slot).asInt();
                if (id > 0) {
                    templates.put(id, hero);
                }
            }
        }
        for (var row : rows("heroskill")) {
            int id = row.path("type").asInt();
            int type = row.path("active_type").asInt();
            if (templates.containsKey(id) && (type == 1 || type == 2)) {
                missing.add(new Cast(templates.get(id), id, row.path("level").asInt()));
            }
        }
    }

    /** 变身需要真实血线和原始槽位，单独布阵避免在换技前已结算。 */
    private void specialMatches() throws IOException {
        var target = new Loadout(10105008);
        var helper = new Loadout(10405005);
        var dragon = play("01-osiris", critical(4500), new Loadout(10405018, new Skill(104050181, 3),
                new Skill(104050183, 3)), target, target, helper);
        assertForm(dragon, 4186103, 104050185);
        var panda = play("02-panda", critical(13000), new Loadout(10505021, new Skill(105050214, 3),
                new Skill(105050211, 3), new Skill(105050213, 3)), target, target, helper);
        assertForm(panda, 5215103, 105050216, 105050217, 105050218);
        play("03-duel", new Setup(11000, 0, chance -> chance > 0),
                new Loadout(10505017, new Skill(105050171, 6), new Skill(105050173, 3)),
                new Loadout(10105020, new Skill(101050201, 3), new Skill(101050203, 6)));
        play("04-normal", critical(1600), new Loadout(10101001, new Skill(101010011, 1)),
                new Loadout(10201001, new Skill(102010011, 1)));
        play("05-nile", critical(3500), new Loadout(10105020, new Skill(101050201, 3)),
                new Loadout(10301001, new Skill(103010011, 1)));
        var limit = play("20-limit", new Setup(100000, 0, chance -> chance > 0),
                new Loadout(10101001, new Skill(101010011, 3)), new Loadout(10201001, new Skill(102010011, 3)));
        assertEquals(20, limit.getRounds());
    }

    /** 固定暴击及非零概率效果，以便稳定复现血线和换技时点。 */
    private Setup critical(long hp) {
        return new Setup(hp, 10000, chance -> chance > 0);
    }

    /** 核对二号位英雄确实触发 13 类变身表现并用新槽位出手。 */
    private void assertForm(BattleReplay replay, int presentation, int... skills) {
        var events = replay.getPhasesList().stream().flatMap(phase -> phase.getEventsList().stream())
                .filter(event -> event.getSourceId() == 2).toList();
        assertTrue(events.stream().anyMatch(event -> event.getKind().equals("presentation")
                && event.getConfigId() == presentation));
        for (int id : skills) {
            assertTrue(events.stream().anyMatch(event -> event.getKind().equals("skill.begin")
                    && event.getConfigId() == id), "未使用变身技能 " + id);
        }
    }

    /** 优先分配剩余等级较多的英雄。同一技能每场只装配一档，未能出手则换队补测。 */
    private void mixedMatches() throws IOException {
        var random = new Random(8675);
        // 混编关闭暴击和非必中的效果，减少控制导致的跳过行动。
        var setup = new Setup(4000, 0, chance -> chance >= 1);
        for (int game = 1; !missing.isEmpty(); game++) {
            play("mix-" + game, setup, nextLineup(random));
        }
    }

    /** 以固定种子打散同优先级英雄的站位，最后只剩一名时补上普攻对手。 */
    private Loadout[] nextLineup(Random random) {
        var byHero = new LinkedHashMap<Integer, List<Cast>>();
        for (var cast : missing) {
            byHero.computeIfAbsent(cast.hero, key -> new ArrayList<>()).add(cast);
        }
        var heroes = new ArrayList<>(byHero.keySet());
        Collections.shuffle(heroes, random);
        heroes.sort(Comparator.comparingInt((Integer hero) -> byHero.get(hero).size()).reversed());
        var lineup = new ArrayList<Loadout>();
        int capacity = POSITIONS.length * 2;
        for (int hero : heroes.subList(0, Math.min(capacity, heroes.size()))) {
            var selected = new LinkedHashMap<Integer, Skill>();
            for (var cast : byHero.get(hero)) {
                if (cast.skill != ordinary.get(hero)) {
                    selected.putIfAbsent(cast.skill, new Skill(cast.skill, cast.level));
                }
            }
            lineup.add(new Loadout(hero, List.copyOf(selected.values())));
        }
        if (lineup.size() == 1) {
            lineup.add(new Loadout(10105008));
        }
        return lineup.toArray(Loadout[]::new);
    }

    /** 调用竞技场实战夹具，逐事件对账且完整信封往返后才采集。 */
    private BattleReplay play(String name, Setup setup, Loadout... lineup) throws IOException {
        int split = (lineup.length + 1) / 2;
        var replay = HeroBattleWaveOneArenaTest.fight(team(lineup, 0, split, setup),
                team(lineup, split, lineup.length, setup), setup.decision);
        var units = new LinkedHashMap<Integer, Integer>();
        replay.getUnitsList().forEach(unit -> units.put(unit.getUnitId(), unit.getTemplateId()));
        var casts = new LinkedHashSet<Cast>();
        for (var phase : replay.getPhasesList()) {
            for (var event : phase.getEventsList()) {
                if (event.getKind().equals("skill.begin")) {
                    casts.add(new Cast(units.get(event.getSourceId()), event.getConfigId(), event.getSkillLevel()));
                }
            }
        }
        boolean progressed = missing.removeAll(casts);
        assertTrue(progressed, () -> "本场没有新增出手 " + name + "，缺少 " + missing);
        samples.put(name, replay);
        return replay;
    }

    /** 选用前后三格。每个测试角色均带原版普通攻击，面板独立于真实玩家和数据库。 */
    private Input team(Loadout[] lineup, int from, int to, Setup setup) {
        var units = new ArrayList<Unit>();
        for (int index = from; index < to; index++) {
            var loadout = lineup[index];
            int position = POSITIONS[index - from];
            int hero = loadout.hero;
            var profile = new HeroProfile(hero + ":" + position, hero, 100, 5, false, true, 5, null, null, null,
                    new HeroEvolutionRules.State(0, 0, null), null, Map.of(), List.of());
            var skills = new ArrayList<>(loadout.skills);
            skills.add(new Skill(ordinary.get(hero), 0));
            var attributes = Map.of(101, 200L - position, 150, DEFENSE.coefficient(5),
                    207, setup.critical, 220, 1000L, 223, setup.hp, 224, 100L);
            units.add(new Unit(position, profile, attributes, skills, HeroBattleAttributeUtils.opening(attributes),
                    RULES.battleSchedule(skills), ELEMENTS.element(hero)));
        }
        return new Input(1, 1, 1, units, List.of());
    }

    private JsonNode rows(String name) throws IOException {
        try (var input = getClass().getResourceAsStream("/gameplay/" + name + ".json")) {
            return MAPPER.readTree(input).path("rows");
        }
    }
}
