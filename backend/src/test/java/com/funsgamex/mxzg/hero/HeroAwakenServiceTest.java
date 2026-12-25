/** V131 隔离库。覆盖觉醒首免竞争、规范化回执、战斗输入快照、黑市实购和升星消耗。 */
package com.funsgamex.mxzg.hero;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.blackmarket.BlackMarketService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.video.HeroShareSnapshot;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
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
        "spring.datasource.url=jdbc:h2:mem:hero_awaken;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
@RecordApplicationEvents
class HeroAwakenServiceTest {
    @Autowired DevelopmentLoginService login;
    @Autowired HeroAwakenService service;
    @Autowired HeroAwakenSocketHandler handler;
    @Autowired HeroStarService stars;
    @Autowired BlackMarketService market;
    @Autowired HeroRepository heroes;
    @Autowired HeroBattleInputService battles;
    @Autowired HeroShareSnapshot shares;
    @Autowired HeroMainPowerService powers;
    @Autowired InventoryService inventory;
    @Autowired RoleRepository roles;
    @Autowired JdbcTemplate jdbc;
    @Autowired ApplicationEvents events;
    @Autowired TransactionTemplate tx;
    private String token;
    private String role;
    private String hero;

    @BeforeEach
    void enter() {
        var entry = login.login("awaken_" + id().substring(0, 12), "local-1");
        token = "Bearer " + entry.session().accessToken();
        role = entry.role().id();
        jdbc.update("UPDATE game_role SET role_level=130, diamonds=10000 WHERE id=?", role);
        hero = add(10105008, 14);
        jdbc.update("INSERT INTO game_lineup_slot(role_id, position, hero_id) VALUES (?, 2, ?)", role, hero);
        events.clear();
    }

    /** 发出零号下标、显式零价与逆序选项，回执确认排序；按需导出脱敏帧供 TS 互通。 */
    @Test
    void wire() throws Exception {
        String request = id();
        String connection = id();
        String name = "hero.awaken.select";
        var bytes = GameProtocolCodec.encode(Map.of("version", 1, "kind", "request", "name", name,
                "id", request, "connectionId", connection, "body", Map.of("requestId", id(), "heroId", hero,
                        "baseIndex", 0, "specialIndices", List.of(5, 2), "expectedCostDiamonds", 0)));
        var context = new GameSocketContext(token, role, "local-1", connection, request, null);
        var receipt = handler.handle(context, name, GameProtocolCodec.decode(bytes).path("body"));
        var response = GameProtocolCodec.encode(Map.of("version", 1, "kind", "response", "name", name,
                "id", request, "connectionId", connection, "ok", true, "body", receipt));
        assertEquals(401, Frame.parseFrom(bytes).getPayloadCase().getNumber());
        assertTrue(Frame.parseFrom(bytes).getHeroAwakenSelectRequest().hasExpectedCostDiamonds());
        assertEquals(402, Frame.parseFrom(response).getPayloadCase().getNumber());
        var saved = Frame.parseFrom(response).getHeroAwakenSelectReceipt();
        assertEquals(role, saved.getRoleId());
        assertEquals(0, saved.getAwaken().getBaseIndex());
        assertEquals(List.of(2, 5), saved.getAwaken().getSpecialIndicesList());
        String path = System.getenv("MXZG_HERO_AWAKEN_FRAMES");
        if (path != null) {
            var root = Files.createDirectories(Path.of(path));
            Files.write(root.resolve(name + "-request.pb"), bytes);
            Files.write(root.resolve(name + "-response.pb"), response);
        }
    }

    @Test
    void onlyOwnerAndEligibleHeroCanSelect() {
        var another = login.login("awaken_" + id().substring(0, 12), "local-1");
        var pair = List.of(2, 5);
        reject("HERO_NOT_FOUND", () -> service.select("Bearer " + another.session().accessToken(),
                id(), hero, 0, pair, 0L));
        var low = add(10105008, 13);
        reject("HERO_AWAKEN_LOCKED", () -> service.select(token, id(), low, 0, pair, 0L));
        long before = roles.revision(role);
        for (int base : List.of(-1, 4)) {
            reject("HERO_AWAKEN_INVALID", () -> service.select(token, id(), hero, base, pair, null));
        }
        for (var bad : List.of(List.<Integer>of(), List.of(1), List.of(1, 2, 3), List.of(4, 4),
                List.of(-1, 0), List.of(0, 10))) {
            reject("HERO_AWAKEN_INVALID", () -> service.select(token, id(), hero, 0, bad, 0L));
        }
        reject("HERO_AWAKEN_COST_CHANGED", () -> service.select(token, id(), hero, 0, pair, 1000L));
        assertEquals(before, roles.revision(role));
        assertNull(heroes.find(role, hero).orElseThrow().awaken());
        assertEquals(10000, diamonds());
    }

    @Test
    void quotesReplayAndRollback() {
        String request = id();
        var pair = List.of(2, 5);
        long revision = roles.revision(role);
        var first = service.select(token, request, hero, 0, List.of(5, 2), 0L);
        assertEquals(pair, first.awaken().specialIndices());
        assertEquals(0, first.costDiamonds());
        assertEquals(revision + 1, first.assetRevision());
        assertEquals(first, service.select(token, request, hero, 0, pair, 0L));
        reject("IDEMPOTENCY_CONFLICT", () -> service.select(token, request, hero, 0, pair, null));
        reject("IDEMPOTENCY_CONFLICT", () -> service.select(token, request, hero, 1, pair, 0L));
        reject("HERO_AWAKEN_UNCHANGED", () -> service.select(token, id(), hero, 0, pair, 1000L));
        reject("HERO_AWAKEN_COST_CHANGED", () -> service.select(token, id(), hero, 1, pair, 0L));
        var second = service.select(token, id(), hero, 1, pair, 1000L);
        assertEquals(1000, second.costDiamonds());
        assertEquals(9000, diamonds());
        assertEquals(first, service.select(token, request, hero, 0, pair, 0L));
        assertEquals(second, service.select(token, second.requestId(), hero, 1, List.of(5, 2), 1000L));
        assertEquals(2, events.stream(AssetSyncService.Changed.class).count());
        jdbc.update("UPDATE game_role SET diamonds=999 WHERE id=?", role);
        reject("INSUFFICIENT_DIAMONDS", () -> service.select(token, id(), hero, 3, pair, null));
        assertEquals(999, diamonds());
        assertEquals(second.awaken(), heroes.find(role, hero).orElseThrow().awaken());
        assertEquals(revision + 2, roles.revision(role));
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM game_hero_awaken_request WHERE role_id=?", Integer.class, role));
        jdbc.update("DELETE FROM game_lineup_slot WHERE role_id=?", role);
        jdbc.update("DELETE FROM game_hero WHERE id=?", hero);
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_hero_awaken WHERE role_id=?", Integer.class, role));
        assertEquals(first, service.select(token, request, hero, 0, pair, 0L));
    }

    @Test
    void concurrentFirstQuotesCannotDoubleSpend() throws Exception {
        var barrier = new CyclicBarrier(2);
        long revision = roles.revision(role);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var attempts = List.of(0, 1).stream().map(base -> pool.submit(() -> {
                barrier.await();
                try {
                    return "cost=" + service.select(token, id(), hero, base, List.of(1, 5), 0L).costDiamonds();
                } catch (ResponseStatusException failure) {
                    return failure.getReason();
                }
            })).toList();
            var results = List.of(attempts.getFirst().get(), attempts.getLast().get());
            assertTrue(results.containsAll(List.of("cost=0", "HERO_AWAKEN_COST_CHANGED")), results.toString());
        }
        assertEquals(revision + 1, roles.revision(role));
        assertEquals(10000, diamonds());
    }

    /** 用未觉醒快照作对照，逐项排除重复注入。实时输入与先前的分享、战斗快照互不影响。 */
    @Test
    void panelOpeningAndFrozenShare() {
        var baseline = heroes.find(role, hero).orElseThrow();
        var initial = unit();
        int[] basic = {102, 201, 202, 204};
        int[] extra = {207, 222, 203, 226, 219, 205, 208, 212, 227, 291};
        for (int i = 0; i < 5; i++) {
            int base = i % 4;
            var choice = service.select(token, id(), hero, base, List.of(i * 2, i * 2 + 1), null);
            var profile = heroes.find(role, hero).orElseThrow();
            assertEquals(choice.awaken(), profile.awaken());
            assertTrue(profile.panelStats().includedSources().contains("awakening"));
            assertFalse(profile.panelStats().pendingSources().contains("awakening"));
            assertFalse(battles.current(token).pending().contains("soul_runes_awakening"));
            var live = unit();
            for (int j = 0; j < basic.length; j++) {
                assertDelta(baseline, profile, initial, live, basic[j], j == base ? 1500 : 0);
            }
            for (int j = 0; j < extra.length; j++) {
                int rate = j == 3 || j == 6 || j == 8 ? 1000 : 500;
                assertDelta(baseline, profile, initial, live, extra[j], j / 2 == i ? rate : 0);
            }
            var values = profile.panelStats().values();
            var old = baseline.panelStats().values();
            assertTrue(switch (base) {
                case 0 -> values.hp() > old.hp() && live.opening().hp() > initial.opening().hp();
                case 1 -> values.atk() > old.atk() && live.opening().attack() > initial.opening().attack();
                case 2 -> values.def() > old.def() && live.opening().defense() > initial.opening().defense();
                default -> values.spd() > old.spd() && live.opening().speed() > initial.opening().speed();
            });
            assertEquals(powers.readCurrentForRole(role),
                    jdbc.queryForObject("SELECT current_main_power FROM game_role WHERE id=?", Integer.class, role));
        }
        var frozen = shares.freeze(role, hero);
        var old = unit();
        service.select(token, id(), hero, 1, List.of(3, 6), 1000L);
        assertEquals(List.of(8, 9), frozen.hero().awaken().specialIndices());
        assertEquals(frozen.hero().awaken(), old.hero().awaken());
        assertNotEquals(frozen.hero().awaken(), shares.freeze(role, hero).hero().awaken());
        assertEquals(500L, old.attributes().get(291) - unit().attributes().getOrDefault(291, 0L));
    }

    private static void assertDelta(HeroProfile before, HeroProfile after, HeroBattleInputService.Unit initial,
                                    HeroBattleInputService.Unit live, int attribute, long amount) {
        assertEquals(amount, after.panelStats().rawAttributes().getOrDefault(attribute, 0L)
                - before.panelStats().rawAttributes().getOrDefault(attribute, 0L), "panel " + attribute);
        assertEquals(amount, live.attributes().getOrDefault(attribute, 0L)
                - initial.attributes().getOrDefault(attribute, 0L), "battle " + attribute);
    }

    private HeroBattleInputService.Unit unit() {
        return battles.current(token).units().stream().filter(u -> u.hero().id().equals(hero)).findFirst().orElseThrow();
    }

    @Test
    void consumePurchasedStallInventoryForBothUpgrades() {
        String target = add(10105008, 12);
        add(10105008, 13);
        tx.executeWithoutResult(status -> {
            roles.lock(role);
            inventory.credit(role, 901903, 30);
            inventory.credit(role, 902054, 5);
            inventory.credit(role, 900102, 55000);
            inventory.credit(role, 901809, 1);
        });
        var stall = market.list(token, 100800);
        market.buy(token, id(), 100800, stall.shelfVersion(), 16, 10);
        market.buy(token, id(), 100800, stall.shelfVersion(), 17, 5);
        for (int star : List.of(12, 13)) {
            var receipt = stars.upgrade(token, new HeroStarService.Request(id(), target, star, List.of(
                    new HeroStarService.Materials(0, List.of(add(10105008, 6)), false),
                    new HeroStarService.Materials(1, star == 12 ? List.of() : List.of(add(10205008, 10)), star == 12))));
            assertEquals(star + 1, receipt.toStar());
        }
        for (int item : List.of(900102, 901903, 902054, 901809)) {
            assertEquals(0, inventory.find(role, item).map(InventoryService.Item::quantity).orElse(0L), "consumed " + item);
        }
        assertEquals(0, service.select(token, id(), target, 0, List.of(2, 5), 0L).costDiamonds());
    }

    private String add(int template, int star) {
        var instance = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,?,1,?)",
                instance, role, template, star);
        return instance;
    }

    private long diamonds() {
        return roles.findById(role).orElseThrow().diamonds();
    }

    private static void reject(String code, Executable operation) {
        assertEquals(code, assertThrows(ResponseStatusException.class, operation).getReason());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
