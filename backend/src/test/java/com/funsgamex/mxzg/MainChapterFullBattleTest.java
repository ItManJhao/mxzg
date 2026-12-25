/**
 * 以完整原表守军校验主线成长与技能。H2 中只调整攻方入场属性，挑战、持久化及取战报走正式协议。
 */
package com.funsgamex.mxzg;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.campaign.CampaignSocketHandler;
import com.funsgamex.mxzg.campaign.MainChapterRules;
import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.ConfiguredEnemy;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroPowerRules;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.lineup.MainFormationStateService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.util.AopTestUtils;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.doAnswer;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:chapter_full_battle;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class MainChapterFullBattleTest {
    @Autowired private MainChapterRules chapters;
    @Autowired private HeroGrowthRules growth;
    @Autowired private HeroLineupBattleService battles;
    @Autowired private HeroPowerRules powers;
    @Autowired private ObjectMapper mapper;
    @Autowired private DevelopmentLoginService login;
    @Autowired private MainFormationCommandService formations;
    @Autowired private MainFormationStateService currentFormation;
    @Autowired private CampaignSocketHandler socket;
    @Autowired private JdbcTemplate jdbc;
    @MockitoSpyBean private HeroBattleInputService inputs;

    /** 5,100 行包含 100 个空模板位。逐关验算非空守军、整队光环战力和技能，而非按模板抽验。 */
    @Test
    void everyGuardPassesGrowthSkillAndPowerChecks() {
        var scenario = new HeroBattleChapterScenario(mapper);
        var ids = new HashSet<Integer>();
        var lateTemplates = new HashSet<Integer>();
        int late = 0;
        int maxPower = 0;
        int maxBaseHp = 0;
        long maxHp = 0;
        long maxAttack = 0;
        assertEquals(850, chapters.catalog().size());
        for (var stage : chapters.catalog()) {
            var guards = chapters.enemies(stage.index());
            var units = scenario.enemies(stage.index());
            assertFalse(units.isEmpty());
            assertEquals(guards.size(), units.size());
            for (int i = 0; i < guards.size(); i++) {
                var guard = guards.get(i);
                var unit = units.get(i);
                assertTrue(ids.add(guard.configId()));
                assertEquals(guard.template(), unit.template());
                assertEquals(guard.position(), unit.position());
                var stats = growth.stats(guard.template(), guard.star(), guard.level(), growth.npcStage(guard.level()));
                assertTrue(stats.atk() > 0 && stats.hp() > 0 && stats.def() > 0 && stats.spd() > 0);
                assertTrue(unit.opening().attack() > 0 && unit.opening().maxHp() > 0);
                if (stage.index() > 550) {
                    assertEquals(6, units.size());
                    assertEquals(14, unit.star());
                    assertEquals((stage.index() + 1) / 2, unit.level());
                    assertEquals(1080L, unit.attributes().get(150));
                    assertNotEquals(10405021, unit.template());
                    late++;
                    lateTemplates.add(guard.template());
                    maxBaseHp = Math.max(maxBaseHp, stats.hp());
                    maxHp = Math.max(maxHp, unit.opening().maxHp());
                    maxAttack = Math.max(maxAttack, unit.opening().attack());
                }
            }
            var configured = guards.stream().map(g -> new ConfiguredEnemy(g.configId(), g.position(), g.template(),
                    g.level(), g.star(), mapper.writeValueAsString(g.modifiers()), g.equipment(), g.runes())).toList();
            int power = battles.configuredPower(configured, powers);
            assertTrue(power > 0, "第 " + stage.index() + " 关");
            maxPower = Math.max(maxPower, power);
        }
        assertEquals(5000, ids.size());
        assertEquals(1800, late);
        assertEquals(15, lateTemplates.size());
        System.out.printf("[R11] guards=%d late=%d templates=%d baseHp=%d openingHp=%d openingAtk=%d power=%d%n",
                ids.size(), late, lateTemplates.size(), maxBaseHp, maxHp, maxAttack, maxPower);
    }

    /** 保留原模板、阵位及技能，只在隔离数据库的本次战斗输入中指定攻方攻击、生命和先手速度。 */
    static HeroBattleInputService.Input acceptanceTeam(HeroBattleInputService.Input input, long attack, long hp) {
        var units = input.units().stream().map(unit -> {
            var attributes = new HashMap<>(unit.attributes());
            attributes.put(220, attack);
            attributes.put(223, hp);
            attributes.put(101, 10_000L);
            return new HeroBattleInputService.Unit(unit.position(), unit.hero(), attributes, unit.skills(),
                    HeroBattleAttributeUtils.opening(attributes), unit.skillSchedule(), unit.element());
        }).toList();
        return new HeroBattleInputService.Input(input.assetRevision(), input.lineupVersion(),
                input.formationId(), units, input.pending());
    }

    /** 正式挑战仅回执战斗编号，体积上限必须覆盖随后独立获取的 chapter.replay 完整信封。 */
    @Test
    void sixVersusSixFitsOneFrameAtFinalStage() throws Exception {
        battle(551, false);
        battle(600, false);
        battle(850, false);
        battle(850, true);
    }

    /** 每场用独立角色，长局以低攻击和足量生命承受后段真实伤害，验证 64 位生命和累计值。 */
    private void battle(int stage, boolean endurance) throws Exception {
        var player = login.login("chapter_" + id().substring(0, 8), "local-1");
        String role = player.role().id();
        String token = "Bearer " + player.session().accessToken();
        jdbc.update("UPDATE game_role SET role_level=300, first_named=TRUE WHERE id=?", role);
        jdbc.update("INSERT INTO game_main_chapter(role_id,max_cleared) VALUES (?,?)", role, stage - 1);
        jdbc.update("INSERT INTO game_main_chapter_idle(role_id,started_at) VALUES (?,?)", role,
                Instant.now().getEpochSecond() - 60);
        int level = growth.limit(200, 6, 14);
        String leader = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105011,?,14,6)",
                leader, role, level);
        var slots = MainChapterProgressionPreview.prepareLateChapterLineup(jdbc, role, leader, 200, 14, level);
        formations.save(token, new MainFormationCommandService.Save(id(), currentFormation.current(role).version(), 1, slots));
        HeroBattleInputService target = AopTestUtils.getUltimateTargetObject(inputs);
        doAnswer(call -> acceptanceTeam((HeroBattleInputService.Input) call.callRealMethod(),
                endurance ? 1L : 100_000_000L, endurance ? 5_000_000_000L : 600_000_000L)).when(target).current(token);
        var context = new GameSocketContext(token, role, "local-1", id(), id(), null);
        var challenge = response(context, "chapter.challenge", Map.of("requestId", id()));
        String battleId = challenge.getChapterReceipt().getBattleId();
        var frame = response(context, "chapter.replay", Map.of("battleId", battleId));
        var replay = frame.getChapterReplay().getReplay();
        assertEquals(stage, frame.getChapterReplay().getMission());
        assertEquals("chapter:lineup:" + stage, replay.getScenario());
        assertEquals(12, replay.getUnitsCount());
        assertEquals(6, replay.getUnitsList().stream().filter(u -> u.getFaction() == 2
                && u.getStar() == 14 && u.getLevel() == (stage + 1) / 2).count());
        assertEquals(endurance ? "DEFENDER_WIN" : "ATTACKER_WIN", replay.getOutcome());
        if (endurance) {
            assertEquals(15, replay.getRounds());
            assertTrue(replay.getUnitsList().stream().anyMatch(u -> u.getFinalHp() > Integer.MAX_VALUE));
        }
        assertTrue(frame.getSerializedSize() < GameProtocolCodec.FRAME_LIMIT / 2);
        System.out.printf("[R11] stage=%d rounds=%d result=%s phases=%d challenge=%d replay=%d frame=%d limit=%d%n",
                stage, replay.getRounds(), replay.getOutcome(), replay.getPhasesCount(), challenge.getSerializedSize(),
                replay.getSerializedSize(), frame.getSerializedSize(), GameProtocolCodec.FRAME_LIMIT);
        String directory = System.getProperty("mxzg.test.chapter.frames");
        if (directory != null) {
            var name = "chapter-" + stage + (endurance ? "-long" : "") + ".pb";
            Files.write(Files.createDirectories(Path.of(directory)).resolve(name), frame.toByteArray());
        }
    }

    /** 走正式协议编解码和处理器，不省略协议头、待确认能力列表或双方名称。 */
    private Frame response(GameSocketContext context, String name, Map<String, Object> body) throws Exception {
        var request = GameProtocolCodec.encode(Map.of("version", 1, "kind", "request", "name", name,
                "id", context.requestId(), "connectionId", context.connectionId(), "body", body));
        var reply = socket.handle(context, name, GameProtocolCodec.decode(request).path("body"));
        byte[] frame = GameProtocolCodec.encode(Map.of("version", 1, "kind", "response", "name", name,
                "id", context.requestId(), "connectionId", context.connectionId(), "ok", true, "body", reply));
        return Frame.parseFrom(frame);
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
