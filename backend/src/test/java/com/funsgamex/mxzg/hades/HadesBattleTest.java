/** 冥域双首领用原表技能实战，核对成长倍率、入场属性、触发时序和可重放的二进制战报。 */
package com.funsgamex.mxzg.hades;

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
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import com.funsgamex.mxzg.protocol.GameProtocol.HadesChallengeReceipt;
import com.funsgamex.mxzg.protocol.GameProtocol.HadesState;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

class HadesBattleTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final HeroSkillPanelRules SKILLS = new HeroSkillPanelRules(MAPPER);

    private static final HadesRules RULES = new HadesRules(MAPPER, new ClassPathResource("gameplay/hades-rules.json"));
    private static final HeroLineupBattleService BATTLES = new HeroLineupBattleService(null, MAPPER);

    /** 仅改变测试攻方的数值。低速普攻、确定暴击，保留首领原始属性和五个技能。 */
    private HeroBattleInputService.Input team(long attack) {
        return team(10204013, attack, 20000L);
    }

    /** 测试模板只开放普攻。带驱散目标的夹具另取一号技第一回合加攻。 */
    private HeroBattleInputService.Input team(int template, long attack, long critical) {
        var unit = attacker(2, template, attack, critical);
        return new HeroBattleInputService.Input(1, 1, 1, List.of(unit), List.of());
    }

    private HeroBattleInputService.Unit attacker(int position, int template, long attack, long critical) {
        var hero = new HeroProfile(Integer.toString(position), template, 260, 11, false, true, 6, null, null, null,
                new HeroEvolutionRules.State(0, 0, null), null, Map.of(), List.of());
        var attrs = Map.of(101, 5L, 150, 500L, 220, attack, 223, 3_000_000_000L, 224, 100L, 207, critical);
        var schedule = SKILLS.battleSchedule(SKILLS.select(template, 11, 6)).stream()
                .filter(skill -> skill.activeType() == 2 || skill.skillId() == 101050101).toList();
        return new HeroBattleInputService.Unit(position, hero, attrs, List.of(),
                HeroBattleAttributeUtils.opening(attrs), schedule, SKILLS.battleIdentity(template).element());
    }

    /** 两档原表每个技能都要经普通路径预检，不借公会战特例跳过。 */
    @Test
    void bothBossesUseAllFiveSkills() {
        var scenario = new HeroBattleChapterScenario(MAPPER);
        assertAll(List.of(10701003, 10701004).stream().map(template -> () -> {
            for (int star : List.of(11, 13)) {
                var schedule = SKILLS.battleSchedule(SKILLS.select(template, star, 6));
                assertEquals(5, schedule.size());
                assertAll(schedule.stream().map(skill -> () -> assertDoesNotThrow(
                        () -> scenario.requireSupportedSkill(skill), skill::toString)));
            }
        }));
    }

    /** 伤害判定固定在万分之三千，令预设攻击者暴击，首领技能取非暴击分支。 */
    private HeroBattleChapterScenario.Result duel(int domain, int floor, HeroBattleInputService.Input input) {
        return BATTLES.hades("hades:" + domain + ":" + floor, input,
                HadesBattle.boss(RULES.floor(domain, floor)), RULES.roundLimit(), chance -> chance >= 0.3D);
    }

    private List<Trace> events(HeroBattleChapterScenario.Result report, int round, String kind) {
        return report.frames().stream().filter(frame -> frame.round() == round)
                .flatMap(frame -> frame.trace().stream()).filter(event -> event.kind().equals(kind)).toList();
    }

    /** 基础成长只套表中倍率，入场不把永久属性再次写回原始面板。6 层生命沿用旧 double 截断。 */
    @Test
    void modifiersThenThreePermanentEffectsExactlyOnce() {
        for (var sample : List.of(
                new int[]{1, 17_637_300, 48_341, 24_692_220},
                new int[]{6, 88_186_500, 241_705, 123_461_099},
                new int[]{7, 194_975_120, 493_910, 272_965_168},
                new int[]{12, 329_440_720, 834_538, 461_217_008})) {
            for (int domain : List.of(1, 2)) {
                var result = duel(domain, sample[0], team(50));
                var boss = result.initial().getLast();
                assertEquals((long) sample[1], boss.attributes().get(223));
                assertEquals((long) sample[2], boss.attributes().get(220));
                assertEquals(domain == 1 ? sample[3] : sample[1], boss.opening().maxHp());
                var opening = result.frames().getFirst().trace().stream()
                        .filter(e -> e.kind().equals("buff.upsert") && e.sourceId() == boss.id()).toList();
                assertEquals(domain == 1 ? List.of(7032101, 7032201, 7032301, 7034101)
                                : List.of(7042101, 7042201, 7042301, 7044101),
                        opening.stream().map(Trace::configId).toList());
                assertTrue(opening.stream().allMatch(e -> e.targetId() == boss.id() && e.buff().expiresAt() == 999));
                if (domain == 1) {
                    assertEquals(1_000L, opening.get(1).speedDelta());
                    assertEquals(2_000L, SKILLS.controlAttribute(7032101).amount());
                } else {
                    assertEquals(4_000L, SKILLS.controlAttribute(7042101).amount());
                    assertEquals(2_000L, SKILLS.controlAttribute(7042201).amount());
                    assertEquals(2_000L, SKILLS.controlAttribute(7042301).amount());
                }
                // 两侧均无克制，测试攻方防御折算为 1/6。被动加攻仅作用于域 2。
                long atk = domain == 1 ? sample[2] : (long) (1.4D * sample[2]);
                double rate = domain == 1 ? 1.5D : 0.51D;
                assertEquals((long) (atk * (1D - 1D / 6) * rate), result.damages().getFirst().incoming());
            }
        }
    }

    /** 赫卡忒燃烧在 2、3、4 回合各结算一次，逐次使用当时攻击。驱散移除敌方增益后才加攻。 */
    @Test
    void burnDispelAndOnHitFollowTheEffectTable() {
        var result = duel(1, 1, team(50));
        assertEquals(List.of(-14502L, -18852L, -18852L), result.damages().stream()
                .filter(hit -> hit.buffId() == 7031301).limit(3).map(hit -> hit.actual()).toList());
        assertEquals(List.of(2, 3, 4), result.frames().stream().filter(frame -> frame.round() <= 4)
                .filter(frame -> frame.damages().stream().anyMatch(hit -> hit.buffId() == 7031301))
                .map(HeroBattleChapterScenario.Frame::round).toList());
        var debuff = events(result, 1, "buff.upsert").stream().filter(e -> e.configId() == 7034201)
                .findFirst().orElseThrow();
        assertEquals(2, debuff.targetId());
        assertEquals(4, debuff.buff().expiresAt());
        assertEquals(-3000L, SKILLS.controlAttribute(debuff.configId()).amount());
        var dispel = duel(1, 1, team(10105010, 50, 0));
        assertTrue(events(dispel, 1, "buff.upsert").stream().anyMatch(e -> e.configId() == 1101303));
        assertTrue(events(dispel, 2, "buff.remove").stream().anyMatch(e ->
                e.configId() == 1101303 && e.reason().equals("dispel")));
        assertTrue(events(dispel, 2, "buff.upsert").stream().anyMatch(e ->
                e.configId() == 7033301 && e.targetId() == 10 && e.buff().expiresAt() == 4));
    }

    /** 撒旦两次 51% 主动，30% 沉默、三回合降甲；暴击时才排入继承攻击者的普通攻击。 */
    @Test
    void silenceArmorAndCounterattackUseActualBuffs() {
        var result = duel(2, 1, team(50));
        assertEquals(0.3D, SKILLS.simpleControl(7041301).rate());
        var silence = events(result, 1, "buff.upsert").stream().filter(e -> e.configId() == 7041301)
                .findFirst().orElseThrow();
        assertEquals(3, silence.buff().expiresAt());
        var armor = events(result, 2, "buff.upsert").stream().filter(e -> e.configId() == 7043301)
                .findFirst().orElseThrow();
        assertEquals(5, armor.buff().expiresAt());
        assertEquals(-3000L, SKILLS.controlAttribute(7043301).amount());
        assertEquals(List.of(7041201, 7040200, 7043201, 7040200),
                result.damages().stream().filter(hit -> hit.sourceId() == 10).limit(4)
                        .map(hit -> hit.buffId()).toList());
        assertEquals(List.of(28762L, 56397L, 28762L, 59365L),
                result.damages().stream().filter(hit -> hit.sourceId() == 10).limit(4)
                        .map(hit -> hit.incoming()).toList());
        var noCritical = duel(2, 1, team(10204013, 50, 0));
        assertFalse(events(noCritical, 1, "skill.begin").stream().anyMatch(e -> e.configId() == 107010040));
    }

    /** 六目标复核全体、随机单体与反击继承目标，普通反击不能再次触发，长战报需满足传输上限。 */
    @Test
    void sixAttackersEachReceiveTheirOwnCounter() {
        var lineup = IntStream.of(2, 3, 5, 6, 7, 8).mapToObj(pos -> attacker(pos, 10204013, 50, 20000L)).toList();
        var input = new HeroBattleInputService.Input(1, 1, 1, lineup, List.of());
        for (int domain : List.of(1, 2)) {
            var result = duel(domain, 12, input);
            var statuses = events(result, 1, "buff.upsert");
            int status = domain == 1 ? 7031301 : 7041301;
            assertEquals(6, statuses.stream().filter(e -> e.configId() == status).map(Trace::targetId).distinct().count());
            if (domain == 2) {
                assertEquals(1, events(result, 2, "buff.upsert").stream().filter(e -> e.configId() == 7043301).count());
                var counters = events(result, 1, "skill.begin").stream().filter(e -> e.configId() == 107010040).toList();
                assertEquals(6, counters.size());
                assertEquals(6, counters.stream().map(Trace::targetId).distinct().count());
            }
            var bytes = HeroBattleReplayProtocolUtils.encode(result).getSerializedSize();
            System.out.println(result.scenario() + " six-attackers bytes=" + bytes);
            assertTrue(bytes < 262144);
        }
    }

    /** 六人高血长战报同时冻结四款英雄皮肤、共鸣等级、女神幻化及圣龙四槽，按完整信封量字节。 */
    @Test
    void fullTeamWithDragonAndAppearancesRoundTripsThroughTheFrame() throws Exception {
        var heroes = List.of(dressed(2, 10105008, 30101001), dressed(3, 10305007, 30305001),
                dressed(5, 10205021, 30201211), dressed(6, 10205022, 30205221),
                attacker(7, 10204013, 50, 20000), attacker(8, 10105011, 50, 20000));
        var dragon = HeroBattleDragon.fromRelics(217, List.of(2011001, 2011002, 2011003, 2011005));
        var goddess = new BattleGoddess(10101, 100, 200010001, 12, 1, 2, 4000, 10801);
        var input = new HeroBattleInputService.Input(3, 2, 1, heroes, List.of(), dragon, goddess);
        var battle = new HadesBattle(BATTLES, RULES);
        for (int domain : List.of(1, 2)) {
            var result = battle.fight(input, RULES.floor(domain, 12));
            assertFalse(result.won());
            var replay = result.battleReport();
            assertEquals(30, replay.getRounds());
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
            var bytes = challengeFrame(domain, replay);
            assertTrue(bytes.length < GameProtocolCodec.FRAME_LIMIT);
            assertArrayEquals(bytes, GameProtocolCodec.encode(GameProtocolCodec.decode(bytes)));
            assertEquals(replay, Frame.parseFrom(bytes).getHadesChallengeReceipt().getBattleReport());
            System.out.printf("%s full-team replay=%d frame=%d%n", replay.getScenario(), replay.getSerializedSize(), bytes.length);
            saveSample("envelope-" + domain + ".pb", bytes);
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

    /** 按实战回执构建套有应用层头字段的响应，保留超 32 位的战力和资产版本。 */
    private byte[] challengeFrame(int domain, BattleReplay replay) {
        String id = "28af9563-e1d2-40b9-9292-fe43dadfd230";
        var state = HadesState.newBuilder().setRoleId("1234567890123456789").setDomain1Floor(11)
                .setDomain1ReachedAt(1_812_345_678).setDomain1Power(5_000_000_000L)
                .setDomain2Floor(11).setDomain2ReachedAt(1_812_345_678).setDomain2Power(5_000_000_000L)
                .setSweepCount(3).setMaxSweepCount(6).setResetAtSeconds(1_812_384_000)
                .setRequiredRoleLevel(140).setRequiredWorldLevel(1).setAssetRevision(4_294_967_299L);
        var receipt = HadesChallengeReceipt.newBuilder().setRequestId(id).setDomain(domain).setFloor(12)
                .setWon(false).setFirstClear(false).setState(state).setBattleReport(replay).build();
        return GameProtocolCodec.encode(Map.of("name", "hades.challenge", "kind", "response", "version", 1,
                "id", id, "connectionId", id, "ok", true, "body", GameProtocolCodec.tree(receipt)));
    }

    /** 攻方在 30 回合结束时仍存活。冻结双方完整出场血量，验证超 32 位数值与二进制往返。 */
    @Test
    void allFloorsDefendAfterThirtyRounds() throws Exception {
        var battle = new HadesBattle(BATTLES, RULES);
        for (int domain : List.of(1, 2)) {
            for (int floor = 1; floor <= 12; floor++) {
                var floorRule = RULES.floor(domain, floor);
                var result = battle.fight(team(50), floorRule);
                var report = result.battleReport();
                assertEquals("hades:" + domain + ":" + floor, report.getScenario());
                assertFalse(result.won());
                assertEquals("DEFENDER_WIN", report.getOutcome());
                assertEquals(30, report.getRounds());
                assertEquals(3_000_000_000L, report.getUnits(0).getInitialHp());
                assertTrue(report.getUnits(0).getFinalHp() > 0);
                assertEquals(2, report.getUnitsCount());
                var boss = report.getUnits(1);
                assertEquals(2, boss.getPosition());
                assertEquals(floor <= 6 ? 11 : 13, boss.getStar());
                assertEquals(floor <= 6 ? 260 : 350, boss.getLevel());
                assertEquals(domain == 1 ? 10701003 : 10701004, boss.getTemplateId());
                assertTrue(boss.getFinalHp() > 0);
                assertEquals(boss.getInitialHp(), boss.getMaxHp());
                assertFalse(boss.hasFinalMaxHp());
                var bytes = report.toByteArray();
                assertEquals(report, BattleReplay.parseFrom(bytes));
                assertTrue(bytes.length < 262144);
                System.out.println(report.getScenario() + " hp=" + boss.getMaxHp() + " bytes=" + bytes.length);
                if (List.of(1, 6, 7, 12).contains(floor)) {
                    saveSample(domain + "-" + floor + ".pb", bytes);
                }
            }
        }
    }

    /** 只有显式指定证据目录时写出二进制样本，默认全量测试不产生文件。 */
    private void saveSample(String fileName, byte[] bytes) throws java.io.IOException {
        String output = System.getenv("MXZG_HADES_BATTLE_FRAMES");
        if (output != null && !output.isBlank()) {
            Files.createDirectories(Path.of(output));
            Files.write(Path.of(output, fileName), bytes);
        }
    }
}

