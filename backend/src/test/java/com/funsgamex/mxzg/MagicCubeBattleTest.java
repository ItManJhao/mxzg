/** 共鸣跨战场差分。通过真实角色和业务入口冻结队伍，变更榜尾、取下后再开战和读回历史。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.VideoServiceTest.Player;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.dreamland.DreamlandService;
import com.funsgamex.mxzg.friend.FriendService;
import com.funsgamex.mxzg.guild.MagicCubeWarFixture;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.ConfiguredEnemy;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.lineup.Lineup.Slot;
import com.funsgamex.mxzg.magiccube.MagicCubeService;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.ruins.GodRelicService;
import com.funsgamex.mxzg.shelter.ShelterService;
import com.funsgamex.mxzg.shelter.ShelterService.Operation;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.trial.TrialService;
import java.io.IOException;
import java.time.Instant;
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
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:magic_cube_battle;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false",
        "mxzg.guild-war-maintenance.enabled=false", "mxzg.dreamland-maintenance.enabled=false"
})
@ActiveProfiles("local")
class MagicCubeBattleTest {
    private static final long ROUND = Instant.parse("2026-11-30T16:00:00Z").getEpochSecond();
    private static final int TEMPLATE = 10105008;
    @Autowired private ApplicationContext app;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;
    @Autowired private GameClock clock;
    @Autowired private HeroRepository heroes;
    @Autowired private MagicCubeService cube;
    @Autowired private HeroBattleInputService inputs;
    @Autowired private HeroLineupBattleService battles;
    @Autowired private TrialService trial;
    @Autowired private ShelterService shelter;
    @Autowired private DreamlandService dream;

    /** 锁定同一上海自然日，避免派遣、轮次和好友关系跨日失效。 */
    @BeforeEach
    void prepare() {
        clock.setEpochSeconds(ROUND + 60);
    }

    @AfterEach
    void reset() {
        clock.reset();
    }

    /** 普通战读当时名册。录像馆、遗迹旧回执和共享镜像均在榜尾降级及取下后再次查询。 */
    @Test
    void regularBattlesUseCurrentProjectionButReplaysAndSharesStayFrozen() throws IOException {
        var arena = new VideoServiceTest.Scenario(app);
        var owner = arena.a;
        resonate(owner, 40);
        var input = inputs.current(owner.token());
        var projected = input.units().getFirst().hero();
        assertEquals(40, projected.rawLevel());
        assertEquals(250, projected.level());
        assertEquals(5, projected.stage());
        var main = battles.preview(owner.token(), 1, chance -> false).battle();
        var original = HeroBattleReplayProtocolUtils.encode(main);
        check(original, 250);
        var boss = row("guild-dungeon", "bosses");
        var enemy = new ConfiguredEnemy(boss.path("id").asInt(), boss.path("position").asInt(),
                boss.path("templateId").asInt(), boss.path("level").asInt(), boss.path("star").asInt(),
                boss.path("modifiers").asString(), "[]", "[]");
        var dungeon = battles.guildBoss("guild-dungeon:1", input, enemy, battles.guildBossMaximumHealth(enemy, true),
                chance -> false).battle();
        var world = battles.configured("world-boss:1", input, enemies("guild-world-boss", "bosses"), chance -> false);
        var tower = battles.configured("tower:1", input, enemies("tower", "floors"), chance -> false);
        var daily = battles.daily(owner.token(), "dungeon:gold:1", enemies("daily-gold", "stages"), chance -> false);
        for (var battle : List.of(main, dungeon, world.battle(), tower.battle(), daily.battle())) {
            var first = battle.initial().getFirst();
            assertFrozen(first);
            check(HeroBattleReplayProtocolUtils.encode(battle), 250);
        }
        var ruins = app.getBean(GodRelicService.class);
        var challenge = new GodRelicService.Command(GodRelicService.Action.CHALLENGE, id(), 1);
        var relic = ruins.execute(owner.token(), challenge).battleReports().getFirst();
        check(relic, 250);
        var video = arena.fight(arena.b);
        var replay = arena.video.replay(owner.token(), video.entryId(), null).battleReport();
        check(replay, 250);
        var shareId = arena.video.shareHero(owner.token(), id(), owner.hero(), 2).shareId();
        var snapshot = arena.video.heroDetail(owner.token(), shareId);
        var shared = snapshot.path("hero");
        assertEquals(250, shared.path("level").asInt());
        assertEquals(5, shared.path("stage").asInt());
        assertEquals(40, shared.path("resonance").path("rawLevel").asInt());
        assertEquals(projected.panelStats().power(), shared.path("panelStats").path("power").asInt());

        lowerAnchor(owner);
        check(HeroBattleReplayProtocolUtils.encode(battles.preview(owner.token(), 1, chance -> false).battle()), 200);
        cube.remove(owner.token(), id(), 1);
        var live = battles.preview(owner.token(), 1, chance -> false).battle();
        check(HeroBattleReplayProtocolUtils.encode(live), 40);
        assertTrue(main.initial().getFirst().opening().maxHp() > live.initial().getFirst().opening().maxHp());
        assertEquals(original, HeroBattleReplayProtocolUtils.encode(main));
        assertEquals(relic, ruins.execute(owner.token(), challenge).battleReports().getFirst());
        assertEquals(replay, arena.video.replay(owner.token(), video.entryId(), null).battleReport());
        assertEquals(snapshot, arena.video.heroDetail(owner.token(), shareId));
    }

    /** 公会战经匹配、布阵、持久化和签名校验，庇护所先锁队，取下后才发起第一场单挑。 */
    @Test
    void guildAndShelterReadTheirSavedTeams() {
        var login = app.getBean(DevelopmentLoginService.class).login("cube_" + id().substring(0, 10), "local-1");
        var owner = new Player(login.role().id(), "Bearer " + login.session().accessToken(), id());
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES(?,?,?,40,5)",
                owner.hero(), owner.id(), TEMPLATE);
        resonate(owner, 40);
        var saved = MagicCubeWarFixture.register(app, ROUND, owner.id(), owner.hero());
        var units = saved.get();
        assertFrozen(units.getFirst());
        var state = shelter.state(owner.token());
        var team = shelter.execute(owner.token(), new ShelterService.Command(id(), state.roundId(), state.currentFloor(),
                Operation.LOCK_TEAM, List.of(owner.hero()), 0, 0, false, 0, 0, 0, 0, 0)).state().team();
        assertEquals(250, team.getFirst().level());
        lowerAnchor(owner);
        assertEquals(units, saved.get());
        cube.remove(owner.token(), id(), 1);
        assertEquals(40, heroes.find(owner.id(), owner.hero()).orElseThrow().level());
        assertEquals(units, saved.get());
        var guild = battles.guildWar("guild-war:" + id(), saved.get(), units, Map.of(), Map.of(), 42L);
        check(HeroBattleReplayProtocolUtils.encode(guild), 250);
        assertEquals(team, shelter.state(owner.token()).team());
        var duel = new ShelterService.Command(id(), state.roundId(), state.currentFloor(), Operation.CHALLENGE,
                List.of(), 1, 1, false, 0, 0, 0, 0, 0);
        check(shelter.execute(owner.token(), duel).battleReport(), 250);
    }

    /** 差一级也不得借用共鸣跨过 40 级门槛，覆盖主线默认位、主动布阵与派遣。 */
    @Test
    void trialRequiresRealLevelForFormationAndDispatch() {
        var owner = new VideoServiceTest.Scenario(app).a;
        resonate(owner, 39);
        assertEquals(250, heroes.find(owner.id(), owner.hero()).orElseThrow().level());
        assertTrue(trial.state(owner.token()).slots().isEmpty());
        assertEquals("TRIAL_FORMATION_INVALID", assertThrows(ResponseStatusException.class,
                () -> trialAct(owner, "saveFormation", 0, ownSlots(owner), null)).getReason());
        assertEquals("TRIAL_ASSIST_UNAVAILABLE", assertThrows(ResponseStatusException.class,
                () -> trialAct(owner, "dispatchAssist", 0, List.of(), owner.hero())).getReason());
        assertTrue(trial.assistance(owner.token()).dispatched().isEmpty());
    }

    /** 真级正好 40 可派遣。两方均通过实际好友与玩法入口组队，退槽后再取用旧快照。 */
    @Test
    void actualTrialAndDreamDispatchOutliveTheSlot() {
        var arena = new VideoServiceTest.Scenario(app);
        var owner = arena.a;
        var borrower = arena.b;
        resonate(owner, 40);
        jdbc.update("UPDATE game_role SET role_level=110 WHERE id=?", borrower.id());
        jdbc.update("UPDATE game_hero SET template_id=10105011,star=14,hero_level=350,stage=6 WHERE id=?", borrower.hero());
        var friends = app.getBean(FriendService.class);
        friends.change(borrower.id(), new FriendService.Command(id(), FriendService.Action.APPLY, owner.id(), 0));
        friends.change(owner.id(), new FriendService.Command(id(), FriendService.Action.ACCEPT, borrower.id(), 0));
        trialAct(owner, "dispatchAssist", 0, List.of(), owner.hero());
        dreamAct(owner, "DISPATCH_ASSIST", 0, List.of(), owner.hero());
        assertEquals(250, trial.assistance(owner.token()).dispatched().getFirst().level());
        assertEquals(250, dream.assistance(owner.token()).dispatched().level());
        var ownTrial = playTrial(owner, ownSlots(owner));
        var ownDream = startDream(owner, ownSlots(owner));
        check(ownTrial, 250);
        lowerAnchor(owner);
        cube.remove(owner.token(), id(), 1);
        assertEquals(40, heroes.find(owner.id(), owner.hero()).orElseThrow().level());
        assertEquals(ownTrial, trial.state(owner.token()).battle().replay());
        assertDispatches(owner);
        check(fightDream(owner, ownDream), 250);

        assertEquals(250, trial.assistance(borrower.token()).available().getFirst().level());
        assertEquals(250, dream.assistance(borrower.token()).available().getFirst().level());
        trialAct(borrower, "selectAssist", 0, List.of(), owner.hero());
        dreamAct(borrower, "SELECT_ASSIST", 0, List.of(), owner.id());
        var team = List.of(new Slot(2, owner.hero()), new Slot(3, borrower.hero()));
        check(playTrial(borrower, team), 250);
        check(fightDream(borrower, startDream(borrower, team)), 250);
    }

    /** 战报公开等级但不含阶段。退槽后还要直接核对持久化的双轨数值。 */
    private void assertDispatches(Player owner) {
        var rows = jdbc.queryForList("""
                SELECT hero_json FROM game_trial_dispatch WHERE role_id=?
                UNION ALL SELECT hero_json FROM game_dreamland_dispatch WHERE role_id=?
                """, String.class, owner.id(), owner.id());
        assertEquals(2, rows.size());
        for (String row : rows) {
            var hero = mapper.readTree(row);
            assertEquals(250, hero.path("level").asInt());
            assertEquals(5, hero.path("stage").asInt());
            assertEquals(40, hero.path("resonance").path("rawLevel").asInt());
            assertEquals(0, hero.path("resonance").path("rawStage").asInt(-1));
        }
    }

    /** 创建六个真实高等级供奉，用正式接口将阵中的同一名低星英雄放进首槽。 */
    private void resonate(Player owner, int rawLevel) {
        jdbc.update("UPDATE game_role SET role_level=110 WHERE id=?", owner.id());
        jdbc.update("UPDATE game_hero SET template_id=?,hero_level=?,star=5,stage=0 WHERE id=?",
                TEMPLATE, rawLevel, owner.hero());
        for (int i = 0; i < 6; i++) {
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES(?,?,?,250,11,6)",
                    id(), owner.id(), TEMPLATE);
        }
        cube.place(owner.token(), id(), 1, owner.hero());
    }

    /** 只动一个供奉的真实培养，不触碰冻结表，验证每次读取重新选榜。 */
    private void lowerAnchor(Player owner) {
        String last = cube.state(owner.token()).guardians().getLast();
        jdbc.update("UPDATE game_hero SET hero_level=200 WHERE id=?", last);
        assertEquals(200, heroes.find(owner.id(), owner.hero()).orElseThrow().level());
    }

    private static List<Slot> ownSlots(Player owner) {
        return List.of(new Slot(2, owner.hero()));
    }

    private TrialService.State trialAct(Player player, String action, int choice, List<Slot> slots, String target) {
        var token = player.token();
        return trial.act(token, new TrialService.Command(id(), trial.state(token).version(), action, choice,
                slots.isEmpty() ? 0 : 1, slots, target, List.of())).state();
    }

    private BattleReplay playTrial(Player player, List<Slot> slots) {
        trialAct(player, "selectDifficulty", 1, List.of(), null);
        var ready = trialAct(player, "saveFormation", 0, slots, null);
        return trialAct(player, "fight", ready.currentNode(), List.of(), null).battle().replay();
    }

    private DreamlandService.State dreamAct(Player player, String action, int choice, List<Slot> slots, String target) {
        var token = player.token();
        return dream.act(token, new DreamlandService.Command(id(), dream.state(token).version(), action, choice,
                slots.isEmpty() ? 0 : 1, slots, target)).state();
    }

    private DreamlandService.State startDream(Player player, List<Slot> slots) {
        dreamAct(player, "SAVE_FORMATION", 0, slots, null);
        return dreamAct(player, "START", 0, List.of(), null);
    }

    private BattleReplay fightDream(Player player, DreamlandService.State state) {
        return dreamAct(player, "SELECT_BUFF", state.buffs().getFirst().id(), List.of(), null).battle().replay();
    }

    private JsonNode row(String file, String key) throws IOException {
        try (var stream = getClass().getResourceAsStream("/gameplay/" + file + "-rules.json")) {
            return mapper.readTree(stream).path(key).get(0);
        }
    }

    private List<ConfiguredEnemy> enemies(String file, String key) throws IOException {
        return List.of(mapper.treeToValue(row(file, key).path("enemies"), ConfiguredEnemy[].class));
    }

    private static void assertFrozen(Unit unit) {
        assertEquals(TEMPLATE, unit.template());
        assertEquals(5, unit.star());
        assertEquals(250, unit.level());
        assertEquals(5, unit.stage());
    }

    private static void check(BattleReplay replay, int level) {
        var hero = replay.getUnitsList().stream()
                .filter(row -> row.getFaction() == 1 && row.getTemplateId() == TEMPLATE).findFirst().orElseThrow();
        assertEquals(level, hero.getLevel());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
