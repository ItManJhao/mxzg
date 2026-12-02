/**
 * 隔离 H2 的祭坛真实 WebSocket 验收，核对扣费、删除、任务进度和原回执重放。
 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.altar.AltarService;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.hero.GodEquipmentRules;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.vip.VipService;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.Random;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:altar_socket;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class AltarSocketTest {
    private record Player(String role, String token) {}

    @LocalServerPort private int port;
    @Autowired private DevelopmentLoginService login;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private GameClock clock;
    @Autowired private RoleRepository roles;
    @Autowired private VipService vip;
    @Autowired private AltarService altar;
    @Autowired private PlatformTransactionManager transactions;
    @Autowired private GodEquipmentRepository godEquipment;
    @Autowired private GodEquipmentRules godRules;

    /** 等级、归属、各类硬锁与人数上限在事务写入前拒绝。 */
    @Test
    void rejectsLockedLevelAndProtectedOrInvalidHeroes() throws Exception {
        var player = player(19, 0);
        String main = hero(player, 10105010, 5);
        String defensive = hero(player, 10105010, 5);
        String busy = hero(player, 10105010, 5);
        String locked = hero(player, 10105010, 7);
        String available = hero(player, 10105010, 6);
        String foreign = hero(player(20, 0), 10105010, 5);
        jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,1,?)", player.role(), main);
        jdbc.update("INSERT INTO game_arena_defense(role_id,version,formation_id) VALUES (?,1,1)", player.role());
        jdbc.update("INSERT INTO game_arena_defense_slot(role_id,position,hero_id) VALUES (?,1,?)", player.role(), defensive);
        long now = clock.epochSeconds();
        jdbc.update("""
                INSERT INTO game_tavern_board(role_id,reset_at,refresh_count,refresh_history,daily_special_history)
                VALUES (?,?,0,'{}','{}')
                """, player.role(), now + 5000);
        String task = uuid();
        jdbc.update("""
                INSERT INTO game_tavern_dispatch(role_id,task_id,config_id,task_order,ends_at,hero_ids)
                VALUES (?,?,5,1,?,?)
                """, player.role(), task, now + 4000, "[\"" + busy + "\"]");
        jdbc.update("UPDATE game_hero SET is_locked=TRUE WHERE id=?", locked);
        try (var peer = new Peer(player)) {
            peer.expect("ALTAR_LOCKED", "altar.shop.list", Map.of());
            peer.expect("ALTAR_LOCKED", "altar.shop.buy", Map.of(
                    "requestId", uuid(), "shelfVersion", 1, "productId", 1, "count", 1));
            peer.expect("ALTAR_LOCKED", "altar.shop.refresh", refresh(1));
            peer.expect("ALTAR_LOCKED", "altar.sacrifice", sacrifice(List.of(available)));
            jdbc.update("UPDATE game_role SET role_level=29 WHERE id=?", player.role());
            peer.expect("ALTAR_LOCKED", "altar.reborn", reborn(locked));
            jdbc.update("UPDATE game_role SET role_level=30 WHERE id=?", player.role());

            var state = peer.success("altar.shop.list", Map.of());
            assertEquals(List.of(main, defensive, busy).stream().sorted().toList(),
                    state.path("blockedHeroIds").valueStream().map(JsonNode::asString).toList());
            long revision = roles.revision(player.role());
            for (String id : List.of(main, defensive, busy, locked)) {
                peer.expect("ALTAR_HERO_PROTECTED", "altar.sacrifice", sacrifice(List.of(available, id)));
                peer.expect("ALTAR_HERO_PROTECTED", "altar.reborn", reborn(id));
            }
            peer.expect("ALTAR_INVALID_HERO", "altar.sacrifice", sacrifice(List.of(available, available)));
            peer.expect("ALTAR_INVALID_HERO", "altar.sacrifice", sacrifice(List.of(foreign)));
            peer.expect("ALTAR_INVALID_HERO", "altar.sacrifice", sacrifice(
                    java.util.stream.IntStream.range(0, 11).mapToObj(ignored -> uuid()).toList()));
            peer.expect("ALTAR_REBORN_UNAVAILABLE", "altar.reborn", reborn(available));
            assertEquals(revision, roles.revision(player.role()));
            assertEquals(5, count("SELECT COUNT(*) FROM game_hero WHERE role_id=?", player.role()));
            assertEquals(0, count("SELECT COUNT(*) FROM game_altar_receipt WHERE role_id=?", player.role()));

            jdbc.update("UPDATE game_tavern_dispatch SET ends_at=? WHERE task_id=?", now - 1, task);
            assertEquals(1, peer.success("altar.sacrifice", sacrifice(List.of(busy))).path("sacrificedCount").asInt());
        }
        var lastPlayer = player(30, 0);
        String last = hero(lastPlayer, 10105010, 7);
        try (var peer = new Peer(lastPlayer)) {
            peer.expect("ALTAR_LAST_HERO", "altar.sacrifice", sacrifice(List.of(last)));
            peer.expect("ALTAR_LAST_HERO", "altar.reborn", reborn(last));
            assertEquals(1, count("SELECT COUNT(*) FROM game_hero WHERE role_id=?", lastPlayer.role()));
        }
    }

    /** 真实十人遣散、卸装和清槽只提交一次，成就与 VIP 契约读取相同的累计事实。 */
    @Test
    void sacrificesTenAndReplaysAfterReconnectWithQuestAndVipProgress() throws Exception {
        var player = player(30, 6);
        String role = player.role();
        var ids = new ArrayList<String>();
        for (int index = 0; index < 10; index++) {
            ids.add(hero(player, 10105010, 5));
        }
        String remaining = hero(player, 10105010, 5);
        String consumed = ids.getFirst();
        seedIndependentFormations(role, consumed, remaining);
        jdbc.update("""
                INSERT INTO game_equipment(id,role_id,hero_id,template_id,slot) VALUES (?,?,?,1001001,1)
                """, uuid(), role, consumed);
        jdbc.update("""
                INSERT INTO game_hero_jewel(id,role_id,hero_id,template_id,slot) VALUES (?,?,?,1011001,1)
                """, uuid(), role, consumed);
        String god = new TransactionTemplate(transactions).execute(status -> {
            var definition = godRules.require(1040101);
            String instance = godEquipment.create(role, definition,
                    godRules.rollModifiers(definition, new Random(1)));
            godEquipment.wear(role, instance, consumed);
            return instance;
        });
        String artifact = uuid();
        jdbc.update("""
                INSERT INTO game_hero_artifact(id,role_id,hero_id,template_id,slot) VALUES (?,?,?,908101,1)
                """, artifact, role, consumed);

        Map<String, Object> command = sacrifice(ids);
        JsonNode receipt;
        try (var peer = new Peer(player)) {
            assertEquals(0, vipTask(player).progress());
            assertEquals(0, findQuest(peer, 112200).path("current").asInt());
            long revision = roles.revision(role);
            receipt = peer.success("altar.sacrifice", command);
            assertEquals(10, receipt.path("sacrificedCount").asInt());
            assertEquals(revision + 1, receipt.path("assetRevision").asLong());
            assertEquals(2500, granted(receipt, 900801));
            assertEquals(3000, granted(receipt, 900102));
            assertEquals(30000, granted(receipt, 900101));
            assertEquals(0, granted(receipt, 1001001));
            assertEquals(1, quantity(role, 1001001));
            assertEquals(1, quantity(role, 1011001));
            assertNull(jdbc.queryForObject("SELECT hero_id FROM game_god_equipment WHERE id=?", String.class, god));
            assertNull(jdbc.queryForObject("SELECT hero_id FROM game_hero_artifact WHERE id=?", String.class, artifact));
            assertEquals(remaining, jdbc.queryForObject("SELECT id FROM game_hero WHERE role_id=?", String.class, role));
            assertIndependentFormations(role, consumed, remaining);
            assertEquals(10, count("""
                    SELECT amount FROM game_quest_counter
                    WHERE role_id=? AND period_end_seconds=0 AND metric='SACRIFICE' AND condition_value=0
                    """, role));
            assertEquals(1, count("SELECT COUNT(*) FROM game_quest_achievement WHERE role_id=? AND quest_id=112200", role));
            assertEquals(10, findQuest(peer, 112200).path("current").asInt());
            assertEquals("main_altar", findQuest(peer, 112200).path("destination").asString());
            assertEquals(10, vipTask(player).progress());
            assertEquals(50, vip.claim("Bearer " + player.token(), uuid(), 102800).notice().items().getFirst().credited());
        }
        try (var restored = new Peer(player)) {
            var reordered = Map.of("requestId", command.get("requestId"), "heroIds", ids.reversed());
            assertEquals(receipt, restored.success("altar.sacrifice", reordered));
            restored.expect("ALTAR_REQUEST_CONFLICT", "altar.sacrifice",
                    Map.of("requestId", command.get("requestId"), "heroIds", List.of(remaining)));
            restored.expect("ALTAR_REQUEST_CONFLICT", "altar.reborn",
                    Map.of("requestId", command.get("requestId"), "heroId", remaining));
            assertEquals(2500, quantity(role, 900801));
            assertEquals(10, vipTask(player).progress());
            assertTrue(vipTask(player).claimed());
        }
    }

    /** 固定档位、限购、付费补货和旧货架拒绝均以实际收入、支出和历史回执验证。 */
    @Test
    void buysAndRefreshesPersistedShelfWithoutRepeatingCharges() throws Exception {
        var player = player(20, 0);
        String role = player.role();
        setQuantity(role, 900801, 18500);
        Map<String, Object> buy;
        Map<String, Object> refresh;
        JsonNode purchase;
        JsonNode refreshed;
        try (var peer = new Peer(player)) {
            JsonNode state = peer.success("altar.shop.list", Map.of());
            assertEquals(1, state.path("shelfVersion").asLong());
            assertEquals(900801, state.path("currencyItemId").asInt());
            assertEquals(4500, state.path("refreshCost").asLong());
            assertEquals(List.of(9000, 9000, 7200, 7200, 7200, 7200, 7200, 7200, 4500, 4500, 4500),
                    state.path("products").valueStream().map(row -> row.path("price").asInt()).toList());
            var offer = state.at("/products/0");
            int productId = offer.path("productId").asInt();
            int fragment = offer.path("itemId").asInt();
            buy = Map.of("requestId", uuid(), "shelfVersion", 1, "productId", productId, "count", 1);
            purchase = peer.success("altar.shop.buy", buy);
            assertEquals(50, granted(purchase, fragment));
            assertEquals(50, quantity(role, fragment));
            assertEquals(9500, quantity(role, 900801));
            assertEquals(1, purchase.at("/state/products/0/bought").asInt());
            assertEquals(purchase, peer.success("altar.shop.buy", buy));
            peer.expect("ALTAR_PURCHASE_LIMIT", "altar.shop.buy", Map.of(
                    "requestId", uuid(), "shelfVersion", 1, "productId", productId, "count", 1));
            refresh = refresh(1);
            refreshed = peer.success("altar.shop.refresh", refresh);
            assertEquals(5000, quantity(role, 900801));
            assertEquals(2, refreshed.at("/state/shelfVersion").asLong());
            assertEquals(0, refreshed.at("/state/products/0/bought").asInt());
            assertFalse(refreshed.has("rewardNotice"));
            peer.expect("ALTAR_STALE_SHELF", "altar.shop.buy", Map.of(
                    "requestId", uuid(), "shelfVersion", 1, "productId", productId, "count", 1));
            peer.expect("ALTAR_STALE_SHELF", "altar.shop.refresh", refresh(1));
            peer.expect("ALTAR_INSUFFICIENT_CURRENCY", "altar.shop.buy", Map.of(
                    "requestId", uuid(), "shelfVersion", 2, "productId", productId, "count", 1));
            assertEquals(0, peer.success("altar.shop.list", Map.of()).at("/products/0/bought").asInt());
        }
        try (var restored = new Peer(player)) {
            assertEquals(purchase, restored.success("altar.shop.buy", buy));
            assertEquals(refreshed, restored.success("altar.shop.refresh", refresh));
            assertEquals(5000, quantity(role, 900801));
            assertEquals(2, count("SELECT COUNT(*) FROM game_altar_receipt WHERE role_id=?", role));
        }
    }

    /** 7/8 星读取工作簿的光系特例和普通消耗，6 星和不足余额整笔拒绝。 */
    @Test
    void rebirthReturnsConfiguredFragmentsAndGrowthThroughOriginalReceipt() throws Exception {
        var player = player(30, 6);
        String role = player.role();
        String seven = hero(player, 10205019, 7);
        String eight = hero(player, 10105010, 8);
        String six = hero(player, 10105010, 6);
        Map<String, Object> command = reborn(seven);
        JsonNode receipt;
        try (var peer = new Peer(player)) {
            peer.expect("ALTAR_REBORN_UNAVAILABLE", "altar.reborn", reborn(six));
            peer.expect("ALTAR_INSUFFICIENT_LEAVES", "altar.reborn", command);
            assertEquals(3, count("SELECT COUNT(*) FROM game_hero WHERE role_id=?", role));
            setQuantity(role, 901804, 30);
            receipt = peer.success("altar.reborn", command);
            assertEquals(20, quantity(role, 901804));
            assertEquals(100, granted(receipt, 20205019));
            assertEquals(400, granted(receipt, 20405000));
            assertEquals(50, granted(receipt, 20005000));
            assertEquals(1000, granted(receipt, 900102));
            var eightReceipt = peer.success("altar.reborn", reborn(eight));
            assertEquals(0, quantity(role, 901804));
            assertEquals(800, granted(eightReceipt, 20105000));
            assertEquals(3000, granted(eightReceipt, 900102));
            assertEquals(0, vipTask(player).progress());
        }
        try (var restored = new Peer(player)) {
            assertEquals(receipt, restored.success("altar.reborn", command));
            assertEquals(0, quantity(role, 901804));
            assertEquals(4000, quantity(role, 900102));
            assertEquals(1, count("SELECT COUNT(*) FROM game_hero WHERE role_id=?", role));
        }
    }

    /** 外层回滚同时恢复英雄、金币碎片、累计任务和原申请号，重试可以正常发放。 */
    @Test
    void rollbackRemovesReceiptAndProgressWithTheConsumedAsset() {
        var player = player(30, 6);
        String role = player.role();
        String consumed = hero(player, 10105010, 5);
        hero(player, 10105010, 5);
        long before = roles.revision(role);
        String request = uuid();
        String token = "Bearer " + player.token();
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            altar.sacrifice(token, request, List.of(consumed));
            assertEquals(1, vipTask(player).progress());
            assertEquals(250, quantity(role, 900801));
            status.setRollbackOnly();
        });
        assertEquals(2, count("SELECT COUNT(*) FROM game_hero WHERE role_id=?", role));
        assertEquals(0, quantity(role, 900801));
        assertEquals(0, vipTask(player).progress());
        assertEquals(0, count("SELECT COUNT(*) FROM game_altar_receipt WHERE role_id=?", role));
        assertEquals(before, roles.revision(role));
        assertEquals(1, altar.sacrifice(token, request, List.of(consumed)).sacrificedCount());
    }

    /** 直接准备独立阵容夹具，删除后只允许未消耗的队员继续留在原槽。 */
    private void seedIndependentFormations(String role, String consumed, String remaining) {
        jdbc.update("""
                INSERT INTO game_tower(role_id,highest_cleared,energy,energy_time_seconds,sweep_times,
                    sweep_reset_at_seconds,formation_version,formation_id)
                VALUES (?,0,0,0,0,1,1,1)
                """, role);
        for (String table : List.of("game_rainbow_formation", "game_guild_dungeon_formation",
                "game_guild_world_boss_formation")) {
            jdbc.update("INSERT INTO " + table + "(role_id,version,formation_id) VALUES (?,1,1)", role);
        }
        for (String table : formationSlots()) {
            jdbc.update("INSERT INTO " + table + "(role_id,position,hero_id) VALUES (?,1,?),(?,2,?)",
                    role, consumed, role, remaining);
        }
        String slots = "\"slots\":[{\"position\":1,\"heroId\":\"" + consumed
                + "\"},{\"position\":2,\"heroId\":\"" + remaining + "\"}]";
        jdbc.update("INSERT INTO game_dreamland(role_id,wake_at,progress_json) VALUES (?,0,?)", role,
                "{\"version\":1,\"startFloor\":1,\"highestFloor\":0,\"todayHighestFloor\":0,"
                        + "\"todayRewardFloor\":0,\"challengeCount\":0,\"resetAt\":1,\"formationId\":1,"
                        + "\"claimedMilestone\":0,\"run\":null," + slots + "}");
        jdbc.update("INSERT INTO game_trial(role_id,progress_json) VALUES (?,?)", role,
                "{\"version\":1,\"formationId\":1," + slots + "}");
    }

    private void assertIndependentFormations(String role, String consumed, String remaining) {
        for (String table : formationSlots()) {
            assertEquals(List.of(remaining), jdbc.queryForList(
                    "SELECT hero_id FROM " + table + " WHERE role_id=?", String.class, role));
        }
        for (String table : List.of("game_dreamland", "game_trial")) {
            String json = jdbc.queryForObject("SELECT progress_json FROM " + table + " WHERE role_id=?",
                    String.class, role);
            assertNotNull(json);
            assertFalse(json.contains(consumed));
            assertTrue(json.contains(remaining));
            assertTrue(json.contains("\"version\":2"));
        }
    }

    private static List<String> formationSlots() {
        return List.of("game_tower_formation_slot", "game_rainbow_formation_slot",
                "game_guild_dungeon_formation_slot", "game_guild_world_boss_slot");
    }

    private Player player(int level, int vipLevel) {
        var player = login.login("altar_" + uuid().substring(0, 12));
        String role = player.role().id();
        jdbc.update("UPDATE game_role SET role_level=?,goddess_vip=? WHERE id=?", level, vipLevel, role);
        return new Player(role, player.session().accessToken());
    }

    private String hero(Player player, int templateId, int star) {
        String id = uuid();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,1,?,0)",
                id, player.role(), templateId, star);
        return id;
    }

    private void setQuantity(String role, int itemId, long quantity) {
        jdbc.update("""
                INSERT INTO game_inventory(instance_id,role_id,item_id,quantity) VALUES (?,?,?,?)
                ON DUPLICATE KEY UPDATE quantity=VALUES(quantity)
                """, uuid(), role, itemId, quantity);
    }

    private long quantity(String role, int itemId) {
        return count("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=?", role, itemId);
    }

    private long count(String query, Object... arguments) {
        return jdbc.queryForObject(query, Long.class, arguments);
    }

    private VipService.Task vipTask(Player player) {
        return vip.current(player.role()).tasks().stream().filter(task -> task.id() == 102800).findFirst().orElseThrow();
    }

    private static JsonNode findQuest(Peer peer, int taskId) throws Exception {
        return peer.success("quest.list", Map.of()).path("achievements").valueStream()
                .filter(row -> row.path("id").asInt() == taskId).findFirst().orElseThrow();
    }

    private static long granted(JsonNode receipt, int itemId) {
        return receipt.at("/rewardNotice/items").valueStream().filter(row -> row.path("itemId").asInt() == itemId)
                .mapToLong(row -> row.path("credited").asLong()).sum();
    }

    private static Map<String, Object> sacrifice(List<String> ids) {
        return Map.of("requestId", uuid(), "heroIds", ids);
    }

    private static Map<String, Object> reborn(String id) {
        return Map.of("requestId", uuid(), "heroId", id);
    }

    private static Map<String, Object> refresh(long version) {
        return Map.of("requestId", uuid(), "shelfVersion", version);
    }

    private static String uuid() {
        return UUID.randomUUID().toString();
    }

    /** 逐条发送生产 Protobuf，并在事件间找到对应的真实请求回执。 */
    private final class Peer implements WebSocket.Listener, AutoCloseable {
        private final HttpClient client = HttpClient.newHttpClient();
        private final BlockingQueue<byte[]> frames = new LinkedBlockingQueue<>();
        private final ByteArrayOutputStream fragment = new ByteArrayOutputStream();
        private final WebSocket socket;
        private final String connectionId;

        private Peer(Player player) throws Exception {
            socket = client.newWebSocketBuilder().subprotocols(GameProtocolCodec.SUBPROTOCOL)
                    .connectTimeout(Duration.ofSeconds(8))
                    .buildAsync(URI.create("ws://127.0.0.1:" + port + "/api/v1/game/socket"), this).join();
            var accepted = success("session.authenticate", Map.of(
                    "accessToken", player.token(), "clientInstanceId", uuid()));
            connectionId = accepted.path("connectionId").asString();
            assertEquals(player.role(), accepted.path("roleId").asString());
        }

        @Override
        public void onOpen(WebSocket opened) {
            opened.request(1);
        }

        @Override
        public CompletionStage<?> onBinary(WebSocket opened, ByteBuffer data, boolean last) {
            byte[] bytes = new byte[data.remaining()];
            data.get(bytes);
            fragment.writeBytes(bytes);
            if (last) {
                frames.add(fragment.toByteArray());
                fragment.reset();
            }
            opened.request(1);
            return null;
        }

        private JsonNode success(String name, Map<String, ?> payload) throws Exception {
            var reply = request(name, payload);
            assertTrue(reply.path("ok").asBoolean(), () -> name + " " + reply.path("error"));
            return reply.path("body");
        }

        private void expect(String code, String name, Map<String, ?> payload) throws Exception {
            var reply = request(name, payload);
            assertFalse(reply.path("ok").asBoolean(), () -> name + " " + reply);
            assertEquals(code, reply.at("/error/code").asString());
        }

        private JsonNode request(String name, Map<String, ?> payload) throws Exception {
            String id = uuid();
            var request = new LinkedHashMap<String, Object>(
                    Map.of("version", 1, "kind", "request", "name", name, "id", id, "body", payload));
            if (connectionId != null) {
                request.put("connectionId", connectionId);
            }
            socket.sendBinary(ByteBuffer.wrap(GameProtocolCodec.encode(request)), true).get(8, TimeUnit.SECONDS);
            JsonNode frame;
            do {
                byte[] wire = frames.poll(8, TimeUnit.SECONDS);
                assertNotNull(wire, "祭坛 WS 未收到回包 " + name);
                frame = GameProtocolCodec.decode(wire);
            } while (frame.path("kind").asString().equals("event"));
            assertEquals("response", frame.path("kind").asString());
            assertEquals(id, frame.path("id").asString());
            return frame;
        }

        @Override
        public void close() {
            socket.abort();
            client.close();
        }
    }
}
