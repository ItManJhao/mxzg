/** 星盘 H2 事务验证。通过真实换阵、升星、自选箱和资产推送检查角色内的操作边界。 */
package com.funsgamex.mxzg.astrolabe;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroStarService;
import com.funsgamex.mxzg.inventory.BagChoiceService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.lineup.MainFormationRules;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:hero_astrolabe;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
@RecordApplicationEvents
class HeroAstrolabeServiceTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private HeroAstrolabeService service;
    @Autowired private HeroAstrolabeSocketHandler handler;
    @Autowired private tools.jackson.databind.ObjectMapper mapper;
    @Autowired private MainFormationCommandService formations;
    @Autowired private MainFormationRules formationRules;
    @Autowired private HeroStarService stars;
    @Autowired private BagChoiceService boxes;
    @Autowired private InventoryService inventory;
    @Autowired private RoleRepository roles;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;
    @Autowired private ApplicationEvents events;
    private String role;
    private String token;

    @BeforeEach
    void enter() {
        var entry = login.login("astro_" + id().substring(0, 12), "local-1");
        role = entry.role().id();
        token = "Bearer " + entry.session().accessToken();
        level(30);
    }

    @Test
    void tiedTopElementsAllRemainReachable() {
        var random = new java.util.Random(123);
        var empty = new java.util.HashSet<Integer>();
        var tied = new java.util.HashSet<Integer>();
        for (int i = 0; i < 100; i++) {
            empty.add(HeroAstrolabeService.chooseElement(List.of(), new int[6], random));
            tied.add(HeroAstrolabeService.chooseElement(List.of(1), new int[]{0, 3, 2, 2, 0, 0}, random));
        }
        assertEquals(java.util.Set.of(1, 2, 3, 4, 5), empty);
        assertEquals(java.util.Set.of(2, 3), tied);
    }

    @Test
    void concurrentRetryGrantsOneElementAndOneRevision() throws Exception {
        give(908001, 10);
        String key = id();
        long before = roles.revision(role);
        var start = new java.util.concurrent.CyclicBarrier(2);
        java.util.concurrent.Callable<HeroAstrolabeService.Receipt> draw = () -> {
            start.await(10, java.util.concurrent.TimeUnit.SECONDS);
            return service.drawElement(token, key);
        };
        try (var pool = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()) {
            var first = pool.submit(draw);
            var second = pool.submit(draw);
            assertEquals(first.get(), second.get());
        }
        assertEquals(before + 1, roles.revision(role));
        assertEquals(1, service.status(token).activeElements().size());
        assertEquals(0, amount(908001));
    }

    @Test
    void levelAndOwnedFormationDetermineDrawsAndHints() {
        level(29);
        give(908001, 50);
        place(2, hero(10205020, 5));
        place(3, hero(10105008, 8));
        place(5, hero(10105010, 5));
        place(9, hero(10305010, 5));
        hero(10305010, 10);
        var locked = service.status(token);
        assertEquals(18, locked.currentMainStar(), "未解锁助战位和未上阵英雄都不参与");
        assertEquals(18, locked.maxStar());
        assertFalse(locked.canDrawElement() || locked.canActivate() || locked.canLight());
        String request = id();
        reject("LEVEL_REQUIRED", () -> service.drawElement(token, request));
        reject("LEVEL_REQUIRED", () -> service.activate(token, request));
        reject("LEVEL_REQUIRED", () -> service.light(token, request, 1, 0));
        reject("LEVEL_REQUIRED", () -> service.reset(token, request));
        level(30);
        jdbc.update("DELETE FROM game_lineup_slot WHERE role_id=? AND position=9", role);
        long before = roles.revision(role);
        assertTrue(service.status(token).canDrawElement());
        var first = service.drawElement(token, request);
        assertEquals(1, first.drawnElement());
        assertEquals(40, amount(908001));
        assertEquals(2, service.drawElement(token, id()).drawnElement());
        reject("ACTIVATION_UNAVAILABLE", () -> service.activate(token, id()));
        for (int i = 0; i < 3; i++) {
            service.drawElement(token, id());
        }
        var ready = service.status(token);
        assertEquals(List.of(1, 2, 3, 4, 5), ready.activeElements());
        assertFalse(ready.canDrawElement());
        assertTrue(ready.canActivate());
        assertEquals(0, amount(908001));
        reject("ELEMENTS_COMPLETE", () -> service.drawElement(token, id()));
        reject("INACTIVE", () -> service.light(token, id(), 1, 0));
        var active = service.activate(token, id());
        assertEquals(before + 6, active.assetRevision());
        assertTrue(active.state().active());
        assertFalse(active.state().canActivate() || active.state().canLight());
        reject("ACTIVATION_UNAVAILABLE", () -> service.activate(token, id()));
        reject("STAR_REQUIRED", () -> service.light(token, id(), 1, 0));
        level(29);
        assertEquals(first, service.drawElement(token, request));
        reject("REQUEST_CONFLICT", () -> service.activate(token, request));
        assertEquals(before + 6, roles.revision(role));
    }

    /** 助战撤下后不回退。旧号从未打开过星盘，首次操作就是换低星阵容。 */
    @Test
    void firstFormationChangeCapturesOldTeamAndAssistancePeak() {
        String first = hero(10105008, 10);
        String second = hero(10205020, 10);
        String third = hero(10305010, 5);
        String helper = hero(10405015, 10);
        for (int i = 0; i < 3; i++) {
            hero(10505010, 10);
        }
        place(2, first);
        place(3, second);
        place(5, third);
        var base = List.of(new Lineup.Slot(2, first), new Lineup.Slot(3, second));
        save(base);
        assertEquals(25, service.status(token).maxStar());
        save(List.of(base.get(0), base.get(1), new Lineup.Slot(9, helper)));
        assertEquals(30, service.status(token).currentMainStar());
        save(base);
        var reduced = service.status(token);
        assertEquals(30, reduced.maxStar());
        assertEquals(20, reduced.currentMainStar());
        open();
        assertTrue(service.light(token, id(), 1, 0).state().canLight());
    }

    @Test
    void starUpRecordsDeployedPeakInTheUpgradeTransaction() {
        level(100);
        String target = hero(10105008, 9);
        place(2, target);
        give(900102, 10000);
        assertEquals(9, service.status(token).maxStar());
        var command = new HeroStarService.Request(id(), target, 9, List.of(
                new HeroStarService.Materials(0, List.of(hero(10105008, 5), hero(10105008, 5)), false),
                new HeroStarService.Materials(1, List.of(hero(10105010, 6)), false),
                new HeroStarService.Materials(2, List.of(hero(10105010, 9)), false)));
        var upgraded = stars.upgrade(token, command);
        assertEquals(10, upgraded.toStar());
        assertEquals(10, jdbc.queryForObject("SELECT max_star FROM game_hero_astrolabe WHERE role_id=?", Integer.class, role));
        assertEquals(upgraded, stars.upgrade(token, command));
    }

    /** 主阵六名十二星加一名十三星助战，逐次真升星跨越 86、88、91 三道峰值门槛。 */
    @Test
    void opensFinalThreeNodesByUpgradingSixDeployedHeroes() {
        level(130);
        jdbc.update("UPDATE game_role SET assistance_unlocked=TRUE WHERE id=?", role);
        var templates = List.of(10105007, 10105008, 10105009, 10105013, 10105014, 10105015);
        var positions = java.util.stream.IntStream.rangeClosed(1, 8)
                .filter(p -> formationRules.position(1, p).open()).toArray();
        assertEquals(6, positions.length);
        var slots = new java.util.ArrayList<Lineup.Slot>();
        for (int i = 0; i < templates.size(); i++) {
            slots.add(new Lineup.Slot(positions[i], hero(templates.get(i), 12)));
        }
        slots.add(new Lineup.Slot(9, hero(10205008, 13)));
        save(slots);
        assertEquals(85, service.status(token).maxStar());
        open();
        give(908002, 120);
        give(908003, 30);
        give(900102, 150000);
        give(901903, 240);
        give(901809, 6);
        for (int i = 1; i <= 27; i++) {
            int skill = switch (i) {
                case 6, 21 -> 5;
                case 9, 24 -> 10;
                case 3, 12, 15, 18, 27 -> 15;
                default -> 0;
            };
            service.light(token, id(), i, skill);
        }
        for (int i = 0; i < templates.size(); i++) {
            assertFalse(service.status(token).canLight());
            var command = new HeroStarService.Request(id(), slots.get(i).heroId(), 12, List.of(
                    new HeroStarService.Materials(0, List.of(hero(templates.get(i), 6)), false),
                    new HeroStarService.Materials(1, List.of(), true)));
            assertEquals(13, stars.upgrade(token, command).toStar());
            int peak = 86 + i;
            assertEquals(peak, jdbc.queryForObject("SELECT max_star FROM game_hero_astrolabe WHERE role_id=?",
                    Integer.class, role));
            int node = switch (peak) {
                case 86 -> 28;
                case 88 -> 29;
                case 91 -> 30;
                default -> 0;
            };
            assertEquals(node > 0, service.status(token).canLight());
            if (node > 0) {
                assertEquals(node, service.light(token, id(), node, node == 30 ? 15 : 0).state().litNodes().size());
            }
        }
        assertFalse(service.status(token).canLight());
    }

    @Test
    void fullBoardDebitsBothPagesAndResetFreezesExactlyOneRefund() {
        reject("MATERIAL_INSUFFICIENT", () -> service.drawElement(token, id()));
        open();
        give(908004, 20);
        jdbc.update("UPDATE game_hero_astrolabe SET max_star=91 WHERE role_id=?", role);
        reject("RESET_UNAVAILABLE", () -> service.reset(token, id()));
        reject("NODE_ORDER", () -> service.light(token, id(), 2, 0));
        reject("SKILL_INVALID", () -> service.light(token, id(), 1, 11));
        var one = service.light(token, id(), 1, 0);
        assertTrue(one.state().canLight());
        reject("NODE_ORDER", () -> service.light(token, id(), 1, 0));
        assertFalse(service.light(token, id(), 2, 0).state().canLight());
        reject("SKILL_INVALID", () -> service.light(token, id(), 3, 1));
        reject("MATERIAL_INSUFFICIENT", () -> service.light(token, id(), 3, 11));
        give(908002, 120);
        give(908003, 30);
        assertTrue(service.status(token).canLight());
        String key = id();
        var third = service.light(token, key, 3, 15);
        reject("REQUEST_CONFLICT", () -> service.light(token, key, 3, 11));
        var context = new GameSocketContext(token, role, "local-1", id(), id(), null);
        var changed = mapper.createObjectNode().put("requestId", key).put("nodeIndex", 3).put("skillId", -1);
        reject("REQUEST_CONFLICT", () -> handler.handle(context, "astrolabe.light", changed));
        changed.put("requestId", id());
        reject("REQUEST_INVALID", () -> handler.handle(context, "astrolabe.light", changed));
        reject("REQUEST_CONFLICT", () -> service.light(token, key, 4, 15));
        reject("REQUEST_CONFLICT", () -> service.reset(token, key));
        for (int i = 4; i <= 30; i++) {
            int skill = switch (i) {
                case 6, 21 -> 5;
                case 9, 24 -> 10;
                case 12, 15, 18, 27, 30 -> 15;
                default -> 0;
            };
            var receipt = service.light(token, id(), i, skill);
            assertEquals(i < 30, receipt.state().canLight());
            assertEquals(i, receipt.state().litNodes().size());
            if (i == 15 || i == 16) {
                assertEquals(80, amount(908002));
                assertEquals(20, amount(908003));
            }
        }
        assertEquals(0, amount(908002) + amount(908003));
        long revision = roles.revision(role);
        events.clear();
        var reset = service.reset(token, id());
        assertEquals(revision + 1, reset.assetRevision());
        assertEquals(List.of(1, 2, 3, 4, 5), reset.state().activeElements());
        assertTrue(reset.state().active() && reset.state().canLight());
        assertEquals(91, reset.state().maxStar());
        assertTrue(reset.state().litNodes().isEmpty());
        assertEquals(2, reset.actual().items().size());
        assertEquals(120, amount(908002));
        assertEquals(30, amount(908003));
        assertEquals(0, amount(908004));
        assertEquals(reset, service.reset(token, reset.requestId()));
        assertEquals(third, service.light(token, key, 3, 15));
        assertEquals(1, events.stream(AssetSyncService.Changed.class).count());
        var notices = events.stream(RewardFeedbackService.Committed.class).toList();
        assertEquals(1, notices.size());
        assertEquals(RewardFeedbackService.Mode.POPUP, notices.getFirst().notice().mode());
        assertEquals(reset.receiptId(), notices.getFirst().notice().receiptId());
        assertEquals(revision + 1, roles.revision(role));
    }

    /** 强制事务失败，证明随同扣料、版本、回执与提交后推送一起回滚。 */
    @Test
    void rollbackDigestAndFreeOnlyReset() {
        give(908001, 50);
        events.clear();
        long before = roles.revision(role);
        String key = id();
        tx.executeWithoutResult(status -> {
            service.drawElement(token, key);
            status.setRollbackOnly();
        });
        assertEquals(before, roles.revision(role));
        assertEquals(50, amount(908001));
        assertTrue(service.status(token).activeElements().isEmpty());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        var first = service.drawElement(token, key);
        jdbc.update("UPDATE game_hero_astrolabe_receipt SET payload_hash=? WHERE receipt_id=?",
                "0".repeat(64), first.receiptId());
        assertThrows(IllegalStateException.class, () -> service.drawElement(token, key));
        assertEquals(40, amount(908001));
        for (int i = 1; i < 5; i++) {
            service.drawElement(token, id());
        }
        service.activate(token, id());
        jdbc.update("UPDATE game_hero_astrolabe SET max_star=25 WHERE role_id=?", role);
        service.light(token, id(), 1, 0);
        reject("MATERIAL_INSUFFICIENT", () -> service.reset(token, id()));
        assertEquals(1, service.status(token).litNodes().size());
        give(908004, 20);
        events.clear();
        assertTrue(service.reset(token, id()).actual().items().isEmpty());
        assertEquals(0, amount(908004));
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
    }

    @Test
    void choiceBoxesReallyDebitAndGrantAstrolabeStones() {
        exchange(905215, 71, 908002, 2);
        exchange(905312, 143, 908003, 5);
        exchange(905312, 144, 908002, 5);
        exchange(905323, 167, 908002, 3);
        exchange(905323, 168, 908003, 1);
        assertEquals(10, amount(908002));
        assertEquals(6, amount(908003));
    }

    private void exchange(int box, int row, int stone, int quantity) {
        give(box, 1);
        long initial = amount(stone);
        var command = new BagChoiceService.Request(box, 1, row, id());
        var receipt = boxes.redeem(token, command);
        assertEquals(receipt, boxes.redeem(token, command));
        assertEquals(0, amount(box));
        assertEquals(initial + quantity, amount(stone));
    }

    private void open() {
        give(908001, 50);
        for (int i = 0; i < 5; i++) {
            assertEquals(i + 1, service.drawElement(token, id()).state().activeElements().size());
        }
        service.activate(token, id());
    }

    private void level(int level) {
        jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, role);
    }

    private void save(List<Lineup.Slot> slots) {
        var version = jdbc.queryForObject("SELECT lineup_version FROM game_role WHERE id=?", Long.class, role);
        formations.save(token, new MainFormationCommandService.Save(id(), version, 1, slots));
    }

    private String hero(int template, int star) {
        String instance = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,?,1,?)",
                instance, role, template, star);
        return instance;
    }

    private void place(int position, String instance) {
        jdbc.update("INSERT INTO game_lineup_slot(role_id, position, hero_id) VALUES (?, ?, ?)", role, position, instance);
    }

    private void give(int item, int quantity) {
        tx.executeWithoutResult(status -> {
            roles.lock(role);
            inventory.credit(role, item, quantity);
        });
    }

    private long amount(int item) {
        return inventory.find(role, item).map(InventoryService.Item::quantity).orElse(0L);
    }

    private static void reject(String code, Executable action) {
        assertEquals("ASTROLABE_" + code, assertThrows(ResponseStatusException.class, action).getReason());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
