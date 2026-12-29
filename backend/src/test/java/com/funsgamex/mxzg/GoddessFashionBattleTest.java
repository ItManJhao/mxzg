/** 羁绊幻化战报合同。锁内穿脱，验证普通战斗只改变外观，独立冻结队和历史回放不随角色变化。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.VideoServiceTest.Player;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.campaign.MainChapterService;
import com.funsgamex.mxzg.dreamland.DreamlandService;
import com.funsgamex.mxzg.goddess.GoddessFashionService;
import com.funsgamex.mxzg.goddess.GoddessService;
import com.funsgamex.mxzg.goddess.GoddessService.BattleGoddess;
import com.funsgamex.mxzg.guild.MagicCubeWarFixture;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.ConfiguredEnemy;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.GoddessCombatant;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Result;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.lineup.Lineup.Slot;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.ruins.GodRelicService;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.trial.TrialService;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:goddess_fashion_battle;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false",
        "mxzg.guild-war-maintenance.enabled=false", "mxzg.dreamland-maintenance.enabled=false"
})
@ActiveProfiles("local")
class GoddessFashionBattleTest {
    private static final long ROUND = Instant.parse("2026-11-30T16:00:00Z").getEpochSecond();

    @Autowired private ApplicationContext app;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;
    @Autowired private GameClock clock;
    @Autowired private GoddessService goddesses;
    @Autowired private GoddessFashionService fashions;
    @Autowired private HeroBattleInputService inputs;
    @Autowired private HeroLineupBattleService battles;
    @Autowired private GodRelicService ruins;
    @Autowired private DreamlandService dream;
    @Autowired private TrialService trial;

    /** 公会战必须处于同一轮报名期，跨日刷新不干扰试炼和梦境。 */
    @BeforeEach
    void prepare() {
        clock.setEpochSeconds(ROUND + 60);
    }

    @AfterEach
    void reset() {
        clock.reset();
    }

    /** 真实单服录像、持久遗迹回执及普通战场。不加英雄技能，不把女神主动技装到普通战。 */
    @Test
    void ordinaryBattleOnlyCarriesAppearanceAndReplayNeverReadsCurrentRole() throws IOException {
        var arena = new VideoServiceTest.Scenario(app);
        var owner = arena.a;
        unlock(owner);
        unlock(arena.b);
        var before = inputs.current(owner.token());
        var plain = encode(battles.preview(owner.token(), 1, chance -> false).battle());
        assertEquals(0, plain.getGoddessesCount());
        assertNull(goddesses.current(owner.id()).equippedFashionId());
        equip(owner, 1);
        equip(arena.b, 3);
        assertEquals(10601, goddesses.current(owner.id()).equippedFashionId());
        assertNull(inputs.currentForIdle(owner.token()).goddess());
        var input = inputs.current(owner.token());
        assertEquals(before.units(), input.units());
        var main = encode(battles.preview(owner.token(), 1, chance -> false).battle());
        assertArrayEquals(plain.toByteArray(), main.toBuilder().clearGoddesses().build().toByteArray());
        var boss = row("guild-dungeon", "bosses");
        var enemy = new ConfiguredEnemy(boss.path("id").asInt(), boss.path("position").asInt(),
                boss.path("templateId").asInt(), boss.path("level").asInt(), boss.path("star").asInt(),
                boss.path("modifiers").asString(), "[]", "[]");
        var guild = battles.guildBoss("guild-dungeon:1", input, enemy, battles.guildBossMaximumHealth(enemy, true),
                chance -> false);
        var world = battles.configured("world-boss:1", input, enemies("guild-world-boss", "bosses"), chance -> false);
        var tower = battles.configured("tower:1", input, enemies("tower", "floors"), chance -> false);
        var daily = battles.daily(owner.token(), "dungeon:gold:1", enemies("daily-gold", "stages"), chance -> false);
        var rainbow = battles.configured("rainbow:1:1", input, enemies("rainbow", "missions"), chance -> false);
        var challenge = new GodRelicService.Command(GodRelicService.Action.CHALLENGE, id(), 1);
        var relic = ruins.execute(owner.token(), challenge).battleReports().getFirst();
        var video = arena.fight(arena.b);
        var replay = arena.video.replay(owner.token(), video.entryId(), null).battleReport();
        check(replay, 10601, 10801);
        equip(owner, 2);
        check(encode(battles.preview(owner.token(), 1, chance -> false).battle()), 10701);
        equip(owner, 0);
        equip(arena.b, 0);
        assertNull(goddesses.current(owner.id()).equippedFashionId());
        assertEquals(plain, encode(battles.preview(owner.token(), 1, chance -> false).battle()));
        for (var saved : List.of(main, encode(guild.battle()), encode(world.battle()), encode(tower.battle()),
                encode(daily.battle()), encode(rainbow.battle()), relic)) {
            check(saved, 10601);
        }
        assertEquals(relic, ruins.execute(owner.token(), challenge).battleReports().getFirst());
        assertEquals(replay, arena.video.replay(owner.token(), video.entryId(), null).battleReport());
        export("guild-boss", encode(guild.battle()));
        export("world-boss", encode(world.battle()));
        export("tower", encode(tower.battle()));
        export("daily", encode(daily.battle()));
        export("rainbow", encode(rainbow.battle()));
        export("ruins-1", relic);
        export("arena", replay);
    }

    /** 正式主线挑战落库后重读，遗迹十关两波按同一次开战快照冻结。 */
    @Test
    void chapterAndBothRelicWavesSurviveUnequip() throws IOException {
        var login = app.getBean(DevelopmentLoginService.class).login("chapter_" + id().substring(0, 10), "local-1");
        var owner = new Player(login.role().id(), "Bearer " + login.session().accessToken(), id());
        unlock(owner);
        var slots = new ArrayList<Slot>();
        int[] positions = {2, 3, 5, 6, 7, 8};
        int[] templates = {10405008, 10505005, 10105010, 10105011, 10305010, 10205011};
        for (int i = 0; i < positions.length; i++) {
            String hero = i == 0 ? owner.hero() : id();
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,310,12,6)",
                    hero, owner.id(), templates[i]);
            slots.add(new Slot(positions[i], hero));
        }
        app.getBean(MainFormationCommandService.class).save(owner.token(),
                new MainFormationCommandService.Save(id(), 0L, 1, slots));
        equip(owner, 1);
        var chapter = app.getBean(MainChapterService.class);
        var challenge = chapter.challenge(owner.token(), id());
        var main = chapter.replay(owner.token(), challenge.battleId()).replay();
        assertEquals("chapter:lineup:1", main.getScenario());
        check(main, 10601);
        ruins.state(owner.token());
        jdbc.update("UPDATE game_god_relic_role SET max_chapter=1,max_level=9 WHERE role_id=?", owner.id());
        var command = new GodRelicService.Command(GodRelicService.Action.CHALLENGE, id(), 10);
        var waves = ruins.execute(owner.token(), command).battleReports();
        assertEquals(2, waves.size());
        equip(owner, 0);
        assertEquals(main, chapter.replay(owner.token(), challenge.battleId()).replay());
        assertEquals(waves, ruins.execute(owner.token(), command).battleReports());
        export("main", main);
        for (int i = 0; i < waves.size(); i++) {
            check(waves.get(i), 10601);
            export("ruins-10-" + (i + 1), waves.get(i));
        }
    }

    /** 梦境按开局冻结，试炼及掠夺分别使用当前攻方、匹配时守方。 */
    @Test
    void dreamAndTrialRetainTheirOriginalTeams() throws IOException {
        var arena = new VideoServiceTest.Scenario(app);
        var owner = arena.a;
        unlock(owner);
        equip(owner, 1);
        var slots = List.of(new Slot(2, owner.hero()));
        trialAct(owner, "selectDifficulty", 1, List.of());
        var ready = trialAct(owner, "saveFormation", 0, slots);
        var history = trialAct(owner, "fight", ready.currentNode(), List.of()).battle().replay();
        check(history, 10601);
        dreamAct(owner, "SAVE_FORMATION", 0, slots);
        var start = dreamAct(owner, "START", 0, List.of());
        var frozen = inputs.current(owner.token());
        var defense = battles.freezeTrialDefense(frozen, List.of());
        equip(owner, 3);
        assertEquals(history, trial.state(owner.token()).battle().replay());
        var dreamReplay = dreamAct(owner, "SELECT_BUFF", start.buffs().getFirst().id(), List.of()).battle().replay();
        check(dreamReplay, 10601);
        var live = inputs.current(owner.token());
        var match = battles.trial("trial:1:1", live, defense, Map.of(), 15, chance -> false, null, frozen.goddess());
        var plunder = battles.worldBossPlunder("world-boss-plunder:1", live, defense,
                chance -> false, null, frozen.goddess());
        check(encode(match), 10801, 10601);
        check(encode(plunder.battle()), 10801, 10601);
        export("dreamland", dreamReplay);
        export("trial", history);
        export("trial-pvp", encode(match));
        export("plunder", encode(plunder.battle()));
    }

    /** 使用实际报名与验签读取，重放同种子战斗，移除新增字段后必须逐字节相同。 */
    @Test
    void warUsesFrozenSelectionAndAcceptsPreFashionJsonAndWire() throws IOException {
        var login = app.getBean(DevelopmentLoginService.class).login("gf_" + id().substring(0, 10), "local-1");
        var owner = new Player(login.role().id(), "Bearer " + login.session().accessToken(), id());
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES(?,?,10105008,100,5)",
                owner.hero(), owner.id());
        unlock(owner);
        equip(owner, 2);
        var selected = goddesses.battleEntry(owner.id(), 10201);
        var saved = MagicCubeWarFixture.register(app, ROUND, owner.id(), owner.hero(), 10201);
        equip(owner, 3);
        assertEquals(10801, goddesses.battleEntry(owner.id(), 10201).goddess().fashionId());
        equip(owner, 0);
        var undressed = goddesses.battleEntry(owner.id(), 10201);
        assertEquals(selected.attributes(), undressed.attributes());
        var team = saved.get();
        assertEquals(selected.goddess(), team.goddess());
        var legacy = (ObjectNode) mapper.valueToTree(team.goddess());
        legacy.remove("fashionId");
        var old = mapper.treeToValue(legacy, BattleGoddess.class);
        assertEquals(undressed.goddess(), old);
        var scenario = "guild-war:" + id();
        var plain = encode(battles.guildWar(scenario, team.units(), team.units(), Map.of(), Map.of(),
                new GoddessCombatant(old, 0), null, 42L, null, null));
        assertFalse(plain.getGoddesses(0).getGoddess().hasFashionId());
        var dressed = encode(battles.guildWar(scenario, team.units(), team.units(), Map.of(), Map.of(),
                new GoddessCombatant(team.goddess(), 0), null, 42L, null, null)).toBuilder();
        var goddess = dressed.getGoddessesBuilder(0).getGoddessBuilder();
        assertEquals(10201, goddess.getType());
        assertEquals(10701, goddess.getFashionId());
        export("guild-war", dressed.build());
        goddess.clearFashionId();
        assertArrayEquals(plain.toByteArray(), dressed.build().toByteArray());
    }

    /** 只备好已激活的老号数据，切换和卸下都通过正式事务。 */
    private void unlock(Player player) {
        jdbc.update("UPDATE game_role SET role_level=110,goddess_vip=13 WHERE id=?", player.id());
        jdbc.update("UPDATE game_hero SET template_id=10105008,hero_level=100,star=5 WHERE id=?", player.hero());
        for (int type = 1; type <= 3; type++) {
            jdbc.update("INSERT INTO game_goddess_fashion_unlock(role_id,fashion_type) VALUES(?,?)", player.id(), type);
        }
    }

    private void equip(Player player, int type) {
        fashions.equip(player.token(), id(), type);
    }

    private TrialService.State trialAct(Player player, String action, int choice, List<Slot> slots) {
        return trial.act(player.token(), new TrialService.Command(id(), trial.state(player.token()).version(), action,
                choice, slots.isEmpty() ? 0 : 1, slots, null, List.of())).state();
    }

    private DreamlandService.State dreamAct(Player player, String action, int choice, List<Slot> slots) {
        return dream.act(player.token(), new DreamlandService.Command(id(), dream.state(player.token()).version(), action,
                choice, slots.isEmpty() ? 0 : 1, slots, null)).state();
    }

    private JsonNode row(String file, String key) throws IOException {
        try (var stream = getClass().getResourceAsStream("/gameplay/" + file + "-rules.json")) {
            return mapper.readTree(stream).path(key).get(0);
        }
    }

    private List<ConfiguredEnemy> enemies(String file, String key) throws IOException {
        return List.of(mapper.treeToValue(row(file, key).path("enemies"), ConfiguredEnemy[].class));
    }

    private static BattleReplay encode(Result report) {
        return HeroBattleReplayProtocolUtils.encode(report);
    }

    /** 普通场不允许施法或计能，保留原 skin，英雄也不得冒用女神幻化。 */
    private static void check(BattleReplay replay, int... ids) {
        assertEquals(1, replay.getSchemaVersion());
        assertEquals(ids.length, replay.getGoddessesCount());
        for (int i = 0; i < ids.length; i++) {
            var entry = replay.getGoddesses(i);
            assertEquals(19 + i, entry.getUnitId());
            assertEquals(1 + i, entry.getFaction());
            assertEquals(10101, entry.getGoddess().getType());
            assertEquals(1, entry.getGoddess().getSkin());
            assertEquals(ids[i], entry.getGoddess().getFashionId());
            assertEquals(0, entry.getInitialEnergy());
            assertEquals(0, entry.getFinalEnergy());
        }
    }

    /** 仅在显式指定的临时目录导出真实二进制战报，供 TS 回放验证。 */
    private static void export(String name, BattleReplay replay) throws IOException {
        String path = System.getProperty("mxzg.test.goddess-fashion.battle-directory");
        if (path != null) {
            var directory = Files.createDirectories(Path.of(path));
            Files.write(directory.resolve(name + ".pb"), replay.toByteArray());
        }
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
