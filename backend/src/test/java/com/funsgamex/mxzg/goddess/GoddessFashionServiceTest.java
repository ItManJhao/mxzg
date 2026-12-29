/** 隔离库验证羁绊幻化的永久事实、发奖事务、角色锁和全英雄常驻属性。 */
package com.funsgamex.mxzg.goddess;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.doReturn;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.goddess.GoddessFashionService.Task;
import com.funsgamex.mxzg.hero.HeroAdviceService;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:goddess_fashion;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.websocket.enabled=false"
})
@ActiveProfiles("local")
@RecordApplicationEvents
class GoddessFashionServiceTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private GoddessFashionService service;
    @Autowired private GoddessService goddess;
    @Autowired private GoddessAttributes attributes;
    @Autowired private HeroMainPowerService power;
    @Autowired private HeroRepository heroes;
    @Autowired private RoleRepository roles;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private InventoryService inventory;
    @Autowired private TransactionTemplate tx;
    @Autowired private ApplicationEvents events;
    @MockitoSpyBean private WorldLevelService worlds;
    private String token;
    private String role;

    @BeforeEach
    void enter() {
        var owner = login.login("gf_" + id().substring(0, 10), "local-1");
        token = "Bearer " + owner.session().accessToken();
        role = owner.role().id();
        profile(70, 13);
    }

    @Test
    void allOperationsRequireLevelAndWorldWhileReadDoesNotMaterializeAnything() {
        long initial = roles.revision(role);
        profile(59, 13);
        locked();
        profile(60, 12);
        assertFalse(service.state(token).allGoddessesUnlocked());
        reject("NOT_READY", () -> service.claimTask(token, id(), 100100));
        reject("NOT_READY", () -> service.activate(token, id(), 1));
        assertEquals(initial, roles.revision(role));
        for (String suffix : List.of("", "_task", "_unlock", "_request")) {
            assertEquals(0, count("SELECT COUNT(*) FROM game_goddess_fashion" + suffix + " WHERE role_id=?"));
        }
        doReturn(new WorldLevelService.Snapshot("local-1", 0, 0, 0, 1)).when(worlds).current("local-1");
        locked();
        doReturn(new WorldLevelService.Snapshot("local-1", 1, 1, 1, 2)).when(worlds).current("local-1");
        assertEquals(initial, service.state(token).assetRevision());
        credit(902036, 1);
        assertNull(service.smelt(token, id(), 1, 1).actual());
        assertEquals(100, balance(902037));
    }

    private void locked() {
        reject("LOCKED", () -> service.state(token));
        reject("LOCKED", () -> service.smelt(token, id(), 1, 1));
        reject("LOCKED", () -> service.activate(token, id(), 1));
        reject("LOCKED", () -> service.claimTask(token, id(), 100100));
        reject("LOCKED", () -> service.equip(token, id(), 0));
    }

    @Test
    void permanentHistoryIncludesConsumedHeroesButNeitherRosterNorProphetSwap() {
        profile(69, 13);
        assertEquals(List.of(69, 0, 0, 0), progress());
        oldRole(99, 19);
        starReceipt(9);
        starReceipt(10);
        jdbc.update("""
                INSERT INTO game_prophet_request(role_id,request_id,operation,arguments_key,receipt_json,receipt_hash)
                VALUES (?,?,'swap','x','{}',?)
                """, role, id(), "0".repeat(64));
        assertEquals(List.of(69, 99, 1, 19), progress());
        for (int task : List.of(100100, 100200, 100300, 100400)) {
            reject("TASK_INCOMPLETE", () -> service.claimTask(token, id(), task));
        }
        reject("INVALID_TASK", () -> service.claimTask(token, id(), 42));
        profile(70, 13);
        starReceipt(10);
        jdbc.update("UPDATE game_tower SET highest_cleared=100 WHERE role_id=?", role);
        jdbc.update("UPDATE game_prophet_state SET revision=20,total_draws=20 WHERE role_id=?", role);
        assertEquals(List.of(70, 100, 2, 20), progress());
        profile(90, 13);
        starReceipt(10);
        jdbc.update("UPDATE game_tower SET highest_cleared=1300 WHERE role_id=?", role);
        jdbc.update("UPDATE game_prophet_state SET revision=300,total_draws=300 WHERE role_id=?", role);
        assertEquals(List.of(70, 100, 2, 20), progress());
        long diamonds = roles.findById(role).orElseThrow().diamonds();
        for (var task : service.state(token).tasks()) {
            reject("TASK_INCOMPLETE", () -> service.activate(token, id(), 1));
            long revision = roles.revision(role);
            var receipt = service.claimTask(token, id(), task.taskId());
            assertEquals(revision + 1, receipt.assetRevision());
            assertEquals(receipt, service.claimTask(token, receipt.requestId(), task.taskId()));
            assertEquals(900002, receipt.actual().items().getFirst().itemId());
            assertEquals(50, receipt.actual().items().getFirst().credited());
            reject("TASK_CLAIMED", () -> service.claimTask(token, id(), task.taskId()));
        }
        assertTrue(service.state(token).tasks().stream().allMatch(Task::claimed));
        assertEquals(diamonds + 200, roles.findById(role).orElseThrow().diamonds());
        var notices = events.stream(RewardFeedbackService.Committed.class).map(RewardFeedbackService.Committed::notice)
                .filter(row -> role.equals(row.roleId())).toList();
        assertEquals(4, notices.size());
        assertTrue(notices.stream().allMatch(row -> row.mode() == RewardFeedbackService.Mode.POPUP
                && row.items().equals(List.of(new RewardFeedbackService.Item(900002, 50)))));
        assertEquals(List.of(1), service.activate(token, id(), 1).state().activeTypes());
    }

    @Test
    void smeltBoundsAndCreditFailureRollbackTheDebitAndRevision() {
        reject("INVALID_RECIPE", () -> service.smelt(token, id(), 2, 1));
        reject("INVALID_QUANTITY", () -> service.smelt(token, id(), 1, -1));
        reject("INVALID_QUANTITY", () -> service.smelt(token, id(), 1, 0));
        reject("INVALID_QUANTITY", () -> service.smelt(token, id(), 1, Integer.MAX_VALUE / 100 + 1));
        reject("HEART_LACK", () -> service.smelt(token, id(), 1, 3));
        credit(902036, 2);
        credit(902037, 9_007_199_254_740_900L);
        long rev = roles.revision(role);
        String request = id();
        reject("INVALID_QUANTITY", () -> service.smelt(token, request, 1, 2));
        assertEquals(rev, roles.revision(role));
        assertEquals(2, balance(902036));
        assertEquals(0, count("SELECT COUNT(*) FROM game_goddess_fashion_request WHERE role_id=?"));
        jdbc.update("UPDATE game_inventory SET quantity=0 WHERE role_id=? AND item_id=902037", role);
        assertEquals(rev + 1, service.smelt(token, request, 1, 2).assetRevision());
        assertEquals(0, balance(902036));
        assertEquals(200, balance(902037));
    }

    @Test
    void activationAddsRatesOnceForBothHeroesWhileWearAndGuildPassiveSwapStayIndependent() {
        String hero = id();
        jdbc.update("""
                INSERT INTO game_hero(id,role_id,template_id,hero_level,star)
                VALUES (?,?,10304012,20,4),(?,?,10204004,20,4)
                """, hero, role, id(), role);
        jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,2,?)", role, hero);
        jdbc.update("""
                INSERT INTO game_goddess_training(role_id,version,goddess_level,goddess_experience,
                    skill_level,break_level,refine_level) VALUES (?,1,8,0,4,0,0)
                """, role);
        var passive = goddess.battleEntry(role, 10501).attributes();
        assertFalse(passive.isEmpty());
        var before = heroes.list(role);
        var base = attributes.defaultAttributes(role);
        reject("NOT_EQUIPPED", () -> service.equip(token, id(), 0));
        reject("NOT_ACTIVE", () -> service.equip(token, id(), 1));
        reject("INVALID_TYPE", () -> service.equip(token, id(), 4));
        reject("INVALID_TYPE", () -> service.activate(token, id(), 0));
        reject("SPIRIT_LACK", () -> service.activate(token, id(), 2));
        oldRole(100, 20);
        starReceipt(10);
        starReceipt(10);
        service.state(token).tasks().forEach(task -> service.claimTask(token, id(), task.taskId()));
        credit(902037, 16000);
        for (int type : List.of(1, 2, 3)) {
            long revision = roles.revision(role);
            var receipt = service.activate(token, id(), type);
            assertEquals(revision + 1, receipt.assetRevision());
            assertEquals(0, receipt.state().equippedType());
            assertEquals(List.of(16000L, 10000L, 0L).get(type - 1), balance(902037));
            reject("ALREADY_ACTIVE", () -> service.activate(token, id(), type));
            long rate = List.of(100L, 400L, 900L).get(type - 1);
            var current = heroes.list(role);
            for (int key : List.of(201, 102)) {
                assertEquals(rate + base.getOrDefault(key, 0L), attributes.defaultAttributes(role).get(key));
                for (int i = 0; i < 2; i++) {
                    assertEquals(rate + before.get(i).panelStats().rawAttributes().getOrDefault(key, 0L),
                            current.get(i).panelStats().rawAttributes().get(key));
                }
            }
            assertEquals(passive, goddess.battleEntry(role, 10501).attributes());
        }
        assertEquals(List.of(1, 2, 3), service.state(token).activeTypes());
        var panels = heroes.list(role);
        int total = power.current(token).total();
        assertTrue(total > 0);
        assertEquals(total, count("SELECT current_main_power FROM game_role WHERE id=?"));
        long peak = count("SELECT max_main_power FROM game_role WHERE id=?");
        events.clear();
        for (int type : List.of(1, 3, 2, 0)) {
            long rev = roles.revision(role);
            assertEquals(type, service.equip(token, id(), type).state().equippedType());
            assertEquals(rev + 1, roles.revision(role));
            assertEquals(panels, heroes.list(role));
            assertEquals(total, power.current(token).total());
            assertEquals(peak, count("SELECT max_main_power FROM game_role WHERE id=?"));
            if (type != 0) {
                reject("UNCHANGED", () -> service.equip(token, id(), type));
            }
        }
        assertEquals(0, events.stream(HeroAdviceService.Changed.class).count());
    }

    @Test
    void allFourReceiptsPrecedeGatesAndShareOneDomainPerRole() {
        credit(902036, 60);
        var first = service.smelt(token, id(), 1, 60);
        var second = service.activate(token, id(), 2);
        var third = service.claimTask(token, id(), 100100);
        var fourth = service.equip(token, id(), 2);
        profile(59, 0);
        long version = roles.revision(role);
        assertEquals(first, service.smelt(token, first.requestId(), 1, 60));
        assertEquals(second, service.activate(token, second.requestId(), 2));
        assertEquals(third, service.claimTask(token, third.requestId(), 100100));
        assertEquals(fourth, service.equip(token, fourth.requestId(), 2));
        assertEquals(version, roles.revision(role));
        conflict(() -> service.smelt(token, first.requestId(), 1, 61));
        conflict(() -> service.claimTask(token, second.requestId(), 100100));
        conflict(() -> service.claimTask(token, third.requestId(), 100200));
        conflict(() -> service.equip(token, fourth.requestId(), 0));
        jdbc.update("UPDATE game_goddess_fashion_request SET receipt_json='{}' WHERE role_id=? AND request_id=?",
                role, first.requestId());
        assertThrows(IllegalStateException.class, () -> service.smelt(token, first.requestId(), 1, 60));
        var other = login.login("gf_" + id().substring(0, 10), "local-1");
        String otherToken = "Bearer " + other.session().accessToken();
        jdbc.update("UPDATE game_role SET role_level=70,goddess_vip=13 WHERE id=?", other.role().id());
        var isolated = service.claimTask(otherToken, third.requestId(), 100100);
        assertEquals(other.role().id(), isolated.roleId());
        assertTrue(isolated.state().activeTypes().isEmpty());
        assertEquals(0, isolated.state().equippedType());
    }

    @Test
    void concurrentSmeltWithSameIdConvertsOnce() throws Exception {
        credit(902036, 4);
        long revision = roles.revision(role);
        String request = id();
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var futures = List.of(1, 2).stream().map(i -> pool.submit(() -> {
                start.await();
                return service.smelt(token, request, 1, 2);
            })).toList();
            start.countDown();
            assertEquals(futures.getFirst().get(20, TimeUnit.SECONDS), futures.getLast().get(20, TimeUnit.SECONDS));
        }
        assertEquals(revision + 1, roles.revision(role));
        assertEquals(2, balance(902036));
        assertEquals(200, balance(902037));
    }

    private void profile(int level, int vip) {
        jdbc.update("UPDATE game_role SET role_level=?,goddess_vip=? WHERE id=?", level, vip, role);
    }

    private List<Integer> progress() {
        return service.state(token).tasks().stream().map(Task::progress).toList();
    }

    /** 模拟 V136 之前已留下的原表事实，不在幻化表补进度。 */
    private void oldRole(int floor, int draws) {
        jdbc.update("""
                INSERT INTO game_tower(role_id,highest_cleared,energy,energy_time_seconds,sweep_times,sweep_reset_at_seconds)
                VALUES (?,?,0,0,0,1)
                """, role, floor);
        jdbc.update("""
                INSERT INTO game_prophet_state(role_id,revision,total_draws,miss_fire,miss_water,miss_wood,miss_light_dark)
                VALUES (?,?,?,0,0,0,0)
                """, role, draws, draws);
    }

    private void starReceipt(int star) {
        jdbc.update("""
                INSERT INTO game_hero_star_request(role_id,request_id,hero_id,from_star,to_star,
                       material_fingerprint,refunded_json,asset_revision) VALUES (?,?,?,?,?,?,'[]',1)
                """, role, id(), id(), star - 1, star, "0".repeat(64));
    }

    private void credit(int item, long amount) {
        tx.executeWithoutResult(status -> inventory.credit(role, item, amount));
    }

    private long count(String sql) {
        return jdbc.queryForObject(sql, Long.class, role);
    }

    private long balance(int item) {
        return inventory.find(role, item).map(InventoryService.Item::quantity).orElse(0L);
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private static void reject(String reason, Executable action) {
        assertEquals("GODDESS_FASHION_" + reason, assertThrows(ResponseStatusException.class, action).getReason());
    }

    private static void conflict(Executable action) {
        assertEquals("IDEMPOTENCY_CONFLICT", assertThrows(ResponseStatusException.class, action).getReason());
    }
}
