/** 真实战斗引擎逐关预检以及关键关回放体量检查，样本仅在显式指定交接目录时输出。 */
package com.funsgamex.mxzg.timetower;

import com.funsgamex.mxzg.goddess.GoddessService.BattleGoddess;
import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroBattleDragon;
import com.funsgamex.mxzg.hero.HeroBattleInputService.Input;
import com.funsgamex.mxzg.hero.HeroBattleInputService.Unit;
import com.funsgamex.mxzg.hero.HeroEvolutionRules;
import com.funsgamex.mxzg.hero.HeroJewelRepository.Item;
import com.funsgamex.mxzg.hero.HeroJewelRules;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroSkillPanelRules;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

class TimeTowerBattleTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final TimeTowerRules RULES = new TimeTowerRules(MAPPER,
            new ClassPathResource("gameplay/time-tower-rules.json"));
    private static final HeroSkillPanelRules SKILLS = new HeroSkillPanelRules(MAPPER);
    private static final TimeTowerBattle BATTLE = new TimeTowerBattle(
            new HeroLineupBattleService(null, MAPPER), new HeroJewelRules(MAPPER), RULES);

    /** 固定攻速与血量，只改攻方测试快照，不弱化守军，也不跳过技能或伤害。 */
    private Unit unit(int pos, int template, long attack, long hp, Integer fashion, HeroProfile.Gems gems) {
        var hero = new HeroProfile("hero-" + pos, template, 260, 11, false, true, 6, null, null, null,
                new HeroEvolutionRules.State(0, 0, null), gems, null, null, fashion, null, Map.of(), List.of());
        var attrs = Map.of(101, 10_000L, 150, 500L, 220, attack, 223, hp, 224, 100L);
        var skills = SKILLS.select(template, 11, 6);
        return new Unit(pos, hero, attrs, skills, HeroBattleAttributeUtils.opening(attrs),
                SKILLS.battleSchedule(skills), SKILLS.battleIdentity(template).element());
    }

    @Test
    void jewelsCountEachSocketOnTheSavedTeamOnly() {
        var three = new HeroProfile.Gems(List.of(new Item("a", 1011008, 1),
                new Item("b", 1021008, 2), new Item("c", 1031008, 3)));
        var first = unit(2, 10105008, 10, 10, null, three);
        var extra = unit(3, 10105008, 10, 10, null, new HeroProfile.Gems(List.of(new Item("d", 1011001, 1))));
        var none = unit(5, 10105008, 10, 10, null, null);
        assertEquals(0, BATTLE.teamJewelStars(new Input(1, 1, 1, List.of(), List.of())));
        assertEquals(24, BATTLE.teamJewelStars(new Input(1, 1, 1, List.of(first, none), List.of())));
        assertEquals(25, BATTLE.teamJewelStars(new Input(1, 1, 1, List.of(first, extra, none), List.of())));
    }

    /** 一千场都必须成功执行、验证并编码，逐站位核对六千份守军。 */
    @Test
    void everyMissionRunsAndEveryGuardMatchesTheFrozenReport() {
        var solo = new Input(1, 1, 1, List.of(unit(2, 10204013, 1, 10, null, null)), List.of());
        int largest = 0;
        int count = 0;
        for (int mission = 1; mission <= RULES.limit(); mission++) {
            var replay = BATTLE.fight(solo, mission, chance -> chance >= 1);
            assertEquals("timetower:" + mission, replay.getScenario());
            assertTrue(replay.getRounds() > 0 && replay.getRounds() <= RULES.roundLimit());
            assertEquals(7, replay.getUnitsCount());
            for (var guard : RULES.guards(mission)) {
                var unit = replay.getUnitsList().stream()
                        .filter(u -> u.getFaction() == 2 && u.getPosition() == guard.position()).findFirst().orElseThrow();
                assertEquals(guard.templateId(), unit.getTemplateId());
                assertEquals(guard.level(), unit.getLevel());
                assertEquals(guard.star(), unit.getStar());
                count++;
            }
            largest = Math.max(largest, replay.getSerializedSize());
            if (mission == 1000) {
                assertNotEquals("ATTACKER_WIN", replay.getOutcome());
            }
        }
        assertEquals(6000, count);
        assertTrue(largest < GameProtocolCodec.FRAME_LIMIT);
        System.out.println("timetower missions=1000 guards=" + count + " maxSoloBytes=" + largest);
    }

    /** 限制我方只用确定性的普通攻击，实跑满十回合后取胜，实际战报应落在第五档。 */
    @Test
    void longVictoryEarnsFifthMarkWithoutSkipping() {
        var source = unit(2, 10204013, 160_000L, 3_000_000_000L, null, null);
        var attacks = source.skillSchedule().stream().filter(skill -> skill.activeType() == 2).toList();
        var hero = new Unit(source.position(), source.hero(), source.attributes(), source.skills(),
                source.opening(), attacks, source.element());
        var replay = BATTLE.fight(new Input(1, 1, 1, List.of(hero), List.of()), 1, chance -> chance >= .5);
        assertEquals("ATTACKER_WIN", replay.getOutcome());
        assertTrue(replay.getRounds() >= 10 && replay.getRounds() <= 15);
        var progress = RULES.advance(1, replay.getRounds(), List.of());
        assertEquals(5, progress.mark());
        assertEquals(0, progress.jumpedCount());
        assertEquals(List.of(5), progress.marks());
        assertTrue(replay.getSerializedSize() < GameProtocolCodec.FRAME_LIMIT);
        System.out.println("timetower grade=5 rounds=" + replay.getRounds() + " bytes=" + replay.getSerializedSize());
    }

    private Input party(long attack) {
        long hp = 3_000_000_000L;
        var team = List.of(unit(2, 10105008, attack, hp, 30101001, null),
                unit(3, 10305007, attack, hp, 30305001, null),
                unit(5, 10205021, attack, hp, 30201211, null),
                unit(6, 10205022, attack, hp, 30205221, null),
                unit(7, 10204013, attack, hp, null, null), unit(8, 10105011, attack, hp, null, null));
        var dragon = HeroBattleDragon.fromRelics(217, List.of(2011001, 2011002, 2011003, 2011005));
        var goddess = new BattleGoddess(10101, 100, 200010001, 12, 1, 2, 4000, 10801);
        return new Input(3, 2, 1, team, List.of(), dragon, goddess);
    }

    /** 真实 6v6 战报，覆盖首领、最后一档宝石限制、满关、冻结皮肤和高战跳关。 */
    @Test
    void keyReplaysRemainWithinFrameBudget() throws Exception {
        String output = System.getProperty("mxzg.timeTowerSamples");
        for (int mission : List.of(1, 7, 721, 722, 999, 1000)) {
            var replay = BATTLE.fight(party(mission <= 7 ? 100_000_000L : 500_000L), mission, chance -> chance >= .5);
            assertEquals(12, replay.getUnitsCount());
            assertEquals(4, replay.getUnitsList().stream().filter(u -> u.getFashionId() > 0).count());
            assertEquals(10801, replay.getGoddesses(0).getGoddess().getFashionId());
            assertEquals(1, replay.getDragonsCount());
            byte[] bytes = replay.toByteArray();
            assertTrue(bytes.length < GameProtocolCodec.FRAME_LIMIT - 1024);
            assertEquals(replay, BattleReplay.parseFrom(bytes));
            System.out.println(replay.getScenario() + " " + replay.getOutcome()
                    + " rounds=" + replay.getRounds() + " bytes=" + bytes.length);
            if (mission == 1) {
                assertEquals("ATTACKER_WIN", replay.getOutcome());
                assertEquals(6, RULES.advance(mission, replay.getRounds(), List.of()).jumpedToMission());
            }
            if (output != null && !output.isBlank()) {
                Files.createDirectories(Path.of(output));
                Files.write(Path.of(output, mission + ".pb"), bytes);
            }
        }
    }
}
