/** 羁绊幻化 V136 与 TS 双向校验二进制帧，并通过隔离库 WebSocket 检验发奖、穿脱及重连。 */
package com.funsgamex.mxzg.goddess;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import com.funsgamex.mxzg.protocol.GameProtocol.GoddessState;
import com.funsgamex.mxzg.protocol.GameProtocol.GuildWarGoddess;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.spirit.SpiritInventoryService;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:goddess_fashion_socket;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class GoddessFashionProtocolTest {
    private static final String ID = "5f87994b-62bc-460d-8edb-211f9ecfc0fa";
    private static final long REVISION = 4_294_967_299L;
    @LocalServerPort private int port;
    @Autowired private DevelopmentLoginService login;
    @Autowired private InventoryService inventory;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;

    /** 五个协议覆盖 432–437，独立构造超过 32 位的资产版本、任务进度与真实到账。 */
    @Test
    void fivePairsMatchTypeScript() throws IOException {
        var state = new GoddessFashionService.State("role", REVISION, List.of(2, 3), 2, List.of(
                new GoddessFashionService.Task(100100, 70, 70, true),
                new GoddessFashionService.Task(100200, 99, 100, false),
                new GoddessFashionService.Task(100300, 0, 2, false),
                new GoddessFashionService.Task(100400, 20, 20, false)), true);
        checkFrame(16, "goddessFashion.state", "request", Map.of(), "");
        checkFrame(432, "goddessFashion.state", "response", state, "");
        write("goddessFashion.smelt", 433, Map.of("requestId", ID, "recipeId", 1, "quantity", 60), state, null);
        write("goddessFashion.activate", 434, Map.of("requestId", ID, "type", 3), state, null);
        var actual = new RewardGrantResult("role",
                List.of(new RewardGrantResult.Outcome(900002, 50, 50, 0, RewardGrantResult.Reduction.NONE)),
                new RoleRepository.CurrencyCredit(0, 100, 0, 150), List.of(), List.of(), List.of(), List.of(), List.of(),
                new SpiritInventoryService.State(1, List.of()));
        write("goddessFashion.claimTask", 435, Map.of("requestId", ID, "taskId", 100100), state, actual);
        write("goddessFashion.equip", 436, Map.of("requestId", ID, "type", 2), state, null);
    }

    /** 新旧培养与战报互通。缺席字段不改写为零，幻化 ID 不覆盖培养皮肤。 */
    @Test
    void optionalAppearancesMatchTypeScript() throws IOException {
        assertEquals(7, GuildWarGoddess.FASHION_ID_FIELD_NUMBER);
        assertEquals(23, GoddessState.EQUIPPED_FASHION_ID_FIELD_NUMBER);
        var info = new HashMap<String, Object>(Map.ofEntries(
                Map.entry("version", 0), Map.entry("vipLevel", 13), Map.entry("requiredTrainingVip", 13),
                Map.entry("level", 1), Map.entry("experience", 0), Map.entry("skillLevel", 1),
                Map.entry("breakLevel", 0), Map.entry("refineLevel", 0), Map.entry("maxHp", 1800),
                Map.entry("attack", 200), Map.entry("soulCount", 3), Map.entry("soulLimit", 30),
                Map.entry("soulHpPerPoint", 500), Map.entry("soulAttackPerPoint", 50), Map.entry("washLevel", 1),
                Map.entry("washMaxLevel", 200), Map.entry("resetCount", 0)));
        var goddess = new HashMap<>(Map.of("type", 10101, "level", 1, "skillId", 200010001,
                "skillLevel", 1, "breakLevel", 0, "skin", 1));
        for (boolean equipped : List.of(false, true)) {
            if (equipped) {
                info.put("equippedFashionId", 10701);
                goddess.put("fashionId", 10701);
            }
            String suffix = equipped ? "-fashion" : "-legacy";
            checkFrame(221, "goddess.info", "response", info, suffix);
            var actor = Map.of("unitId", 19, "faction", 1, "goddess", goddess, "initialEnergy", 0, "finalEnergy", 1);
            var replay = Map.of("schemaVersion", 1, "scenario", "guild-war:" + ID, "outcome", "ATTACKER_WIN",
                    "rounds", 1, "goddesses", List.of(actor));
            checkFrame(214, "guild.war.replay", "response", Map.of("battleId", ID, "replay", replay), suffix);
        }
    }

    private static void write(String name, int field, Object request, GoddessFashionService.State state,
                              RewardGrantResult actual) throws IOException {
        checkFrame(field, name, "request", request, "");
        checkFrame(437, name, "response", new GoddessFashionService.Receipt("role", REVISION, ID, name, state, actual), "");
    }

    /** 双端编码源独立。开启目录参数时，逐帧解码并比对 TS 产物，再输出 Java 产物。 */
    private static void checkFrame(int field, String name, String kind, Object body, String suffix) throws IOException {
        var frame = new HashMap<String, Object>(Map.of("version", 1, "kind", kind,
                "name", name, "id", ID, "connectionId", "a", "body", body));
        if ("response".equals(kind)) {
            frame.put("ok", true);
        }
        byte[] bytes = GameProtocolCodec.encode(frame);
        var message = Frame.parseFrom(bytes);
        assertEquals(field, message.getPayloadCase().getNumber());
        assertEquals(name, message.getName());
        assertEquals(kind, message.getKind());
        assertTrue(bytes.length <= GameProtocolCodec.FRAME_LIMIT);
        var value = GameProtocolCodec.decode(bytes);
        assertArrayEquals(bytes, GameProtocolCodec.encode(value));
        String file = name + "-" + kind + suffix + ".pb";
        String ts = System.getenv("MXZG_GODDESS_FASHION_TS_FRAMES");
        String java = System.getenv("MXZG_GODDESS_FASHION_FRAMES");
        if (ts != null) {
            byte[] original = Files.readAllBytes(Path.of(ts, file));
            assertArrayEquals(bytes, original, file);
            assertEquals(message, Frame.parseFrom(original));
            assertEquals(value, GameProtocolCodec.decode(original));
        }
        if (java != null) {
            Path output = Files.createDirectories(Path.of(java));
            assertTrue(ts == null || !Files.isSameFile(output, Path.of(ts)));
            Files.write(output.resolve(file), bytes);
        }
    }

    /** uint32 最大值按原始位读入负 int，必须先判定历史请求号冲突，再拒绝新单的越界数量。 */
    @Test
    void unsignedOverflowNeverBypassesTheReceiptDomain() throws Exception {
        var player = login.login("gf_" + id().substring(0, 12), "local-1");
        String role = player.role().id();
        jdbc.update("UPDATE game_role SET role_level=60 WHERE id=?", role);
        tx.executeWithoutResult(status -> inventory.credit(role, 902036, 2));
        try (var peer = new Peer()) {
            peer.authenticate(player.session().accessToken());
            var receipt = peer.ok("goddessFashion.smelt", Map.of("requestId", ID, "recipeId", 1, "quantity", 1));
            assertEquals("IDEMPOTENCY_CONFLICT", peer.failure("goddessFashion.smelt",
                    Map.of("requestId", ID, "recipeId", 1, "quantity", -1)));
            assertEquals("GODDESS_FASHION_INVALID_QUANTITY", peer.failure("goddessFashion.smelt",
                    Map.of("requestId", id(), "recipeId", 1, "quantity", -1)));
            assertEquals("GODDESS_FASHION_INVALID_TYPE", peer.failure("goddessFashion.equip",
                    Map.of("requestId", id(), "type", -1)));
            assertEquals(receipt.get("assetRevision"), peer.ok("goddessFashion.state", Map.of()).get("assetRevision"));
            assertEquals(1, inventory.find(role, 902036).orElseThrow().quantity());
        }
    }

    /** 在专用 H2 只准备门槛和库存，通过正式协议转化、激活、穿脱并确认发奖只通知一次。 */
    @Test
    void socketKeepsAppearanceAndReplaysFrozenTaskRewardOnce() throws Exception {
        var player = login.login("gf_" + id().substring(0, 12), "local-1");
        String role = player.role().id();
        String token = player.session().accessToken();
        jdbc.update("UPDATE game_role SET role_level=59, goddess_vip=13 WHERE id=?", role);
        tx.executeWithoutResult(status -> inventory.credit(role, 902036, 60));
        var claim = Map.of("requestId", ID, "taskId", 100100);
        JsonNode claimed;
        JsonNode equipped;
        try (var peer = new Peer()) {
            peer.authenticate(token);
            assertEquals("GODDESS_FASHION_LOCKED", peer.failure("goddessFashion.state", Map.of()));
            jdbc.update("UPDATE game_role SET role_level=70 WHERE id=?", role);
            var state = peer.ok("goddessFashion.state", Map.of());
            assertEquals(role, state.path("roleId").asString());
            assertEquals(4, state.path("tasks").size());
            assertTrue(state.path("allGoddessesUnlocked").asBoolean());
            assertFalse(peer.ok("goddess.info", Map.of()).has("equippedFashionId"));
            long revision = state.path("assetRevision").asLong();
            claimed = peer.ok("goddessFashion.claimTask", claim);
            assertReceipt(claimed, role, ++revision, "goddessFashion.claimTask");
            assertEquals(900002, claimed.at("/actual/items/0/itemId").asInt());
            assertEquals(50, claimed.at("/actual/items/0/credited").asLong());
            peer.snapshot(revision);
            var notice = peer.reward(revision);
            assertEquals(role, notice.path("roleId").asString());
            assertEquals("POPUP", notice.path("mode").asString());
            assertEquals(50, notice.at("/items/0/credited").asLong());
            assertEquals(claimed, peer.ok("goddessFashion.claimTask", claim));
            assertEquals("IDEMPOTENCY_CONFLICT", peer.failure("goddessFashion.equip", Map.of("requestId", ID, "type", 2)));
            var smelted = peer.ok("goddessFashion.smelt", Map.of("requestId", id(), "recipeId", 1, "quantity", 60));
            assertReceipt(smelted, role, ++revision, "goddessFashion.smelt");
            var activated = peer.ok("goddessFashion.activate", Map.of("requestId", id(), "type", 2));
            assertReceipt(activated, role, ++revision, "goddessFashion.activate");
            assertEquals(2, activated.at("/state/activeTypes/0").asInt());
            equipped = peer.ok("goddessFashion.equip", Map.of("requestId", id(), "type", 2));
            assertReceipt(equipped, role, ++revision, "goddessFashion.equip");
            assertEquals(2, equipped.at("/state/equippedType").asInt());
            assertEquals(10701, peer.ok("goddess.info", Map.of()).path("equippedFashionId").asInt());
            peer.snapshot(revision);
            assertEquals(1, peer.rewards.stream().filter(n ->
                    n.path("assetRevision").asLong() == claimed.path("assetRevision").asLong()).count());
        }
        try (var peer = new Peer()) {
            long revision = peer.authenticate(token).path("revision").asLong();
            assertEquals(equipped.path("state"), peer.ok("goddessFashion.state", Map.of()));
            assertEquals(claimed, peer.ok("goddessFashion.claimTask", claim));
            var removed = peer.ok("goddessFashion.equip", Map.of("requestId", id(), "type", 0));
            assertReceipt(removed, role, ++revision, "goddessFashion.equip");
            assertEquals(0, removed.at("/state/equippedType").asInt());
            assertFalse(peer.ok("goddess.info", Map.of()).has("equippedFashionId"));
            peer.snapshot(revision);
            assertTrue(peer.rewards.isEmpty());
        }
    }

    private static void assertReceipt(JsonNode receipt, String role, long revision, String operation) {
        assertEquals(role, receipt.path("roleId").asString());
        assertEquals(role, receipt.at("/state/roleId").asString());
        assertEquals(revision, receipt.path("assetRevision").asLong());
        assertEquals(revision, receipt.at("/state/assetRevision").asLong());
        assertEquals(operation, receipt.path("operation").asString());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    /** 单连接只传一笔在途请求。处理先到的资产推送，按版本读取所需快照。 */
    private final class Peer implements WebSocket.Listener, AutoCloseable {
        private final HttpClient client = HttpClient.newHttpClient();
        private final BlockingQueue<byte[]> incoming = new LinkedBlockingQueue<>();
        private final ByteArrayOutputStream fragments = new ByteArrayOutputStream();
        private final List<JsonNode> rewards = new ArrayList<>();
        private final List<JsonNode> snapshots = new ArrayList<>();
        private final WebSocket socket = client.newWebSocketBuilder().subprotocols(GameProtocolCodec.SUBPROTOCOL)
                .connectTimeout(Duration.ofSeconds(10))
                .buildAsync(URI.create("ws://127.0.0.1:" + port + "/api/v1/game/socket"), this).join();
        private String connection;

        @Override
        public CompletionStage<?> onBinary(WebSocket webSocket, ByteBuffer data, boolean last) {
            byte[] chunk = new byte[data.remaining()];
            data.get(chunk);
            fragments.writeBytes(chunk);
            if (last) {
                incoming.add(fragments.toByteArray());
                fragments.reset();
            }
            webSocket.request(1);
            return null;
        }

        private JsonNode receive() throws Exception {
            byte[] bytes = incoming.poll(15, TimeUnit.SECONDS);
            assertNotNull(bytes, "WS 帧超时");
            JsonNode frame = GameProtocolCodec.decode(bytes);
            if ("state.changed".equals(frame.path("name").asString())) {
                snapshots.add(frame.path("body"));
            } else if ("reward.granted".equals(frame.path("name").asString())) {
                rewards.add(frame.path("body"));
            }
            return frame;
        }

        private JsonNode snapshot(long revision) throws Exception {
            return atRevision(snapshots, "revision", revision);
        }

        private JsonNode reward(long revision) throws Exception {
            return atRevision(rewards, "assetRevision", revision);
        }

        private JsonNode atRevision(List<JsonNode> events, String field, long revision) throws Exception {
            while (true) {
                for (var event : events) {
                    if (event.path(field).asLong() == revision) {
                        return event;
                    }
                }
                receive();
            }
        }

        private JsonNode authenticate(String token) throws Exception {
            var result = ok("session.authenticate", Map.of("clientInstanceId", id(), "accessToken", token));
            connection = result.path("connectionId").asString();
            return result.path("initial");
        }

        private JsonNode request(String name, Object body) throws Exception {
            String id = id();
            var frame = new HashMap<String, Object>(Map.of("name", name, "kind", "request", "version", 1, "id", id, "body", body));
            if (connection != null) {
                frame.put("connectionId", connection);
            }
            socket.sendBinary(ByteBuffer.wrap(GameProtocolCodec.encode(frame)), true).get(10, TimeUnit.SECONDS);
            var response = receive();
            while ("event".equals(response.path("kind").asString())) {
                response = receive();
            }
            assertEquals(id, response.path("id").asString());
            assertEquals(name, response.path("name").asString());
            return response;
        }

        private JsonNode ok(String name, Object body) throws Exception {
            var result = request(name, body);
            assertTrue(result.path("ok").asBoolean(), () -> name + " " + result.at("/error/code").asString());
            return result.path("body");
        }

        private String failure(String name, Object body) throws Exception {
            var result = request(name, body);
            assertFalse(result.path("ok").asBoolean());
            return result.at("/error/code").asString();
        }

        @Override
        public void close() {
            socket.abort();
            client.close();
        }
    }
}
