/** 共鸣魔方 V135。对照 TS 静态帧，在隔离 H2 通过真实 WebSocket 验证重放、快照和重连。 */
package com.funsgamex.mxzg.magiccube;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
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
        "spring.datasource.url=jdbc:h2:mem:magic_cube_socket;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class MagicCubeProtocolTest {
    private static final String ID = "5f87994b-62bc-460d-8edb-211f9ecfc0fa";
    private static final String HERO = "49747d5f-799f-471a-a10d-059f5367393f";
    private static final long REVISION = 4_294_967_299L;
    @LocalServerPort private int port;
    @Autowired private DevelopmentLoginService login;
    @Autowired private InventoryService inventory;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;

    /** 426–431 与空查询，覆盖空槽、供奉顺序、超过 32 位的时间和版本。 */
    @Test
    void fivePairsMatchTypeScript() throws IOException {
        var state = new MagicCubeService.State("role", REVISION, 2, 350, 10, List.of("a", "b", "c", "d", "e", "f"),
                List.of(new MagicCubeService.Slot(1, HERO, 0), new MagicCubeService.Slot(2, null, 4_294_967_301L)));
        pair("magicCube.state", 16, Map.of(), 426, state);
        write("magicCube.place", 427, Map.of("requestId", ID, "slotIndex", 1, "heroId", HERO), state);
        write("magicCube.remove", 428, Map.of("requestId", ID, "slotIndex", 1), state);
        write("magicCube.unlock", 429, Map.of("requestId", ID, "expectedOpenCount", 1), state);
        write("magicCube.clearCooldown", 430, Map.of("requestId", ID, "slotIndex", 2), state);
    }

    private static void write(String name, int field, Object request, MagicCubeService.State state) throws IOException {
        pair(name, field, request, 431, new MagicCubeService.Receipt("role", REVISION, ID, name, state));
    }

    private static void pair(String name, int requestField, Object body, int responseField, Object reply) throws IOException {
        checkFrame(requestField, name, "request", GameProtocolCodec.encode(Map.of("version", 1, "kind", "request",
                "name", name, "id", ID, "connectionId", "a", "body", body)));
        checkFrame(responseField, name, "response", GameProtocolCodec.encode(Map.of("version", 1, "kind", "response",
                "name", name, "id", ID, "connectionId", "a", "ok", true, "body", reply)));
    }

    /** 两端各自编码。可在一次 Java 运行中回读 TS 样本及输出独立 Java 帧。 */
    private static void checkFrame(int field, String name, String kind, byte[] bytes) throws IOException {
        var message = Frame.parseFrom(bytes);
        assertEquals(field, message.getPayloadCase().getNumber());
        assertEquals(name, message.getName());
        assertEquals(kind, message.getKind());
        assertTrue(bytes.length <= GameProtocolCodec.FRAME_LIMIT);
        var value = GameProtocolCodec.decode(bytes);
        assertArrayEquals(bytes, GameProtocolCodec.encode(value));
        String file = name + "-" + kind + ".pb";
        String ts = System.getenv("MXZG_MAGIC_CUBE_TS_FRAMES");
        String java = System.getenv("MXZG_MAGIC_CUBE_FRAMES");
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

    /** 角色等级只在隔离库准备。结果、冷却、真实和生效等级均从正式回包或推送读取。 */
    @Test
    void socketKeepsResonanceUntilRemovalAndReplaysOriginalReceipt() throws Exception {
        var player = login.login("cube_" + id().substring(0, 12), "local-1");
        String role = player.role().id();
        String token = player.session().accessToken();
        jdbc.update("UPDATE game_role SET role_level=109,diamonds=100 WHERE id=?", role);
        for (int i = 0; i < 6; i++) {
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105008,100,5,5)",
                    id(), role);
        }
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105008,1,5,0)",
                HERO, role);
        tx.executeWithoutResult(status -> inventory.credit(role, 902047, 50));
        var place = Map.of("requestId", ID, "slotIndex", 1, "heroId", HERO);
        JsonNode placed;
        try (var peer = new Peer()) {
            peer.authenticate(token);
            assertEquals("MAGIC_CUBE_LOCKED", peer.failure("magicCube.state", Map.of()));
            jdbc.update("UPDATE game_role SET role_level=110 WHERE id=?", role);
            var state = peer.ok("magicCube.state", Map.of());
            assertEquals(role, state.path("roleId").asString());
            assertEquals(1, state.path("openSlots").asInt());
            assertEquals(6, state.path("guardians").size());
            assertEquals(100, state.path("anchorLevel").asInt());
            assertFalse(state.at("/slots/0").has("heroId"));
            long revision = state.path("assetRevision").asLong();
            assertEquals("MAGIC_CUBE_INVALID_SLOT", peer.failure("magicCube.remove", Map.of("requestId", id(), "slotIndex", -1)));
            var unlock = peer.ok("magicCube.unlock", Map.of("requestId", id(), "expectedOpenCount", 1));
            assertReceipt(unlock, role, ++revision, "magicCube.unlock");
            assertEquals(2, unlock.at("/state/openSlots").asInt());
            placed = peer.ok("magicCube.place", place);
            assertReceipt(placed, role, ++revision, "magicCube.place");
            assertEquals(HERO, placed.at("/state/slots/0/heroId").asString());
            assertProjected(peer.snapshot(revision));
            assertEquals(placed, peer.ok("magicCube.place", place));
            assertEquals("IDEMPOTENCY_CONFLICT", peer.failure("magicCube.place",
                    Map.of("requestId", ID, "slotIndex", 2, "heroId", HERO)));
        }
        try (var peer = new Peer()) {
            var initial = peer.authenticate(token);
            assertProjected(initial);
            long revision = initial.path("revision").asLong();
            assertEquals(placed.path("state"), peer.ok("magicCube.state", Map.of()));
            var removed = peer.ok("magicCube.remove", Map.of("requestId", id(), "slotIndex", 1));
            assertReceipt(removed, role, ++revision, "magicCube.remove");
            assertTrue(removed.at("/state/slots/0/cooldownUntilSeconds").asLong() > 0);
            var restored = hero(peer.snapshot(revision));
            assertEquals(1, restored.path("level").asInt());
            assertFalse(restored.has("resonance"));
            var clear = peer.ok("magicCube.clearCooldown", Map.of("requestId", id(), "slotIndex", 1));
            assertReceipt(clear, role, ++revision, "magicCube.clearCooldown");
            assertEquals(0, clear.at("/state/slots/0/cooldownUntilSeconds").asLong());
            assertEquals(placed, peer.ok("magicCube.place", place));
            assertEquals(clear.path("state"), peer.ok("magicCube.state", Map.of()));
            assertFalse(hero(peer.snapshot(revision)).has("resonance"));
        }
    }

    private static void assertReceipt(JsonNode receipt, String role, long revision, String operation) {
        assertEquals(role, receipt.path("roleId").asString());
        assertEquals(role, receipt.at("/state/roleId").asString());
        assertEquals(revision, receipt.path("assetRevision").asLong());
        assertEquals(revision, receipt.at("/state/assetRevision").asLong());
        assertEquals(operation, receipt.path("operation").asString());
    }

    private static void assertProjected(JsonNode snapshot) {
        var projected = hero(snapshot);
        assertEquals(100, projected.path("level").asInt());
        assertEquals(5, projected.path("stage").asInt());
        assertEquals(1, projected.at("/resonance/rawLevel").asInt());
        assertTrue(projected.path("resonance").has("rawStage"));
        assertEquals(0, projected.at("/resonance/rawStage").asInt());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private static JsonNode hero(JsonNode snapshot) {
        for (JsonNode item : snapshot.path("heroes")) {
            if (HERO.equals(item.path("id").asString())) {
                return item;
            }
        }
        return fail("未收到目标英雄");
    }

    /** 单连接只传一笔在途请求。处理先到的资产推送，按版本读取所需快照。 */
    private final class Peer implements WebSocket.Listener, AutoCloseable {
        private final HttpClient client = HttpClient.newHttpClient();
        private final BlockingQueue<byte[]> incoming = new LinkedBlockingQueue<>();
        private final ByteArrayOutputStream fragments = new ByteArrayOutputStream();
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
            }
            return frame;
        }

        private JsonNode snapshot(long revision) throws Exception {
            while (true) {
                for (var snapshot : snapshots) {
                    if (snapshot.path("revision").asLong() == revision) {
                        return snapshot;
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
