/** V132 隔离库实测。以可控上海时钟验证跨日、等秒到期、结转及十种冻结回执。 */
package com.funsgamex.mxzg.dragon;

import static com.funsgamex.mxzg.dragon.DragonCommand.*;
import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:dragon;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
class DragonServiceTest {
    @Autowired DevelopmentLoginService login;
    @Autowired DragonService service;
    @Autowired DragonRepository dragons;
    @Autowired InventoryService inventory;
    @Autowired RoleRepository roles;
    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean GameClock clock;
    @Autowired JdbcTemplate jdbc;
    @Autowired TransactionTemplate tx;
    String token;
    String role;
    long start;

    @BeforeEach
    void enter() {
        var entry = login.login("dragon_" + id().substring(0, 12), "local-1");
        token = "Bearer " + entry.session().accessToken();
        role = entry.role().id();
        start = clock.epochSeconds();
        at(start);
        jdbc.update("UPDATE game_role SET role_level=85, diamonds=10000,gold=100000000 WHERE id=?", role);
    }

    private void at(long seconds) {
        org.mockito.Mockito.doReturn(seconds).when(clock).epochSeconds();
    }

    @Test
    void shopAndMidnight() {
        for (int level : List.of(80, 84)) {
            jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, role);
            assertFalse(service.status(token).open());
            reject("DRAGON_LOCKED", () -> write(new Buy(1)));
            assertNull(dragons.battle(role));
            assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_dragon WHERE role_id=?", Integer.class, role));
        }
        jdbc.update("UPDATE game_role SET role_level=85 WHERE id=?", role);
        var state = service.status(token);
        assertTrue(state.open());
        assertEquals(1, state.levelIndex());
        assertEquals(1, state.roomLevel());
        assertEquals(1, state.relicUnlock());
        assertEquals(state.assetRevision(), service.status(token).assetRevision());
        assertNotNull(dragons.battle(role));
        at(state.shopResetAtSeconds() - 1);
        write(new Buy(1));
        var order = write(new Buy(11));
        assertEquals(12, order.state().shopPurchased());
        assertEquals(12, count(902021));
        assertEquals(78_400_000, roles.findById(role).orElseThrow().gold());
        for (int n : List.of(0, 1, 13, Integer.MAX_VALUE)) {
            reject("DRAGON_SHOP_LIMIT", () -> write(new Buy(n)));
        }
        at(state.shopResetAtSeconds());
        assertEquals(0, service.status(token).shopPurchased());
        assertEquals(order, service.write(token, order.requestId(), new Buy(11)));
        reject("IDEMPOTENCY_CONFLICT", () -> service.write(token, order.requestId(), new Buy(1)));
        assertEquals(12, write(new Buy(12)).state().shopPurchased());
        assertEquals(24, count(902021));
    }

    @Test
    void competingPurchases() throws Exception {
        String request = id();
        var barrier = new CyclicBarrier(2);
        Callable<DragonService.Receipt> race = () -> {
            barrier.await(10, TimeUnit.SECONDS);
            return service.write(token, request, new Buy(12));
        };
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(race);
            var b = pool.submit(race);
            assertEquals(a.get(), b.get());
        }
        assertEquals(12, count(902021));
    }

    @Test
    void expirySpeedAndDualPity() {
        write(new Buy(4));
        give(906108, 1);
        give(902011, 1);
        reject("DRAGON_PRIVILEGE_REQUIRED", () -> write(new Start(2, 902021)));
        gift(start + 1);
        var order = write(new Start(2, 902021));
        assertTrue(order.state().secondSlotActive());
        write(new Start(1, 902021));
        reject("DRAGON_NOT_READY", () -> write(new Finish()));
        at(start + 1);
        assertFalse(service.status(token).secondSlotActive());
        assertEquals(order, service.write(token, order.requestId(), new Start(2, 902021)));
        reject("DRAGON_ITEM_INSUFFICIENT", () -> write(new Speed(2, 902011, 7, false, 0)));
        reject("DRAGON_PRICE_CHANGED", () -> write(new Speed(2, 902011, 7, true, 140)));
        assertEquals(1, count(902011));
        var speed = write(new Speed(2, 902011, 7, true, 120));
        assertEquals(120, speed.costDiamonds());
        assertEquals(0, count(902011));
        give(902013, 1);
        write(new Speed(1, 902013, 1, false, 0));
        reject("DRAGON_SPEED_EXCESS", () -> write(new Speed(2, 902013, 1, true, 200)));
        assertEquals(9880, roles.findById(role).orElseThrow().diamonds());
        jdbc.update("UPDATE game_dragon SET pity_1=129 WHERE role_id=?", role);
        var result = write(new Finish());
        assertTrue(result.state().slots().isEmpty());
        assertEquals(List.of(1, 0, 0), result.state().pity());
        assertEquals(2, result.rewards().stream().mapToLong(r -> r.quantity()).sum());
        assertTrue(result.state().collection().stream().anyMatch(i -> DragonRules.relic(i).kind() <= 6));
        reject("DRAGON_PRIVILEGE_REQUIRED", () -> write(new Start(2, 902021)));
        reject("DRAGON_NOT_READY", () -> write(new Finish()));
    }

    @Test
    void roomCarryAndFiveStarOnly() {
        gift(start + 600);
        give(902022, 2);
        write(new Start(1, 902022));
        write(new Start(2, 902022));
        String four = hero(4);
        String six = hero(6);
        String locked = hero(5);
        String deployed = hero(5);
        jdbc.update("UPDATE game_hero SET is_locked=TRUE WHERE id=?", locked);
        jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,2,?)", role, deployed);
        for (var blocked : List.of(four, six, locked, deployed, id())) {
            reject("DRAGON_HERO_UNAVAILABLE", () -> write(new Room(1, List.of(blocked))));
        }
        String first = hero(5);
        at(start + 60);
        var upgraded = write(new Room(1, List.of(first)));
        assertEquals(12, upgraded.state().roomSpeed());
        assertEquals(2, upgraded.state().slots().size());
        for (var slot : upgraded.state().slots()) {
            assertEquals(600, slot.speedPoints());
            assertEquals(start + 60, slot.startedAtSeconds());
        }
        String second = hero(5);
        reject("DRAGON_RECHARGE_REQUIRED", () -> write(new Room(2, List.of(second, hero(5)))));
        for (int level = 2; level <= 5; level++) {
            int room = level;
            jdbc.update("UPDATE game_role SET total_recharge=? WHERE id=?", DragonRules.room(level).recharge(), role);
            reject("DRAGON_HERO_COUNT", () -> write(new Room(room, Collections.nCopies(room, second))));
            var ids = new ArrayList<String>();
            for (int n = 0; n < room; n++) {
                ids.add(hero(5));
            }
            assertEquals(room + 1, write(new Room(room, ids)).state().roomLevel());
        }
        reject("DRAGON_ROOM_INVALID", () -> write(new Room(6, List.of())));
        at(start + 60 + 99970);
        assertEquals(2, write(new Finish()).rewards().stream().mapToLong(v -> v.quantity()).sum());
    }

    @Test
    void levelSlotsBagWornAndDismantle() {
        service.status(token);
        give(902001, 1000000);
        give(902002, 5000);
        give(2011001, 8);
        give(2011002, 1);
        reject("DRAGON_RELIC_LOCKED", () -> write(new Equip(2, 2011002)));
        reject("DRAGON_LEVEL_INVALID", () -> write(new Level(10)));
        for (int index : List.of(10, 31, 62)) {
            jdbc.update("UPDATE game_dragon SET level_index=? WHERE role_id=?", index, role);
            long hearts = count(902002);
            var next = write(new Level(index)).state();
            assertEquals(index + 1, next.levelIndex());
            assertEquals(index == 10 ? 2 : index == 31 ? 3 : 4, next.relicUnlock());
            assertEquals(DragonRules.level(index).costs().get(902002).longValue(), hearts - count(902002));
        }
        long scales = count(902001);
        var bag = write(new Upgrade(0, 2011001));
        assertTrue(bag.state().collection().contains(2012001));
        assertEquals(1, count(2012001));
        assertEquals(6, count(2011001));
        assertEquals(scales - 10, count(902001));
        var equip = write(new Equip(1, 2011001));
        assertTrue(equip.state().power() > bag.state().power());
        reject("DRAGON_RELIC_DUPLICATE", () -> write(new Equip(3, 2012001)));
        reject("DRAGON_RELIC_DUPLICATE", () -> write(new Swap(List.of(2011001, 2012001, 0, 0))));
        reject("DRAGON_ITEM_INSUFFICIENT", () -> write(new Swap(List.of(2011002, 2011003, 0, 0))));
        assertEquals(1, count(2011002));
        write(new Swap(List.of(0, 2011002, 2011001, 0)));
        assertEquals(5, count(2011001));
        assertEquals(0, count(2011002));
        reject("DRAGON_RELIC_CHANGED", () -> write(new Upgrade(3, 2011002)));
        var worn = write(new Upgrade(3, 2011001));
        assertEquals(2012001, worn.state().relicIds().get(2));
        assertEquals(4, count(2011001));
        write(new Upgrade(3, 2012001));
        assertTrue(service.status(token).collection().contains(2013001));
        write(new Equip(3, 0));
        assertEquals(1, count(2013001));
        for (long invalid : List.of(0L, 9_007_199_254_740_991L)) {
            reject("DRAGON_COUNT_INVALID", () -> write(new Dismantle(2013001, invalid)));
        }
        reject("DRAGON_ITEM_INSUFFICIENT", () -> write(new Dismantle(2013001, 2)));
        long before = count(902001);
        write(new Dismantle(2013001, 1));
        assertEquals(before + 300, count(902001));
        jdbc.update("UPDATE game_dragon SET level_index=217 WHERE role_id=?", role);
        reject("DRAGON_LEVEL_INVALID", () -> write(new Level(217)));
    }

    /** 不依赖概率或固定随机种子，强制命中每个有效票区间的第一张票。 */
    @Test
    void pityBoundaries() {
        for (int tier : List.of(1, 2, 3)) {
            int min = List.of(50, 17, 3).get(tier - 1);
            int max = List.of(130, 40, 10).get(tier - 1);
            for (int n : List.of(min - 1, min, max - 1, max)) {
                int offset = 0;
                for (var line : DragonRules.chances(tier)) {
                    if (line.min() > n) {
                        continue;
                    }
                    int ticket = offset;
                    var result = DragonIdentify.draw(tier, n, new Random() {
                        public int nextInt(int bound) { return ticket; }
                    });
                    if (n == max) {
                        assertEquals(max, result.max());
                    } else {
                        assertEquals(line, result);
                    }
                    offset += line.weight();
                }
            }
        }
    }

    /** 每次成功都立即做原参重放与异操作冲突，检查回执及资产版本只提交一次。 */
    private DragonService.Receipt write(DragonCommand command) {
        long version = roles.revision(role);
        var result = service.write(token, id(), command);
        assertEquals(version + 1, result.assetRevision());
        assertEquals(result, service.write(token, result.requestId(), command));
        reject("IDEMPOTENCY_CONFLICT", () -> service.write(token, result.requestId(),
                command instanceof Finish ? new Buy(1) : new Finish()));
        assertEquals(result.assetRevision(), roles.revision(role));
        return result;
    }

    private void gift(long end) {
        jdbc.update("INSERT INTO game_privilege_gift VALUES (?,?,100900,?,?,1,1)", id(), role, start, end);
    }

    private String hero(int star) {
        String hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10105008,1,?)", hero, role, star);
        return hero;
    }

    private void give(int item, long count) {
        tx.executeWithoutResult(status -> inventory.credit(role, item, count));
    }

    private long count(int item) {
        return inventory.find(role, item).map(i -> i.quantity()).orElse(0L);
    }

    private static void reject(String code, Executable action) {
        assertEquals(code, assertThrows(ResponseStatusException.class, action).getReason());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
