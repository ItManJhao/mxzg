/** 浮空岛实战验证雷顿技能、战损统计与冻结战报。 */
package com.funsgamex.mxzg.floating;

import com.funsgamex.mxzg.goddess.GoddessService.BattleGoddess;
import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario;
import com.funsgamex.mxzg.hero.HeroBattleDragon;
import com.funsgamex.mxzg.hero.HeroBattleHealingExecutor.Trace;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroEvolutionRules;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroSkillPanelRules;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

class FloatingIslandsBattleTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final HeroSkillPanelRules SKILLS = new HeroSkillPanelRules(MAPPER);

    private static final FloatingIslandsRules RULES = new FloatingIslandsRules(MAPPER, new ClassPathResource("gameplay/floating-islands-rules.json"));
    private static final HeroLineupBattleService BATTLES = new HeroLineupBattleService(null, MAPPER);

    private static final LocalDate DAY = LocalDate.of(2026, 12, 29);

    /** 高血低速可完整承受十五回合，攻方仅保留普攻，避免控制或封印干扰技能观测。 */
    private HeroBattleInputService.Unit attacker(int position, int template, long attack, long critical) {
        var hero = new HeroProfile(Integer.toString(position), template, 260, 11, false, true, 6, null, null, null,
                new HeroEvolutionRules.State(0, 0, null), null, Map.of(), List.of());
        var attrs = Map.of(101, 5L, 150, 500L, 220, attack, 223, 3_000_000_000L, 224, 100L, 207, critical);
        var schedule = SKILLS.battleSchedule(SKILLS.select(template, 11, 6)).stream()
                .filter(skill -> skill.activeType() == 2).toList();
        return new HeroBattleInputService.Unit(position, hero, attrs, List.of(),
                HeroBattleAttributeUtils.opening(attrs), schedule, SKILLS.battleIdentity(template).element());
    }

    /** 开场被动随战斗安装，五项均走既有通用预检。 */
    @Test
    void validateAllActions() {
        var scenario = new HeroBattleChapterScenario(MAPPER);
        var schedule = SKILLS.battleSchedule(SKILLS.select(10701001, 12, 6));
        assertEquals(5, schedule.size());
        assertAll(schedule.stream().map(skill -> () -> assertDoesNotThrow(
                () -> scenario.requireSupportedSkill(skill), skill::toString)));
    }

    private static List<Trace> statuses(HeroBattleChapterScenario.Result report, int round) {
        return report.frames().stream().filter(f -> f.round() == round).flatMap(f -> f.trace().stream())
                .filter(e -> e.kind().equals("buff.upsert")).toList();
    }

    /** 强制所有非零概率命中，观察各技能初次目标数、后续燃烧与眩晕。 */
    @Test
    void openingAndActiveSkillsFollowConfiguredAmounts() {
        var lineup = IntStream.of(2, 3, 5, 6, 7, 8).mapToObj(pos -> attacker(pos, 10204013, 50, 0)).toList();
        var input = new HeroBattleInputService.Input(1, 1, 1, lineup, List.of());
        var report = BATTLES.floating(DAY, input, FloatingIslandsBattle.boss(RULES), chance -> chance > 0);
        var boss = report.initial().getLast();
        assertEquals(43_718_499_000_000L, boss.attributes().get(223));
        assertEquals(67_100L, boss.attributes().get(220));
        assertEquals(boss.attributes().get(223), boss.opening().maxHp());
        var passives = statuses(report, 1).stream().filter(e -> e.targetId() == 14).toList();
        assertEquals(List.of(7012101, 7012201, 7012301, 7012401, 7014101),
                passives.stream().map(Trace::configId).toList());
        assertEquals(List.of(1000L, 500L, 3000L, 500L, 99999L), passives.stream()
                .map(e -> SKILLS.controlAttribute(e.configId()).amount()).toList());
        assertTrue(passives.stream().allMatch(e -> e.sourceId() == 14 && e.buff().expiresAt() == 999));
        assertEquals(3, statuses(report, 1).stream().filter(e -> e.configId() == 7011301)
                .map(Trace::targetId).distinct().count());
        assertEquals(6, statuses(report, 2).stream().filter(e -> e.configId() == 7013301)
                .map(Trace::targetId).distinct().count());
        assertEquals(List.of(2, 3, 4), report.frames().stream().filter(f -> f.round() <= 4)
                .filter(f -> f.damages().stream().anyMatch(hit -> hit.buffId() == 7011301))
                .map(HeroBattleChapterScenario.Frame::round).toList());
        assertTrue(report.damages().stream().anyMatch(hit -> hit.buffId() == 7010200));
        HeroBattleReplayProtocolUtils.encode(report);
    }

    /** 攻方复用雷顿三技能作控制探针，20% 附着命中后仍须通过目标的 212 免控。 */
    @Test
    void permanentControlImmunityRejectsStun() {
        var caster = attacker(2, 10701001, 50, 0);
        var moves = SKILLS.battleSchedule(SKILLS.select(10701001, 12, 6)).stream()
                .filter(skill -> skill.activeType() == 2 || skill.skillId() == 107010013).toList();
        var fast = new java.util.HashMap<>(caster.attributes());
        fast.put(101, 9000L);
        var probing = new HeroBattleInputService.Unit(2, caster.hero(), fast, List.of(),
                HeroBattleAttributeUtils.opening(fast), moves, caster.element());
        var input = new HeroBattleInputService.Input(1, 1, 1, List.of(probing), List.of());
        var report = BATTLES.floating(DAY, input, FloatingIslandsBattle.boss(RULES), chance -> chance >= 0.1);
        assertTrue(report.damages().stream().anyMatch(d -> d.sourceId() == 2 && d.buffId() == 7013201));
        assertFalse(report.frames().stream().flatMap(f -> f.trace().stream()).anyMatch(e ->
                e.targetId() == 14 && e.kind().equals("buff.upsert") && e.configId() == 7013301));
    }

    /** 无论胜负按实际战斗日志的六个攻方单位汇总，不能用 Boss 末血反推。 */
    @Test
    void fifteenRoundDamageIsAttackerLogSum() {
        var heroes = IntStream.of(2, 3, 5, 6, 7, 8).mapToObj(pos -> attacker(pos, 10204013, 500_000L, 20000)).toList();
        var input = new HeroBattleInputService.Input(1, 1, 1, heroes, List.of());
        var result = new FloatingIslandsBattle(BATTLES, RULES).fight(input, DAY);
        var report = result.battleReport();
        assertEquals("floating:2026-12-29", report.getScenario());
        assertEquals("DEFENDER_WIN", report.getOutcome());
        assertEquals(15, report.getRounds());
        assertEquals(7, report.getUnitsCount());
        var boss = report.getUnits(6);
        assertEquals(14, boss.getUnitId());
        assertEquals(6, boss.getPosition());
        assertEquals(10701001, boss.getTemplateId());
        assertEquals(43_718_499_000_000L, boss.getInitialHp());
        assertTrue(report.getUnitsList().stream().allMatch(unit -> unit.getInitialHp() == unit.getMaxHp()));
        assertEquals(report.getUnitsList().stream().filter(unit -> unit.getFaction() == 1)
                .mapToLong(unit -> unit.getTotalDamage()).sum(), result.damage());
        assertTrue(result.damage() > 0 && boss.getTotalDamage() > 0);
    }

    /** 六人实战覆盖皮肤、女神幻化、共鸣与四槽圣龙，保留原始 Protobuf 供客户端独立解码。 */
    @Test
    void richReplay() throws Exception {
        var heroes = List.of(dressed(2, 10105008, 30101001), dressed(3, 10305007, 30305001),
            dressed(5, 10205021, 30201211), dressed(6, 10205022, 30205221),
            attacker(7, 10204013, 50, 20000), attacker(8, 10105011, 50, 20000));
        var dragon = HeroBattleDragon.fromRelics(217, List.of(2011001, 2011002, 2011003, 2011005));
        var goddess = new BattleGoddess(10101, 100, 200010001, 12, 1, 2, 4000, 10801);
        var input = new HeroBattleInputService.Input(3, 2, 1, heroes, List.of(), dragon, goddess);
        var replay = new FloatingIslandsBattle(BATTLES, RULES).fight(input, DAY).battleReport();
        assertEquals(15, replay.getRounds());
        assertEquals(7, replay.getUnitsCount());
        for (var hero : heroes.subList(0, 4)) {
            var frozen = replay.getUnitsList().stream().filter(unit -> unit.getUnitId() == hero.position())
                    .findFirst().orElseThrow();
            assertEquals(hero.hero().fashionId(), frozen.getFashionId());
            assertEquals(frozen.getFashionId(), frozen.getPortraitIconId());
            assertEquals(260, frozen.getLevel());
        }
        assertEquals(1, replay.getGoddessesCount());
        assertEquals(10801, replay.getGoddesses(0).getGoddess().getFashionId());
        assertEquals(0, replay.getGoddesses(0).getFinalEnergy());
        assertEquals(1, replay.getDragonsCount());
        assertEquals(dragon.slotSkills(), replay.getDragons(0).getSlotSkillsList());
        assertEquals(dragon.slotSkillLevels(), replay.getDragons(0).getSlotSkillLevelsList());
        var events = replay.getPhasesList().stream().flatMap(phase -> phase.getEventsList().stream()).toList();
        assertTrue(events.stream().anyMatch(event -> event.getSourceId() == 21 && event.getKind().equals("skill.begin")));
        assertFalse(events.stream().anyMatch(event -> event.getSourceId() == 19));
        var bytes = replay.toByteArray();
        assertTrue(bytes.length < GameProtocolCodec.FRAME_LIMIT);
        assertEquals(replay, BattleReplay.parseFrom(bytes));
        System.out.println(replay.getScenario() + " bossHp=" + replay.getUnits(6).getMaxHp() + " bytes=" + bytes.length);
        String output = System.getenv("MXZG_FLOATING_BATTLE_FRAMES");
        if (output != null && !output.isBlank()) {
            Files.createDirectories(Path.of(output));
            Files.write(Path.of(output, "floating.pb"), bytes);
        }
    }

    private HeroBattleInputService.Unit dressed(int position, int template, int fashion) {
        var base = attacker(position, template, 50, 20000L);
        var hero = new HeroProfile(base.hero().id(), template, 260, 11, false, true, 6, null, null, null,
                base.hero().evolution(), null, null, null, fashion, new HeroProfile.Resonance(100, 3), Map.of(), List.of());
        var skills = SKILLS.select(template, 11, 6);
        return new HeroBattleInputService.Unit(position, hero, base.attributes(), skills, base.opening(),
                SKILLS.battleSchedule(skills), base.element());
    }
}
