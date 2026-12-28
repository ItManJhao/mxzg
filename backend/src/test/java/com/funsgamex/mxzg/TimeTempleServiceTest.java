/** V133 隔离库验证时光神殿。真实登录、购买后的库存、角色锁和业务通知均用正式服务核对。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.hero.GodEquipmentRules;
import com.funsgamex.mxzg.hero.HeroEvolutionRules;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.hero.HeroRosterChange;
import com.funsgamex.mxzg.hero.TimeTempleService;
import com.funsgamex.mxzg.hero.TimeTempleService.Command;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.role.GameplayTriggerFact;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:time_temple;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
@RecordApplicationEvents
class TimeTempleServiceTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private TimeTempleService temple;
    @Autowired private RoleRepository roles;
    @Autowired private HeroRepository heroes;
    @Autowired private GodEquipmentRepository gear;
    @Autowired private GodEquipmentRules gearRules;
    @Autowired private HeroLineupBattleService battles;
    @Autowired private HeroEvolutionRules evolution;
    @Autowired private GameClock clock;
    @Autowired private InventoryService inventory;
    @Autowired private TransactionTemplate tx;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ApplicationEvents events;
    @Autowired private ApplicationContext app;
    @Autowired private ObjectMapper mapper;
    private String role;
    private String token;

    @BeforeEach
    void enter() {
        var entry = login.login("temple_" + id().substring(0, 12), "local-1");
        role = entry.role().id();
        token = "Bearer " + entry.session().accessToken();
        prepare();
    }

    /** 为单测角色补身上怀表。改库存前不预存任何神殿回执。 */
    private void prepare() {
        jdbc.update("UPDATE game_role SET role_level=32 WHERE id=?", role);
        tx.executeWithoutResult(status -> inventory.credit(role, 901807, 1000));
        events.clear();
    }

    @Test
    void readAndWriteGatesAndStaleQuote() {
        String source = hero(10105008, 10);
        var back = rollback(source, 10);
        var swap = swap(source, 10, 10105007);
        jdbc.update("UPDATE game_role SET role_level=31 WHERE id=?", role);
        reject("TIME_TEMPLE_LOCKED", () -> temple.overview(token));
        reject("TIME_TEMPLE_LOCKED", () -> temple.preview(token, source));
        reject("TIME_TEMPLE_LOCKED", () -> temple.rollback(token, back));
        reject("TIME_TEMPLE_LOCKED", () -> temple.switchHero(token, swap));
        jdbc.update("UPDATE game_role SET role_level=32 WHERE id=?", role);
        long revision = roles.revision(role);
        assertEquals(revision, temple.overview(token).assetRevision());
        assertEquals(1, temple.preview(token, source).level());
        jdbc.update("UPDATE game_hero SET hero_level=2 WHERE id=?", source);
        reject("TIME_TEMPLE_CHANGED", () -> temple.rollback(token, back));
        reject("TIME_TEMPLE_CHANGED", () -> temple.switchHero(token, swap));
        jdbc.update("UPDATE game_hero SET hero_level=1 WHERE id=?", source);
        jdbc.update("UPDATE game_inventory SET quantity=9 WHERE role_id=? AND item_id=901807", role);
        reject("TIME_TEMPLE_WATCH", () -> temple.rollback(token, back));
        reject("TIME_TEMPLE_WATCH", () -> temple.switchHero(token, swap));
        assertEquals(9, quantity(901807));
        assertEquals(revision, roles.revision(role));
        assertEquals(6, heroes.list(role).size());
        assertEquals(0, requests());
    }

    /** 按原表独立列出各档满级退料。覆盖五系、三个星级、四档进化，实扣每个类型并核对到账。 */
    @Test
    void allSixtyRecipesAndFullLevelRefunds() {
        int[] templates = {10105008, 10205009, 10305008, 10405004, 10505004};
        int[] levels = {250, 280, 310};
        long[] gold = {50_219_556, 94_370_317, 150_365_245};
        long[] exp = {42_885_434, 82_395_368, 133_216_669};
        long[] stones = {10_000, 25_000, 45_000};
        long[] fragments = {300, 400, 1000};
        for (int e = 1; e <= 5; e++) {
            int template = templates[e - 1];
            for (int i = 0; i < 3; i++) {
                for (int d = 0; d <= 3; d++) {
                    int star = i + 10;
                    int watches = 10 * (i + 1);
                    String source = hero(template, star);
                    jdbc.update("UPDATE game_hero SET hero_level=?,stage=6,evolve_type=?,evolve_level=? WHERE id=?",
                            levels[i], d == 0 ? 0 : 1, d, source);
                    var expected = new HashMap<>(Map.of(900001, gold[i], 900101, exp[i], 900102, stones[i],
                            template + 10_000_000, (i + 1) * 100L + 50L * d, 20005000 + e * 100000, fragments[i],
                            901809, 1L << i));
                    if (i == 2) {
                        expected.put(901902, 20L);
                    }
                    if (d > 0) {
                        expected.put(901904, 10L * d);
                        expected.put(901904 + e, 40L * d);
                    }
                    var preview = temple.preview(token, source);
                    assertEquals(200, preview.level());
                    assertEquals(watches, preview.watchCost());
                    assertEquals(expected, preview.rewards().stream().collect(
                            Collectors.toMap(Reward::itemId, Reward::quantity)));
                    if (e != 1) {
                        continue;
                    }
                    var before = new HashMap<Integer, Long>();
                    expected.keySet().forEach(item -> before.put(item, quantity(item)));
                    long balance = quantity(901807);
                    var order = new Command(id(), source, template, star, d, levels[i], 0, List.of(), watches);
                    var paid = temple.rollback(token, order);
                    assertEquals(preview.rewards(), paid.rewards());
                    assertEquals(preview.assetRevision() + 1, paid.assetRevision());
                    assertEquals(balance - watches, quantity(901807));
                    expected.forEach((item, count) -> assertEquals(before.get(item) + count, quantity(item)));
                    var after = heroes.find(role, source).orElseThrow();
                    assertEquals(template, after.templateId());
                    assertEquals(9, after.star());
                    assertEquals(200, after.level());
                    assertEquals(6, after.stage());
                    assertEquals(0, after.evolution().type());
                    assertEquals(0, after.evolution().level());
                }
            }
        }
        assertEquals(12, requests());
    }

    /** 先保留普通穿戴、已开二槽与独立圣器，再按目标模板重读同一实例的面板。 */
    @Test
    void changeKeepsLoadoutAndRollbackRetainsTalentAndGear() {
        String source = hero(10105008, 11);
        jdbc.update("UPDATE game_hero SET stage=6,hero_level=180 WHERE id=?", source);
        equip(source);
        var first = heroes.find(role, source).orElseThrow();
        var divine = gear.list(role);
        var materials = materials(10205008, 7);
        var swap = new Command(id(), source, 10105008, 11, 0, 180, 10205008, materials, 20);
        var switched = temple.switchHero(token, swap);
        assertEquals(10205008, switched.templateId());
        var converted = heroes.find(role, source).orElseThrow();
        assertEquals(180, converted.level());
        assertEquals(11, converted.star());
        assertEquals(6, converted.stage());
        assertNotEquals(first.baseStats(), converted.baseStats());
        var back = new Command(id(), source, 10205008, 11, 0, 180, 0, List.of(), 20);
        var preview = temple.preview(token, source);
        assertTrue(preview.rewards().stream().noneMatch(row -> row.itemId() == 900001 || row.itemId() == 900101));
        var paid = temple.rollback(token, back);
        assertEquals(paid, temple.rollback(token, back));
        assertEquals(switched, temple.switchHero(token, swap));
        assertEquals(180, paid.level());
        var rolled = heroes.find(role, source).orElseThrow();
        assertEquals(9, rolled.star());
        assertEquals(6, rolled.stage());
        for (var kept : List.of(converted, rolled)) {
            assertEquals(first.gems(), kept.gems());
            assertEquals(first.equipment(), kept.equipment());
            assertEquals(first.talents(), kept.talents());
            assertEquals(2, kept.talents().slots().size());
        }
        assertEquals(divine, gear.list(role));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM game_hero_artifact WHERE hero_id=?", Integer.class, source));
        assertEquals(960, quantity(901807));
        var popups = events.stream(RewardFeedbackService.Committed.class).toList();
        assertEquals(1, popups.size());
        assertEquals(RewardFeedbackService.Mode.POPUP, popups.getFirst().notice().mode());
        assertEquals(paid.assetRevision(), popups.getFirst().notice().assetRevision());
        assertEquals(2, events.stream(AssetSyncService.Changed.class).count());
        reject("IDEMPOTENCY_CONFLICT", () -> temple.rollback(token, new Command(back.requestId(), source,
                10205008, 11, 0, 179, 0, List.of(), 20)));
    }

    @Test
    void switchAllStarsAndGroups() {
        int[] from = {10105008, 10105008, 10205008, 10305008, 10405004, 10505004};
        int[] to = {10105007, 10205008, 10305008, 10105008, 10505004, 10405004};
        for (int i = 0; i < from.length; i++) {
            int star = 10 + i % 4;
            String source = hero(from[i], star);
            int cost = (star - 9) * 10;
            long balance = quantity(901807);
            var ids = materials(to[i], 5 + (star - 10) * 2);
            var command = new Command(id(), source, from[i], star, 0, 1, to[i], ids, cost);
            var result = temple.switchHero(token, command);
            assertEquals(to[i], result.templateId());
            assertEquals(star, result.star());
            assertEquals(source, result.heroId());
            assertEquals(balance - cost, quantity(901807));
            assertEquals(result, temple.switchHero(token, command));
            assertTrue(ids.stream().noneMatch(hero -> heroes.find(role, hero).isPresent()));
            int target = to[i];
            assertTrue(heroes.illustrations(role).stream().anyMatch(
                    row -> row.templateId() == target && row.maxStar() >= star));
        }
    }

    @Test
    void forbiddenStarsTemplatesAwakeningAndEvolution() {
        for (int star : List.of(9, 13, 14)) {
            String wrong = hero(10105008, star);
            reject("TIME_TEMPLE_STAR", () -> temple.preview(token, wrong));
            if (star > 9) {
                reject("TIME_TEMPLE_STAR", () -> temple.rollback(token, rollback(wrong, star)));
            }
            if (star == 14) {
                var swap = swap(wrong, star, 10105007);
                reject("TIME_TEMPLE_STAR", () -> temple.switchHero(token, swap));
            }
        }
        String source = hero(10105008, 10);
        for (int target : List.of(10105008, 10104004, 10405004)) {
            var bad = swap(source, 10, target);
            reject("TIME_TEMPLE_TEMPLATE", () -> temple.switchHero(token, bad));
        }
        var invalid = new Command(id(), hero(10104004, 10), 10104004, 10, 0, 1,
                10105007, materials(10105007, 5), 10);
        reject("TIME_TEMPLE_TEMPLATE", () -> temple.switchHero(token, invalid));
        var valid = swap(source, 10, 10105007);
        jdbc.update("UPDATE game_hero SET evolve_type=1,evolve_level=2 WHERE id=?", source);
        var evolved = new Command(id(), source, 10105008, 10, 2, 1, 10105007, valid.materialIds(), 10);
        reject("TIME_TEMPLE_EVOLVED", () -> temple.switchHero(token, evolved));
        jdbc.update("UPDATE game_hero SET evolve_type=0,evolve_level=0 WHERE id=?", source);
        awaken(source);
        reject("TIME_TEMPLE_AWAKEN", () -> temple.switchHero(token, valid));
        reject("TIME_TEMPLE_AWAKEN", () -> temple.rollback(token, rollback(source, 10)));
        assertEquals(1000, quantity(901807));
        assertEquals(0, requests());
    }

    /** 即使仅最后一名材料不合法，也绝不扣除前四名或怀表。单独覆盖每个穿戴来源。 */
    @Test
    void validateEveryMaterialBeforeCharging() {
        String source = hero(10105008, 10);
        var valid = swap(source, 10, 10105007);
        var ids = new ArrayList<>(valid.materialIds());
        String last = ids.getLast();
        long before = roles.revision(role);
        ids.set(4, ids.getFirst());
        reject("TIME_TEMPLE_INVALID", () -> temple.switchHero(token,
                new Command(id(), source, 10105008, 10, 0, 1, 10105007, ids, 10)));
        var other = login.login("other_" + id().substring(0, 10), "local-1");
        String foreign = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10105007,1,5)",
                foreign, other.role().id());
        ids.set(4, foreign);
        reject("TIME_TEMPLE_MATERIAL", () -> temple.switchHero(token,
                new Command(id(), source, 10105008, 10, 0, 1, 10105007, ids, 10)));
        for (String dirty : List.of("hero_level=2", "stage=1", "star=6", "template_id=10105009",
                "evolve_type=1,evolve_level=1")) {
            jdbc.update("UPDATE game_hero SET " + dirty + " WHERE id=?", last);
            reject("TIME_TEMPLE_MATERIAL", () -> temple.switchHero(token, valid));
            jdbc.update("UPDATE game_hero SET hero_level=1,stage=0,star=5,template_id=10105007,"
                    + "evolve_type=0,evolve_level=0 WHERE id=?", last);
        }
        awaken(last);
        reject("TIME_TEMPLE_MATERIAL", () -> temple.switchHero(token, valid));
        jdbc.update("DELETE FROM game_hero_awaken WHERE hero_id=?", last);
        equip(last);
        for (String table : List.of("game_equipment", "game_hero_jewel", "game_god_equipment",
                "game_hero_artifact", "game_hero_artifact_slot", "game_hero_talent")) {
            assertFalse(temple.overview(token).materialIds().contains(last));
            reject("TIME_TEMPLE_MATERIAL", () -> temple.switchHero(token, valid));
            if (table.equals("game_god_equipment")) {
                gear.remove(role, gear.list(role).getFirst().instanceId(), last);
            } else {
                jdbc.update("DELETE FROM " + table + " WHERE hero_id=?", last);
            }
        }
        assertTrue(temple.overview(token).materialIds().contains(last));
        assertEquals(1000, quantity(901807));
        assertEquals(before, roles.revision(role));
        assertEquals(6, heroes.list(role).size());
        assertEquals(0, requests());
    }

    /** 按真实公会战、派遣和独立玩法读档验证占用。主阵与公会战均覆盖 9 号助战。 */
    @Test
    void everyFormationBlocksBothSourcesAndMaterials() {
        String source = hero(10105008, 10);
        var order = swap(source, 10, 10105007);
        String material = order.materialIds().getLast();
        jdbc.update("""
                INSERT INTO game_tower(role_id,highest_cleared,energy,energy_time_seconds,sweep_times,
                    sweep_reset_at_seconds,formation_version,formation_id) VALUES (?,0,0,0,0,1,1,1)
                """, role);
        for (String table : List.of("game_rainbow_formation", "game_guild_dungeon_formation",
                "game_guild_world_boss_formation", "game_arena_defense")) {
            jdbc.update("INSERT INTO " + table + "(role_id,version,formation_id) VALUES (?,1,1)", role);
        }
        long now = clock.epochSeconds();
        jdbc.update("INSERT INTO game_tavern_board(role_id,reset_at,refresh_count,refresh_history,daily_special_history)"
                + " VALUES (?,?,0,'[]','[]')", role, now + 86400);
        jdbc.update("INSERT INTO game_shelter_round VALUES ('local-1',?,?,?)", now, now, now + 172800);
        for (String hero : List.of(source, material)) {
            jdbc.update("UPDATE game_hero SET is_locked=TRUE WHERE id=?", hero);
            assertBlocked(order, hero, "TIME_TEMPLE_HERO_LOCKED");
            jdbc.update("UPDATE game_hero SET is_locked=FALSE WHERE id=?", hero);
            for (String table : List.of("game_lineup_slot", "game_tower_formation_slot", "game_rainbow_formation_slot",
                    "game_guild_dungeon_formation_slot", "game_guild_world_boss_slot", "game_arena_defense_slot")) {
                int position = table.equals("game_lineup_slot") ? 9 : 2;
                jdbc.update("INSERT INTO " + table + "(role_id,position,hero_id) VALUES (?,?,?)", role, position, hero);
                assertBlocked(order, hero, "TIME_TEMPLE_OCCUPIED");
                jdbc.update("DELETE FROM " + table + " WHERE role_id=?", role);
            }
            jdbc.update("""
                    INSERT INTO game_prophet_swap_pending(role_id,begin_request_id,source_instance_id,
                        source_template_id,source_star,target_template_id,paid_count,created_at_seconds)
                    VALUES (?,?,?,10105007,5,10105009,1,?)
                    """, role, id(), hero, now);
            assertBlocked(order, hero, "TIME_TEMPLE_OCCUPIED");
            jdbc.update("DELETE FROM game_prophet_swap_pending WHERE role_id=?", role);
            jdbc.update("INSERT INTO game_tavern_dispatch(role_id,task_id,config_id,task_order,ends_at,hero_ids)"
                    + " VALUES (?,?,5,1,?,?)", role, id(), now + 300, mapper.writeValueAsString(List.of(hero)));
            assertBlocked(order, hero, "TIME_TEMPLE_OCCUPIED");
            jdbc.update("UPDATE game_tavern_dispatch SET ends_at=? WHERE role_id=?", now, role);
            var slots = List.of(Map.of("position", 2, "heroId", hero));
            jdbc.update("INSERT INTO game_dreamland(role_id,wake_at,progress_json) VALUES (?,0,?)",
                    role, mapper.writeValueAsString(Map.of("version", 1, "startFloor", 1, "highestFloor", 0,
                            "todayHighestFloor", 0, "todayRewardFloor", 0, "challengeCount", 0, "resetAt", now + 600,
                            "formationId", 1, "slots", slots, "claimedMilestone", 0)));
            assertBlocked(order, hero, "TIME_TEMPLE_OCCUPIED");
            jdbc.update("DELETE FROM game_dreamland WHERE role_id=?", role);
            jdbc.update("INSERT INTO game_trial(role_id,progress_json) VALUES (?,?)", role,
                    mapper.writeValueAsString(Map.of("slots", slots, "formationId", 1)));
            assertBlocked(order, hero, "TIME_TEMPLE_OCCUPIED");
            jdbc.update("DELETE FROM game_trial WHERE role_id=?", role);
            shelter(hero, now);
            assertBlocked(order, hero, "TIME_TEMPLE_OCCUPIED");
            jdbc.update("DELETE FROM game_shelter_progress WHERE role_id=?", role);
            guildPreset(hero, source.equals(hero) ? 1 : 2);
            assertBlocked(order, hero, "TIME_TEMPLE_OCCUPIED");
            jdbc.update("DELETE FROM game_guild_war_lineup WHERE role_id=?", role);
            assertTrue(temple.overview(token).materialIds().contains(material));
        }
        assertEquals(1000, quantity(901807));
        assertEquals(0, requests());
        assertEquals(10105007, temple.switchHero(token, order).templateId());
    }

    /** 读侧禁用与两条写路径须一致。 */
    private void assertBlocked(Command order, String hero, String reason) {
        var overview = temple.overview(token);
        if (hero.equals(order.heroId())) {
            var source = overview.sources().stream().filter(row -> row.heroId().equals(hero)).findFirst().orElseThrow();
            assertEquals(reason, source.switchBlock());
            assertEquals(reason, source.rollbackBlock());
            reject(reason, () -> temple.rollback(token, rollback(hero, 10)));
        } else {
            assertFalse(overview.materialIds().contains(hero));
        }
        reject(reason, () -> temple.switchHero(token, order));
    }

    private void guildPreset(String hero, long start) {
        var slots = mapper.writeValueAsString(List.of(Map.of("position", 9, "heroId", hero)));
        String group = role.substring(0, 12);
        String guild = id();
        jdbc.update("INSERT INTO game_guild_war_round(group_id,start_at) VALUES (?,?)", group, start);
        jdbc.update("""
                INSERT INTO game_guild_war_entry(group_id,start_at,guild_id,guild_name,server_id,badge_id,power,
                        active_members,match_status,main_attacker) VALUES (?,?,?,'测试','local-1',1,1,1,'BYE',FALSE)
                """, group, start, guild);
        jdbc.update("INSERT INTO game_guild_war_member(group_id,start_at,guild_id,role_id) VALUES (?,?,?,?)",
                group, start, guild, role);
        jdbc.update("""
                INSERT INTO game_guild_war_lineup(group_id,start_at,guild_id,role_id,road,road_sort,nickname,role_level,
                        avatar_id,frame_id,template_id,hero_level,hero_star,power,formation_id,slots_json,battle_json,battle_hash)
                VALUES (?,?,?,?,1,1,'测试',100,0,0,10104004,80,4,1,1,?,'{}',?)
                """, group, start, guild, role, slots, "0".repeat(64));
    }

    private void shelter(String hero, long now) {
        var frozen = battles.shelterHero(heroes.find(role, hero).orElseThrow(), evolution);
        String team = mapper.writeValueAsString(List.of(Map.of("heroId", hero, "unit", frozen, "hp", 1,
                "maxHp", frozen.opening().maxHp(), "power", 100, "uses", Map.of())));
        jdbc.update("""
                INSERT INTO game_shelter_progress(role_id,server_id,max_cleared_floor,max_cleared_at_seconds,
                    current_round_id,start_floor,current_floor,revision,win_times,team_locked,team_json,bosses_json,
                    grids_json,misses_json,buffs_json,shop_json,claimed_json,earnings_json)
                VALUES (?,'local-1',0,0,?,1,1,1,0,TRUE,?,'[]','[]','[]','[]','[]','[]','[]')
                """, role, now, team);
    }

    /** 真实竞技战报和英雄分享先落库。改模与回退均不得改写历史，也不能发获得、升星或殿堂事件。 */
    @Test
    void noFarmingOrHistoryRewrite() {
        var arena = new VideoServiceTest.Scenario(app);
        role = arena.a.id();
        token = arena.a.token();
        prepare();
        String source = arena.a.hero();
        jdbc.update("UPDATE game_hero SET template_id=10105008,star=10,stage=6 WHERE id=?", source);
        String entry = arena.fight(arena.b).entryId();
        String share = arena.video.shareHero(token, id(), source, 2).shareId();
        var original = arena.video.heroDetail(token, share);
        var replay = arena.video.replay(token, entry, null).battleReport();
        jdbc.update("DELETE FROM game_lineup_slot WHERE role_id=?", role);
        jdbc.update("DELETE FROM game_arena_defense_slot WHERE role_id=?", role);
        jdbc.update("DELETE FROM game_hero_astrolabe WHERE role_id=?", role);
        jdbc.update("INSERT INTO game_hero_astrolabe(role_id,max_star) VALUES (?,72)", role);
        var swap = new Command(id(), source, 10105008, 10, 0, 100, 10105007, materials(10105007, 5), 10);
        var back = new Command(id(), source, 10105007, 10, 0, 100, 0, List.of(), 10);
        int acquired = heroes.countFiveStarAcquisitions(role);
        events.clear();
        temple.switchHero(token, swap);
        temple.rollback(token, back);
        assertEquals(0, events.stream(HeroRosterChange.Acquired.class).count());
        assertTrue(events.stream(QuestProgressEvent.class).noneMatch(fact -> fact.metric() == QuestMetric.GET_HERO));
        assertEquals(0, events.stream(HeroPassFact.class).count());
        assertEquals(0, events.stream(GameplayTriggerFact.class).count());
        assertEquals(acquired, heroes.countFiveStarAcquisitions(role));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_hero_palace_rank WHERE role_id=?",
                Integer.class, role));
        assertEquals(72, jdbc.queryForObject("SELECT max_star FROM game_hero_astrolabe WHERE role_id=?",
                Integer.class, role));
        assertEquals(original, arena.video.heroDetail(token, share));
        assertEquals(replay, arena.video.replay(token, entry, null).battleReport());
    }

    /** 并发同单只扣一次。异参重试不能借已被吃掉的材料重入。 */
    @Test
    void simultaneousReplayAndConflict() throws Exception {
        String source = hero(10105008, 10);
        var order = swap(source, 10, 10105007);
        long revision = roles.revision(role);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var a = executor.submit(() -> temple.switchHero(token, order));
            var b = executor.submit(() -> temple.switchHero(token, order));
            assertEquals(a.get(15, TimeUnit.SECONDS), b.get(15, TimeUnit.SECONDS));
        }
        reject("IDEMPOTENCY_CONFLICT", () -> temple.switchHero(token, new Command(order.requestId(), source,
                10105008, 10, 0, 1, 10105009, order.materialIds(), 10)));
        assertEquals(revision + 1, roles.revision(role));
        assertEquals(990, quantity(901807));
        assertEquals(1, requests());
    }

    /** 真实发奖在退料时溢出，前序的怀表扣除、降级、版本和回执须一起回滚。 */
    @Test
    void refundFailureRestoresEverything() {
        String source = hero(10105008, 10);
        tx.executeWithoutResult(status -> inventory.credit(role, 901809, Long.MAX_VALUE));
        long before = roles.revision(role);
        events.clear();
        assertThrows(ArithmeticException.class, () -> temple.rollback(token, rollback(source, 10)));
        assertEquals(before, roles.revision(role));
        assertEquals(1000, quantity(901807));
        assertEquals(10, heroes.find(role, source).orElseThrow().star());
        assertEquals(0, requests());
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
    }

    /** 构造带有真实穿戴关系的实例，神装词条走正式生成逻辑。 */
    private void equip(String hero) {
        jdbc.update("INSERT INTO game_equipment(id,role_id,hero_id,template_id,slot,equipped)"
                + " VALUES (?,?,?,1001001,1,TRUE)", id(), role, hero);
        jdbc.update("INSERT INTO game_hero_jewel(id,role_id,hero_id,template_id,slot) VALUES (?,?,?,1011001,1)",
                id(), role, hero);
        jdbc.update("INSERT INTO game_hero_talent(role_id,hero_id,slot,skill_type,level) VALUES"
                + " (?,?,1,150010001,1),(?,?,2,0,0)", role, hero, role, hero);
        jdbc.update("INSERT INTO game_hero_artifact_slot(role_id,hero_id,slot) VALUES (?,?,1)", role, hero);
        jdbc.update("INSERT INTO game_hero_artifact(id,role_id,hero_id,template_id,slot) VALUES (?,?,?,908101,1)",
                id(), role, hero);
        tx.executeWithoutResult(status -> {
            var definition = gearRules.require(1040101);
            String instance = gear.create(role, definition, gearRules.rollModifiers(definition, new Random(1)));
            gear.wear(role, instance, hero);
        });
    }

    private void awaken(String hero) {
        jdbc.update("INSERT INTO game_hero_awaken(hero_id,role_id,base_index,special_index_1,special_index_2,updated_at)"
                + " VALUES (?,?,0,1,2,1)", hero, role);
    }

    private Command rollback(String source, int star) {
        return new Command(id(), source, 10105008, star, 0, 1, 0, List.of(), 10 * (star - 9));
    }

    private Command swap(String source, int star, int target) {
        int count = Math.min(11, 5 + (star - 10) * 2);
        return new Command(id(), source, 10105008, star, 0, 1, target, materials(target, count), 10 * (star - 9));
    }

    private List<String> materials(int target, int count) {
        return IntStream.range(0, count).mapToObj(index -> hero(target, 5)).toList();
    }

    private String hero(int template, int star) {
        String hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,?,1,?)",
                hero, role, template, star);
        return hero;
    }

    private long quantity(int item) {
        if (item == 900001) {
            return roles.findById(role).orElseThrow().gold();
        }
        return inventory.find(role, item).map(InventoryService.Item::quantity).orElse(0L);
    }

    private int requests() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_time_temple_request WHERE role_id=?", Integer.class, role);
    }

    private static void reject(String reason, Executable operation) {
        assertEquals(reason, assertThrows(ResponseStatusException.class, operation).getReason());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
