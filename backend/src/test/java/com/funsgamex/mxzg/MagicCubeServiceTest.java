/** 共鸣魔方实服务回归。固定游戏秒，使用独立 H2 角色验证真实培养、槽位与资产事务。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.altar.AltarService;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.*;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.magiccube.MagicCubeService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:magic_cube;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
class MagicCubeServiceTest {
    static class PinnedClock extends GameClock {
        long seconds = Instant.now().getEpochSecond();

        PinnedClock() {
            super("Asia/Shanghai");
        }

        @Override
        public Instant instant() {
            return Instant.ofEpochSecond(seconds);
        }
    }

    @TestConfiguration
    static class ClockConfig {
        @Bean
        @Primary
        PinnedClock clock() {
            return new PinnedClock();
        }
    }

    @Autowired private DevelopmentLoginService login;
    @Autowired private MagicCubeService cube;
    @Autowired private HeroRepository heroes;
    @Autowired private HeroLevelService levels;
    @Autowired private HeroStarService stars;
    @Autowired private HeroSwapService swaps;
    @Autowired private TimeTempleService temple;
    @Autowired private HeroOccupancy occupancy;
    @Autowired private HeroArtifactService artifacts;
    @Autowired private AltarService altar;
    @Autowired private RoleRepository roles;
    @Autowired private InventoryService inventory;
    @Autowired private AssetSyncService sync;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PinnedClock clock;
    @Autowired private TransactionTemplate tx;
    private String token;
    private String role;

    @BeforeEach
    void enter() {
        clock.seconds = Instant.now().getEpochSecond();
        var account = login.login("mc_" + id().substring(0, 10), "local-1");
        token = "Bearer " + account.session().accessToken();
        role = account.role().id();
        jdbc.update("UPDATE game_role SET role_level=110,diamonds=5000,gold=1000000 WHERE id=?", role);
    }

    @Test
    void lockedReadHasNoSideEffectsAndSixthRealHeroEnablesTheBoard() {
        jdbc.update("UPDATE game_role SET role_level=109 WHERE id=?", role);
        reject("MAGIC_CUBE_LOCKED", () -> cube.state(token));
        reject("MAGIC_CUBE_LOCKED", () -> cube.place(token, id(), 1, id()));
        reject("MAGIC_CUBE_LOCKED", () -> cube.unlock(token, id(), 1));
        reject("MAGIC_CUBE_LOCKED", () -> cube.remove(token, id(), 1));
        reject("MAGIC_CUBE_LOCKED", () -> cube.clearCooldown(token, id(), 1));
        jdbc.update("UPDATE game_role SET role_level=110 WHERE id=?", role);
        long revision = roles.revision(role);
        while (heroes.list(role).size() < 5) {
            add(10105008, 5, 1, 0);
        }
        var before = cube.state(token);
        assertEquals(5, before.guardians().size());
        assertEquals(0, before.anchorLevel());
        assertEquals(1, before.openSlots());
        assertNull(before.slots().getFirst().heroId());
        reject("MAGIC_CUBE_NOT_READY", () -> cube.place(token, id(), 1, before.guardians().getFirst()));
        add(10105008, 5, 1, 0);
        var sixth = cube.state(token);
        assertEquals(1, sixth.anchorLevel());
        assertEquals(6, sixth.guardians().size());
        reject("MAGIC_CUBE_GUARDIAN", () -> cube.place(token, id(), 1, sixth.guardians().getLast()));
        reject("HERO_NOT_FOUND", () -> cube.place(token, id(), 1, id()));
        reject("MAGIC_CUBE_INVALID_SLOT", () -> cube.place(token, id(), 2, id()));
        reject("MAGIC_CUBE_EMPTY", () -> cube.remove(token, id(), 1));
        assertEquals(0, count("game_magic_cube"));
        assertEquals(0, count("game_magic_cube_request"));
        assertEquals(revision, roles.revision(role));
    }

    @Test
    void effectivePowerNeverFeedsBackAndNoRealGrowthIsPersisted() {
        var high = anchors(250);
        var hero = add(10105008, 5, 1, 0);
        var sorted = high.stream().sorted().toList();
        var receipt = cube.place(token, id(), 1, hero);
        assertEquals(sorted, receipt.state().guardians());
        for (int level : List.of(250, 350, 400)) {
            jdbc.update("UPDATE game_hero SET hero_level=? WHERE role_id=? AND star=11", level, role);
            var current = get(hero);
            assertEquals(1, current.rawLevel());
            assertEquals(0, current.rawStage());
            assertEquals(5, current.star());
            assertEquals(level, current.level());
            assertEquals(5, current.stage());
            assertTrue(current.panelStats().power() > 0);
            assertEquals(current, heroes.list(role).stream().filter(h -> h.id().equals(hero)).findFirst().orElseThrow());
            assertEquals(sorted, cube.state(token).guardians());
        }
        assertEquals(1, jdbc.queryForObject("SELECT hero_level FROM game_hero WHERE id=?", Integer.class, hero));
        assertEquals(0, jdbc.queryForObject("SELECT stage FROM game_hero WHERE id=?", Integer.class, hero));
        assertEquals(0, heroes.countFiveStarAcquisitions(role));
        assertEquals(0, count("game_hero_illustration"));
        assertEquals(0, count("game_hero_palace_rank"));
        assertEquals(0, jdbc.queryForObject(
                "SELECT COALESCE(MAX(max_star),0) FROM game_hero_astrolabe WHERE role_id=?", Integer.class, role));
    }

    @Test
    void cooldownUsesExactSecondsAndFrozenReplayPrecedesEveryGate() {
        anchors(250);
        var hero = add(10105008, 5, 1, 0);
        long initial = roles.revision(role);
        var place = cube.place(token, id(), 1, hero);
        assertEquals(initial + 1, place.assetRevision());
        reject("MAGIC_CUBE_SLOT_OCCUPIED", () -> cube.place(token, id(), 1, hero));
        var removed = cube.remove(token, id(), 1);
        assertEquals(clock.seconds + 86400, removed.state().slots().getFirst().cooldownUntilSeconds());
        assertEquals(removed, cube.remove(token, removed.requestId(), 1));
        clock.seconds += 86399;
        reject("MAGIC_CUBE_COOLDOWN", () -> cube.place(token, id(), 1, hero));
        var clear = cube.clearCooldown(token, id(), 1);
        assertEquals(clear, cube.clearCooldown(token, clear.requestId(), 1));
        assertEquals(4900, roles.findById(role).orElseThrow().diamonds());
        cube.place(token, id(), 1, hero);
        cube.remove(token, id(), 1);
        clock.seconds += 86400;
        reject("MAGIC_CUBE_NO_COOLDOWN", () -> cube.clearCooldown(token, id(), 1));
        assertEquals(4900, roles.findById(role).orElseThrow().diamonds());
        cube.place(token, id(), 1, hero);
        jdbc.update("UPDATE game_role SET role_level=1 WHERE id=?", role);
        assertEquals(place, cube.place(token, place.requestId(), 1, hero));
        reject("IDEMPOTENCY_CONFLICT", () -> cube.remove(token, place.requestId(), 1));
        reject("IDEMPOTENCY_CONFLICT", () -> cube.place(token, place.requestId(), 1, id()));
        assertEquals(initial + 6, roles.revision(role));
    }

    @Test
    void concurrentExpansionChargesOnceAndEveryPriceUsesTheNextRow() throws Exception {
        reject("MAGIC_CUBE_CRYSTAL_LACK", () -> cube.unlock(token, id(), 1));
        give(902047, 21750);
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var pending = IntStream.range(0, 2).mapToObj(i -> pool.submit(() -> {
                start.await();
                try {
                    var paid = cube.unlock(token, id(), 1);
                    assertEquals(paid, cube.unlock(token, paid.requestId(), 1));
                    return "ok";
                } catch (ResponseStatusException e) {
                    return e.getReason();
                }
            })).toList();
            start.countDown();
            var responses = new java.util.HashSet<String>();
            for (var future : pending) {
                responses.add(future.get(20, TimeUnit.SECONDS));
            }
            assertEquals(java.util.Set.of("ok", "MAGIC_CUBE_CHANGED"), responses);
        }
        assertEquals(21700L, amount());
        for (int n = 2; n < 30; n++) {
            assertEquals(n + 1, cube.unlock(token, id(), n).state().openSlots());
            assertEquals(21750 - 25 * n * (n + 1), amount());
        }
        reject("MAGIC_CUBE_FULL", () -> cube.unlock(token, id(), 30));
        assertEquals(29, count("game_magic_cube_request"));
        assertEquals(30, cube.state(token).slots().size());
    }

    @Test
    void slottedHeroCannotBeConsumedOrTrainedButCanBeTheStarTarget() {
        anchors(250);
        var hero = add(10105010, 5, 1, 0);
        cube.place(token, id(), 1, hero);
        reject("MAGIC_CUBE_IN_SLOT", () -> levels.upgrade(token, hero, new HeroLevelService.Request(id(), 1)));
        reject("MAGIC_CUBE_IN_SLOT", () -> levels.advanceStage(token, new HeroLevelService.StageRequest(id(), hero, 0)));
        reject("ALTAR_HERO_PROTECTED", () -> altar.sacrifice(token, id(), List.of(hero)));
        reject("ALTAR_HERO_PROTECTED", () -> altar.reborn(token, id(), hero));
        reject("PROPHET_HERO_OCCUPIED", () -> tx.executeWithoutResult(status -> {
            roles.lock(role);
            swaps.requireSource(role, hero, 10105010, 5, clock.seconds);
        }));
        reject("DRAGON_HERO_OCCUPIED", () -> occupancy.requireConsumable(role, List.of(hero), clock.seconds));
        var other = add(10105010, 5, 1, 0);
        var recipe = recipe(hero, other);
        reject("MAGIC_CUBE_IN_SLOT", () -> stars.upgrade(token, new HeroStarService.Request(
                id(), other, 5, List.of(material(0, hero), recipe.materials().get(1), recipe.materials().get(2)))));
        assertEquals(5, get(hero).stage());
        stars.upgrade(token, recipe);
        assertEquals(6, get(hero).stage());
        assertTrue(get(hero).inMagicCubeSlot());
        assertEquals(0, get(hero).rawStage());
        assertEquals(0, count("game_hero_palace_rank"));
    }

    @Test
    void promotionByPowerReleasesWithoutCooldownEvenWhenRawLevelsTie() {
        for (int i = 0; i < 5; i++) {
            add(10105008, 11, 250, 6);
        }
        String tied = add(10105010, 5, 90, 5);
        String target = add(10105010, 5, 90, 5);
        String last = tied.compareTo(target) > 0 ? tied : target;
        cube.place(token, id(), 1, last);
        assertEquals(5, get(last).stage());
        stars.upgrade(token, recipe(last, add(10105010, 5, 1, 0)));
        assertTrue(cube.state(token).guardians().contains(last));
        assertReleased();
        assertFalse(get(last).inMagicCubeSlot());
    }

    @Test
    void afterDeletionLessThanSixLeavesNoOrphanAndNoCharge() {
        var top = anchors(250);
        var hero = add(10105008, 5, 1, 0);
        cube.place(token, id(), 1, hero);
        tx.executeWithoutResult(status -> {
            roles.lock(role);
            jdbc.update("DELETE FROM game_hero WHERE role_id=? AND id IN (?,?)", role, top.get(0), top.get(1));
            sync.changed(role);
        });
        assertEquals(0, cube.state(token).anchorLevel());
        assertReleased();
        assertEquals(1, get(hero).level());
    }

    @Test
    void guardianTrainingChangesTheProjectionAndActualRollbackDropsIt() {
        var members = anchors(250);
        var hero = add(10105008, 10, 1, 0);
        cube.place(token, id(), 1, hero);
        reject("TIME_TEMPLE_OCCUPIED", () -> temple.preview(token, hero));
        var last = members.getFirst();
        jdbc.update("UPDATE game_hero SET hero_level=25,stage=0 WHERE id=?", last);
        give(900101, 100000);
        levels.upgrade(token, last, new HeroLevelService.Request(id(), 25));
        assertEquals(26, get(hero).level());
        jdbc.update("UPDATE game_hero SET hero_level=240,stage=6 WHERE id=?", last);
        give(901807, 20);
        assertEquals(240, get(hero).level());
        temple.rollback(token, new TimeTempleService.Command(id(), last, 10105008, 11, 0, 240, 0, List.of(), 20));
        assertEquals(200, get(hero).level());
        assertEquals(1, get(hero).rawLevel());
        assertTrue(get(hero).inMagicCubeSlot());
    }

    @Test
    void removalAndAnchorLossBothReturnTheSameArtifactAndPreservePaidSlot() {
        var top = anchors(250);
        var hero = add(10105008, 8, 1, 0);
        cube.place(token, id(), 1, hero);
        var ring = artifacts.change(token, new HeroArtifactService.Request(id(), hero, 1,
                HeroArtifactService.Action.ACTIVATE, null, null, 0, List.of(), List.of(), List.of())).instanceId();
        cube.remove(token, id(), 1);
        assertNull(artifacts.state(role).items().getFirst().heroId());
        assertEquals(ring, artifacts.state(role).items().getFirst().instanceId());
        assertEquals(1, artifacts.state(role).slots().size());
        var equip = new HeroArtifactService.Request(id(), hero, 1, HeroArtifactService.Action.EQUIP,
                ring, null, 0, List.of(), List.of(), List.of());
        reject("ARTIFACT_SLOT_NOT_ACTIVE", () -> artifacts.change(token, equip));
        clock.seconds += 86400;
        cube.place(token, id(), 1, hero);
        artifacts.change(token, equip);
        tx.executeWithoutResult(status -> {
            roles.lock(role);
            jdbc.update("UPDATE game_hero SET hero_level=99,stage=5 WHERE id=?", top.getFirst());
            sync.changed(role);
        });
        assertEquals(99, get(hero).level());
        assertEquals(1, artifacts.state(role).items().size());
        assertNull(artifacts.state(role).items().getFirst().heroId());
        assertEquals(ring, artifacts.state(role).items().getFirst().instanceId());
    }

    /** 只读期间榜单已经改变，持久槽未收敛时也不能把一个 ID 同时报成供奉和槽员。 */
    @Test
    void readProjectsPromotionWithoutWritingAndNextWriteFreezesTheReconciledState() {
        anchors(250);
        String hero = add(10105008, 5, 1, 0);
        give(902047, 50);
        cube.place(token, id(), 1, hero);
        long version = roles.revision(role);
        jdbc.update("UPDATE game_hero SET hero_level=300,star=12,stage=6 WHERE id=?", hero);
        var readOnly = cube.state(token);
        assertTrue(readOnly.guardians().contains(hero));
        assertNull(readOnly.slots().getFirst().heroId());
        assertEquals(1, count("game_magic_cube_slot"));
        assertEquals(version, roles.revision(role));
        var frozen = cube.unlock(token, id(), 1);
        assertEquals(cube.state(token), frozen.state());
        assertEquals(version + 1, frozen.assetRevision());
        assertEquals(0, count("game_magic_cube_slot"));
    }

    @Test
    void duplicateAndForeignIdsCannotOccupyTwoSlotsAndFailedChargesRollBack() {
        anchors(250);
        var first = add(10105008, 5, 1, 0);
        var second = add(10105008, 5, 1, 0);
        give(902047, 50);
        cube.unlock(token, id(), 1);
        cube.place(token, id(), 1, first);
        reject("MAGIC_CUBE_IN_SLOT", () -> cube.place(token, id(), 2, first));
        reject("HERO_NOT_FOUND", () -> cube.place(token, id(), 2, id()));
        cube.place(token, id(), 2, second);
        cube.remove(token, id(), 1);
        jdbc.update("UPDATE game_role SET diamonds=99 WHERE id=?", role);
        var before = cube.state(token);
        reject("INSUFFICIENT_DIAMONDS", () -> cube.clearCooldown(token, id(), 1));
        assertEquals(before, cube.state(token));
        assertEquals(99, roles.findById(role).orElseThrow().diamonds());
        assertEquals(4, count("game_magic_cube_request"));
    }

    private HeroStarService.Request recipe(String hero, String copy) {
        return new HeroStarService.Request(id(), hero, 5, List.of(material(0, copy),
                material(1, add(10104005, 5, 1, 0)), new HeroStarService.Materials(2,
                List.of(add(10105008, 5, 1, 0), add(10105007, 5, 1, 0), add(10105009, 5, 1, 0)), false)));
    }

    private HeroStarService.Materials material(int row, String instance) {
        return new HeroStarService.Materials(row, List.of(instance), false);
    }

    private List<String> anchors(int level) {
        return IntStream.range(0, 6).mapToObj(i -> add(10105008, 11, level, 6)).toList();
    }

    private void assertReleased() {
        assertEquals(new MagicCubeService.Slot(1, null, 0), cube.state(token).slots().getFirst());
        assertEquals(0, count("game_magic_cube_slot"));
    }

    private int count(String table) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + table + " WHERE role_id=?", Integer.class, role);
    }

    private String add(int template, int star, int level, int stage) {
        var hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES(?,?,?,?,?,?)",
                hero, role, template, level, star, stage);
        return hero;
    }

    private HeroProfile get(String hero) {
        return heroes.find(role, hero).orElseThrow();
    }

    private void give(int item, long quantity) {
        tx.executeWithoutResult(status -> inventory.credit(role, item, quantity));
    }

    private long amount() {
        return inventory.find(role, 902047).map(InventoryService.Item::quantity).orElse(0L);
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private static void reject(String reason, Executable action) {
        assertEquals(reason, assertThrows(ResponseStatusException.class, action).getReason());
    }
}
