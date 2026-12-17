/**
 * 独立 H2 中联验祈愿、召唤、合成与资产版本。锁定游戏秒，不靠 sleep 猜到期边界。
 */
package com.funsgamex.mxzg.hero;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.doReturn;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroSummonRules.Pool;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.SessionSnapshotService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:prayer;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=5000",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
class HeroPrayerServiceTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private HeroPrayerService prayer;
    @Autowired private HeroSummonService summons;
    @Autowired private HeroFragmentCombineService fragments;
    @Autowired private RoleRepository roles;
    @Autowired private SessionSnapshotService snapshots;
    @Autowired private InventoryService inventory;
    @Autowired private JdbcTemplate jdbc;
    @MockitoSpyBean private GameClock clock;

    private record Player(String role, String token) {}

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private Player player(int points) {
        var result = login.login("prayer_" + id().substring(0, 12));
        var p = new Player(result.role().id(), "Bearer " + result.session().accessToken());
        if (points > 0) {
            stock(p, 900303, points);
        }
        return p;
    }

    private void stock(Player p, int item, int count) {
        jdbc.update("INSERT INTO game_inventory(role_id,item_id,quantity,instance_id) VALUES (?,?,?,?)",
                p.role(), item, count, id());
    }

    private void ends(Player p, long end) {
        jdbc.update("INSERT INTO game_hero_prayer(role_id,ends_at_seconds,source_order_id,updated_at) VALUES(?,?,?,?)",
                p.role(), end, id(), clock.millis());
    }

    private void at(long seconds) {
        doReturn(Instant.ofEpochSecond(seconds)).when(clock).instant();
    }

    private void reject(String code, Executable action) {
        assertEquals(code, assertThrows(ResponseStatusException.class, action).getReason());
    }

    private HeroPrayerService.Status status(Player p) {
        return prayer.status(p.token(), p.role());
    }

    private HeroSummonService.DrawReceipt advanced(Player p, int count) {
        return summons.draw(p.token(), id(), Pool.ADVANCED, count, 0);
    }

    @Test
    void noPurchaseCapsTenAndSingleWithoutCreatingSlot() {
        var p = player(29);
        stock(p, 900202, 10);
        var info = status(p);
        assertEquals(new HeroPrayerService.Status(p.role(), info.serverTimeSeconds(), false, 0, 29, 30, 30,
                "hero_prayer_30d", 3000, "CNY", false), info);
        assertEquals(0L, advanced(p, 10).state().prayerEndsAtSeconds());
        assertEquals(30, status(p).points());
        advanced(p, 1);
        assertEquals(30, status(p).points());
        reject("HERO_PRAYER_INACTIVE", () -> prayer.draw(p.token(), p.role(), id(), 2));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_hero_prayer WHERE role_id=?",
                Integer.class, p.role()));
    }

    @Test
    void expirySecondIncludedThenStopGrowingWithoutClampingExistingBalance() {
        var p = player(25);
        stock(p, 900202, 30);
        long end = clock.epochSeconds() + 60;
        ends(p, end);
        at(end - 1);
        advanced(p, 10);
        assertEquals(35, status(p).points());
        at(end);
        assertEquals(end, advanced(p, 10).state().prayerEndsAtSeconds());
        assertTrue(status(p).active());
        assertEquals(45, status(p).points());
        assertEquals(end, snapshots.snapshot(p.token()).heroSummon().prayerEndsAtSeconds());
        at(end + 1);
        assertFalse(status(p).active());
        assertEquals(0, status(p).endsAtSeconds());
        assertEquals(0L, advanced(p, 10).state().prayerEndsAtSeconds());
        assertEquals(0L, snapshots.snapshot(p.token()).heroSummon().prayerEndsAtSeconds());
        assertEquals(45, status(p).points());
        reject("HERO_PRAYER_INACTIVE", () -> prayer.draw(p.token(), p.role(), id(), 1));
        assertEquals(45, status(p).points());
    }

    @Test
    void expiryReplayKeepsOriginalFragmentsAndCombinesExactlyOneHero() {
        var p = player(29);
        long end = clock.epochSeconds() + 60;
        ends(p, end);
        at(end);
        String request = id();
        reject("HERO_PRAYER_POINTS_NOT_ENOUGH", () -> prayer.draw(p.token(), p.role(), request, 1));
        advanced(p, 1);
        assertEquals(30, status(p).points());
        long before = roles.revision(p.role());
        var receipt = prayer.draw(p.token(), p.role(), request, 1);
        assertEquals(before + 1, receipt.assetRevision());
        assertEquals(end, receipt.state().prayerEndsAtSeconds());
        assertEquals(0, status(p).points());
        assertTrue(receipt.actual().heroes().isEmpty());
        assertEquals(1, receipt.actual().items().size());
        var item = receipt.actual().items().getFirst();
        assertEquals(50, item.credited());
        assertEquals(50, inventory.find(p.role(), item.itemId()).orElseThrow().quantity());
        at(end + 1);
        assertEquals(receipt, prayer.draw(p.token(), p.role(), request, 1));
        reject("IDEMPOTENCY_CONFLICT", () -> prayer.draw(p.token(), p.role(), request, 2));
        reject("IDEMPOTENCY_CONFLICT", () -> prayer.draw(p.token(), p.role(), request, 0));
        assertEquals(before + 1, roles.revision(p.role()));
        var made = fragments.combine(p.token(), new HeroFragmentCombineService.Request(id(), item.itemId(), 1));
        assertEquals(50, made.costQuantity());
        assertEquals(5, made.actual().heroes().getFirst().star());
        assertEquals(item.itemId() - 10_000_000, made.actual().heroes().getFirst().templateId());
        assertEquals(receipt, prayer.draw(p.token(), p.role(), request, 1));
        assertEquals(0L, inventory.find(p.role(), item.itemId()).map(InventoryService.Item::quantity).orElse(0L));
    }

    @Test
    void rejectsWrongRoleInvalidElementAndDamagedReceipt() {
        var p = player(60);
        var other = player(30);
        ends(p, clock.epochSeconds() + 3600);
        reject("UNAUTHENTICATED", () -> prayer.status(other.token(), p.role()));
        reject("UNAUTHENTICATED", () -> prayer.draw(other.token(), p.role(), id(), 1));
        reject("INVALID_MESSAGE", () -> prayer.draw(p.token(), p.role(), "bad", 2));
        for (int element : List.of(0, 4, 5)) {
            reject("INVALID_MESSAGE", () -> prayer.draw(p.token(), p.role(), id(), element));
        }
        assertEquals(60, status(p).points());
        var receipt = prayer.draw(p.token(), p.role(), id(), 3);
        reject("UNAUTHENTICATED", () -> prayer.draw(other.token(), p.role(), receipt.requestId(), 3));
        jdbc.update("UPDATE game_hero_prayer_receipt SET payload_hash=? WHERE role_id=?", "0".repeat(64), p.role());
        assertThrows(IllegalStateException.class, () -> prayer.draw(p.token(), p.role(), receipt.requestId(), 3));
        assertEquals(receipt.assetRevision(), roles.revision(p.role()));
        assertEquals(30, status(p).points());
    }

    @Test
    void twoWritersCanOnlySpendTheSameThirtyPointsOnce() throws Exception {
        var p = player(30);
        ends(p, clock.epochSeconds() + 3600);
        long before = roles.revision(p.role());
        var barrier = new CyclicBarrier(2);
        Callable<String> draw = () -> {
            barrier.await(5, TimeUnit.SECONDS);
            try {
                prayer.draw(p.token(), p.role(), id(), 2);
                return "OK";
            } catch (ResponseStatusException e) {
                return e.getReason();
            }
        };
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(draw);
            var b = pool.submit(draw);
            assertEquals(List.of("HERO_PRAYER_POINTS_NOT_ENOUGH", "OK"),
                    List.of(a.get(10, TimeUnit.SECONDS), b.get(10, TimeUnit.SECONDS)).stream().sorted().toList());
        }
        assertEquals(before + 1, roles.revision(p.role()));
        assertEquals(0, status(p).points());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM game_hero_prayer_receipt WHERE role_id=?",
                Integer.class, p.role()));
    }

    @Test
    void receiptWriteFailureRollsBackPointsFragmentsAndRevision() {
        var p = player(30);
        ends(p, clock.epochSeconds() + 3600);
        String request = id();
        long before = roles.revision(p.role());
        jdbc.execute("ALTER TABLE game_hero_prayer_receipt ADD CONSTRAINT ck_prayer_test CHECK (request_id <> '"
                + request + "')");
        try {
            assertThrows(DataIntegrityViolationException.class, () -> prayer.draw(p.token(), p.role(), request, 3));
        } finally {
            jdbc.execute("ALTER TABLE game_hero_prayer_receipt DROP CONSTRAINT ck_prayer_test");
        }
        assertEquals(30, status(p).points());
        assertEquals(before, roles.revision(p.role()));
        assertTrue(inventory.list(p.role()).stream().noneMatch(item -> item.itemId() >= 20_000_000));
        assertEquals(before + 1, prayer.draw(p.token(), p.role(), request, 3).assetRevision());
    }
}
