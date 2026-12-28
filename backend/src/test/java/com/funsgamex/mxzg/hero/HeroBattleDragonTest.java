/** 圣龙四槽排期与标准回放互通。使用真实技能表和战斗引擎，按需输出原始 Protobuf 样本。 */
package com.funsgamex.mxzg.hero;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.goddess.GoddessService.BattleGoddess;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.*;
import com.funsgamex.mxzg.protocol.GameProtocol;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class HeroBattleDragonTest {
    private static final String SCENARIO = "guild-war:00000000-0000-4000-8000-000000000001";
    private final HeroBattleChapterScenario scenario = new HeroBattleChapterScenario(JsonMapper.builder().build());
    private final Unit original = scenario.initial().getFirst();

    /** 各档圣物逐份实战，要求触发后产生业务事件，逐份编码并校验回读。 */
    @Test
    void castsEveryRelicSkillAtEveryStar() throws IOException {
        var rules = new HeroSkillPanelRules(JsonMapper.builder().build());
        var ids = new HashSet<Integer>();
        var buffs = new HashSet<Integer>();
        var types = new HashSet<Integer>();
        for (int family = 1; family <= 15; family++) {
            for (int level = 1; level <= 5; level++) {
                int relic = 2_010_000 + level * 1000 + family;
                var dragon = dragon(relic, 0, 0, 0);
                var skill = dragon.skillAt(1);
                collect(rules.dragonArts(skill), ids, buffs, types);
                var battle = assertDoesNotThrow(() -> battle(dragon, null, null, 2_000_000), "圣物 " + relic);
                var replay = encoded(battle, "dragon-" + skill.skillId() + "-" + level);
                assertEquals(1, replay.getDragonsCount());
                var events = replay.getPhases(0).getEventsList();
                assertTrue(events.stream().anyMatch(e -> e.getSourceId() == 21 && e.getKind().equals("skill.begin")
                        && e.getConfigId() == skill.skillId() && e.getSkillLevel() == skill.level() && e.getDragonNextRound() == 4));
                assertTrue(events.stream().anyMatch(e -> e.getSourceId() == 21
                        && Set.of("damage", "recovery", "buff.upsert").contains(e.getKind())), "无实效 " + relic);
            }
        }
        // 除 art_list 的 135/290 外，109 五档眩晕、221 两条分支还在 value 中暗引 15 个动作和效果。
        assertEquals(150, ids.size());
        assertEquals(305, buffs.size());
        assertEquals(24, types.size());
    }

    private static void collect(List<BattleEffectPlan.Art> arts, Set<Integer> ids, Set<Integer> buffs, Set<Integer> types) {
        for (var art : arts) {
            if (ids.add(art.targets().artId())) {
                for (var buff : art.effects()) {
                    buffs.add(buff.buffId());
                    types.add(buff.type());
                    collect(buff.children(), ids, buffs, types);
                }
            }
        }
    }

    /** 二槽空缺不会前移，女神第三轮先于双龙，首槽延迟攻击在第三轮女神前触发。 */
    @Test
    void preservesEmptySlotsAndCastsAfterGoddess() throws IOException {
        var goddess = new GoddessCombatant(new BattleGoddess(10_101, 100, 200_010_001, 12, 1, 2, 4_000), 0);
        var replay = encoded(battle(dragon(2011001, 0, 2011002, 2011003),
                dragon(2011005, 0, 2011007, 2011008), goddess, 5_000_000), "two-dragons");
        assertEquals(2, replay.getDragonsCount());
        var rounds = replay.getPhasesList().stream().filter(p -> p.getSourceId() == 0).toList();
        assertEquals(List.of(21, 22), casts(rounds.getFirst()));
        assertTrue(casts(rounds.get(1)).isEmpty());
        assertEquals(List.of(19, 21, 22), casts(rounds.get(2)));
        assertEquals(List.of(21, 22), casts(rounds.get(3)));
        assertEquals(List.of(21, 22), casts(rounds.get(4)));
        var firstDamage = rounds.get(2).getEventsList().stream().filter(e -> e.getKind().equals("damage")).findFirst().orElseThrow();
        assertEquals(21, firstDamage.getSourceId());
        assertEquals(11001401, firstDamage.getConfigId());
    }

    /** 开场结束即停止另一方出手，未登记圣龙的旧录像编码不增加任何事件。 */
    @Test
    void firstStrikeCanEndFightBeforeOtherSideCasts() throws IOException {
        var dragon = dragon(2015002, 0, 0, 0);
        var replay = encoded(battle(dragon, dragon, null, 1), "dragon-first-kill");
        assertEquals(1, replay.getPhasesCount());
        assertEquals(List.of(21), casts(replay.getPhases(0)));
        assertTrue(encoded(battle(null, null, null, 10), "legacy").getDragonsList().isEmpty());
    }

    /** 236 照常减免 30%，其固定反弹不能写入圣龙生命、死亡和英雄列表。 */
    @Test
    void reflectedDamageNeverTargetsDragon() throws IOException {
        var shield = HeroBattleProphetFixture.unit(9, HeroBattleProphetFixture.GENESIS,
                new HeroEvolutionRules.Skill(104050151, 2));
        var dragon = dragon(0, 2011002, 0, 0);
        var report = scenario.runGuildWarFormation(SCENARIO, List.of(unit(2, 2_000_000, 310)),
                List.of(shield), Map.of(), Map.of(), null, null, new Random(42), dragon, null);
        var replay = encoded(report, "dragon-reflection");
        assertEquals(2, replay.getUnitsCount());
        var events = replay.getPhasesList().stream().flatMap(phase -> phase.getEventsList().stream()).toList();
        assertTrue(events.stream().anyMatch(e -> e.getKind().equals("buff.upsert") && e.getConfigId() == 4151402));
        assertTrue(events.stream().noneMatch(e -> e.getTargetId() == 21 || e.getTargetId() == 22));
        var hit = events.stream().filter(e -> e.getSourceId() == 21 && e.getKind().equals("damage")).findFirst().orElseThrow();
        long base = (long) (dragon.attributes().get(220) * 2.06);
        assertEquals(-(base - (long) (base * .3)), hit.getActualHpChange());
    }

    /** 低生命且禁疗的两名队友同时拿到庇佑，仅首个阵亡者消费本场复活额度。 */
    @Test
    void sharesDeathLimitOnDragonInsteadOfHero() {
        int template = HeroBattleProphetFixture.NEUTRAL;
        var match = new HeroBattleProphetFixture.Match(HeroBattleProphetFixture.unit(1, template, 200, 1),
                HeroBattleProphetFixture.unit(2, template, 200, 1),
                HeroBattleProphetFixture.unit(9, template, 100_000, 400_000));
        match.battle.bindDragon(1, dragon(2011003, 0, 0, 0));
        match.battle.installTreatmentStatus(5153501, 9, 1, 0);
        match.battle.installTreatmentStatus(5153501, 9, 2, 0);
        match.round(1);
        assertTrue(match.ids(1).contains(11003401));
        assertTrue(match.ids(2).contains(11003401));
        match.hitDamage(9, 1, 1);
        match.hitDamage(9, 2, 1);
        assertEquals(5_000, match.battle.state(1).hp());
        assertEquals(0, match.battle.state(2).hp());
        assertEquals(1, match.battle.trace().stream().filter(event -> event.kind().equals("revival")
                && event.configId() == 11003601 && event.sourceId() == 21).count());
    }

    /** 禁止篡改槽序、星级、冷却、施法者和已结束回合的完整性。 */
    @Test
    void rejectsInvalidSlotAndMutatedReplay() {
        var dragon = dragon(2011001, 2011002, 0, 0);
        var battle = battle(dragon, null, null, 1_000_000);
        HeroBattleReplayUtils.validate(battle);
        assertThrows(IllegalArgumentException.class, () -> dragon(2011001, 2012001, 0, 0));
        assertThrows(IllegalArgumentException.class, () -> HeroBattleDragon.fromRelics(1, List.of(0, 2011002, 0, 0)));
        assertThrows(IllegalArgumentException.class, () -> new HeroBattleDragon(217, 7, 4, dragon.slotSkills(),
                List.of(1, 6, 0, 0), dragon.attributes()));
        for (var changed : List.of(new DragonParticipation(19, 1, dragon), new DragonParticipation(22, 1, dragon),
                new DragonParticipation(21, 1, dragon(2011002, 2011001, 0, 0)),
                new DragonParticipation(21, 1, dragon(2012001, 2011002, 0, 0)))) {
            assertThrows(IllegalArgumentException.class,
                    () -> HeroBattleReplayUtils.validate(changed(battle, List.of(changed), battle.frames())));
        }
        var first = battle.frames().getFirst();
        var trace = new ArrayList<>(first.trace());
        var begin = trace.getFirst();
        for (var cooldown : Arrays.asList(0, 3, 5, null)) {
            trace.set(0, new HeroBattleHealingExecutor.Trace(begin.kind(), begin.round(), begin.sourceId(),
                    begin.targetId(), begin.configId(), begin.skill(), null, null, "", null, 0, 0, null, null, cooldown));
            assertRejected(battle, trace);
        }
        // 同时改写起止锚点，不能只依赖起止一致性来阻止镜头错误地指向己方。
        var ownSide = first.trace().stream().map(event -> event.skill() == null ? event
                : new HeroBattleHealingExecutor.Trace(event.kind(), event.round(), event.sourceId(),
                2, event.configId(), event.skill(), null, null, "", null, 0, 0, null, null, event.dragonNextRound())).toList();
        assertRejected(battle, ownSide);
        assertRejected(battle, List.of());
        assertRejected(battle, first.trace().subList(0, first.trace().size() - 1));
    }

    private static void assertRejected(Result battle, List<HeroBattleHealingExecutor.Trace> trace) {
        var frames = new ArrayList<>(battle.frames());
        var first = frames.getFirst();
        frames.set(0, new Frame(first.round(), first.sourceId(), first.before(), first.after(), first.damages(), trace));
        assertThrows(IllegalArgumentException.class, () -> HeroBattleReplayUtils.validate(changed(battle, battle.dragons(), frames)));
    }

    private static Result changed(Result battle, List<DragonParticipation> dragons, List<Frame> frames) {
        return new Result(battle.scenario(), battle.outcome(), battle.rounds(), battle.initial(), battle.turns(),
                battle.damages(), frames, battle.finalHp(), battle.recoveries(), battle.continuedHealth(),
                battle.goddesses(), dragons);
    }

    /** 单挑入口在已有圣龙战斗之后重建战场，不泄漏圣龙来源。 */
    @Test
    void excludesBothDragonsFromShelter() {
        var report = scenario.runShelter(1, 1, HeroBattleProphetFixture.unit(1, HeroBattleProphetFixture.NEUTRAL),
                HeroBattleProphetFixture.unit(14, HeroBattleProphetFixture.NEUTRAL), Map.of(), Map.of(), new Random(42)).report();
        assertTrue(HeroBattleReplayProtocolUtils.encode(report).getDragonsList().isEmpty());
        var fake = new DragonParticipation(21, 1, dragon(2011001, 0, 0, 0));
        assertThrows(IllegalArgumentException.class, () -> HeroBattleReplayUtils.validate(changed(report, List.of(fake), report.frames())));
    }

    private static List<Integer> casts(GameProtocol.BattleReplayPhase phase) {
        return phase.getEventsList().stream().filter(e -> e.getKind().equals("skill.begin"))
                .map(GameProtocol.BattleReplayEvent::getSourceId).toList();
    }

    private static HeroBattleDragon dragon(Integer... relics) {
        return HeroBattleDragon.fromRelics(217, List.of(relics));
    }

    private Result battle(HeroBattleDragon attacker, HeroBattleDragon defender, GoddessCombatant goddess, long hp) {
        return scenario.runGuildWarFormation(SCENARIO, List.of(unit(2, hp, 310), unit(5, hp, 220)),
                List.of(unit(2, hp, 250), unit(5, hp, 180)), Map.of(), Map.of(), goddess, null, new Random(42),
                attacker, defender);
    }

    private Unit unit(int position, long hp, long speed) {
        var attributes = new HashMap<>(original.attributes());
        attributes.put(223, hp);
        attributes.put(220, 100L);
        attributes.put(101, speed);
        attributes.put(150, 100L);
        attributes.put(224, 0L);
        attributes.put(102, 0L);
        var ordinary = original.skills().stream().filter(skill -> skill.activeType() == 2).toList();
        return new Unit(position, 2, original.template(), 80, 5, 0, position, attributes,
                HeroBattleAttributeUtils.opening(attributes), ordinary);
    }

    /** 正式帧复验并按需输出，默认测试不写额外文件。 */
    private static GameProtocol.BattleReplay encoded(Result battle, String name) throws IOException {
        var replay = HeroBattleReplayProtocolUtils.encode(battle);
        var bytes = replay.toByteArray();
        assertTrue(bytes.length <= 262_144);
        assertEquals(replay, GameProtocol.BattleReplay.parseFrom(bytes));
        String export = System.getenv("MXZG_DRAGON_REPLAYS");
        if (export != null) {
            Files.write(Files.createDirectories(Path.of(export)).resolve(name + ".pb"), bytes);
        }
        return replay;
    }
}
