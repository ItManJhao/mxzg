/** 英雄皮肤 V134 的跨语言帧契约与隔离 WS 实测。只导出静态业务帧，不记录实际凭证。 */
package com.funsgamex.mxzg.hero;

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
        "spring.datasource.url=jdbc:h2:mem:hero_fashion_socket;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class HeroFashionProtocolTest {
    private static final String ID = "5f87994b-62bc-460d-8edb-211f9ecfc0fa";
    private static final String HERO = "49747d5f-799f-471a-a10d-059f5367393f";
    private static final long REVISION = 4_294_967_299L;
    private static final int SKIN = 30101001;
    @LocalServerPort private int port;
    @Autowired private DevelopmentLoginService login;
    @Autowired private InventoryService inventory;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;

    /** 420–425，含空载荷、显式卸下、初次强化、大于 32 位的到期秒与版本。 */
    @Test
    void fivePairsMatchTypeScript() throws IOException {
        pair("heroFashion.state", 16, Map.of(), 420, Map.of("roleId", "role", "assetRevision", REVISION,
                "fashions", List.of(new HeroFashionRepository.Fashion(SKIN, 10105008, 0, 4_294_967_301L)),
                "shop", Map.of("open", true, "reason", "", "blockedFashionIds", List.of(30201211, 30305001),
                        "sandboxEnabled", true, "serverDay", 8, "minimumLevel", 24, "minimumDay", 8)));
        pair("heroFashion.activate", 421, Map.of("requestId", ID, "itemId", 906202), 425,
                receipt("heroFashion.activate", SKIN, 0, 0));
        pair("heroFashion.equip", 422, Map.of("requestId", ID, "heroId", HERO, "fashionId", 0), 425,
                receipt("heroFashion.equip", 0, 0, 0));
        pair("heroFashion.upgrade", 423, Map.of("requestId", ID, "fashionId", SKIN, "expectedLevel", 0), 425,
                receipt("heroFashion.upgrade", SKIN, 1, 10));
        pair("heroFashion.decompose", 424, Map.of("requestId", ID, "itemId", 906203, "quantity", 2), 425,
                receipt("heroFashion.decompose", SKIN, 0, 20));
    }

    private static HeroFashionService.Receipt receipt(String operation, int skin, int level, int fragments) {
        return new HeroFashionService.Receipt("role", REVISION, ID, operation, skin, level, 0, fragments);
    }

    private static void pair(String name, int requestField, Object body, int responseField, Object reply) throws IOException {
        checkFrame(requestField, name, "request", GameProtocolCodec.encode(Map.of("version", 1, "kind", "request",
                "name", name, "id", ID, "connectionId", "a", "body", body)));
        checkFrame(responseField, name, "response", GameProtocolCodec.encode(Map.of("version", 1, "kind", "response",
                "name", name, "id", ID, "connectionId", "a", "ok", true, "body", reply)));
    }

    /** 两端各自编码；可在一次 Java 运行中回读 TS 样本及输出独立 Java 帧。 */
    private static void checkFrame(int field, String name, String kind, byte[] bytes) throws IOException {
        var message = Frame.parseFrom(bytes);
        assertEquals(field, message.getPayloadCase().getNumber());
        assertEquals(name, message.getName());
        assertEquals(kind, message.getKind());
        assertTrue(bytes.length <= GameProtocolCodec.FRAME_LIMIT);
        var value = GameProtocolCodec.decode(bytes);
        assertArrayEquals(bytes, GameProtocolCodec.encode(value));
        String file = name + "-" + kind + ".pb";
        String ts = System.getenv("MXZG_HERO_FASHION_TS_FRAMES");
        String java = System.getenv("MXZG_HERO_FASHION_FRAMES");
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

    /** 真实连接和正式处理器完成四次资产变更、幂等重放与卸下，重连从快照读取，不读库补结果。 */
    @Test
    void socketActivatesEquipsUpgradesAndDecomposes() throws Exception {
        var player = login.login("fashion_" + UUID.randomUUID().toString().substring(0, 12), "local-1");
        String role = player.role().id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10105008,1,5)", HERO, role);
        tx.executeWithoutResult(status -> {
            inventory.credit(role, 906202, 1);
            inventory.credit(role, 906203, 2);
            inventory.credit(role, 906201, 10);
        });
        String token = player.session().accessToken();
        var activate = Map.of("requestId", ID, "itemId", 906202);
        long revision;
        try (var peer = new Peer()) {
            peer.authenticate(token);
            var state = peer.ok("heroFashion.state", Map.of());
            assertEquals(role, state.path("roleId").asString());
            assertTrue(state.path("fashions").isEmpty());
            assertFalse(state.at("/shop/open").asBoolean());
            assertEquals(24, state.at("/shop/minimumLevel").asInt());
            assertEquals(8, state.at("/shop/minimumDay").asInt());
            revision = state.path("assetRevision").asLong();
            var active = peer.ok("heroFashion.activate", activate);
            assertEquals(++revision, active.path("assetRevision").asLong());
            assertEquals(active, peer.ok("heroFashion.activate", activate));
            assertEquals("IDEMPOTENCY_CONFLICT", peer.failure("heroFashion.activate",
                    Map.of("requestId", ID, "itemId", 906203)));
            var equip = peer.ok("heroFashion.equip", Map.of("requestId", id(), "heroId", HERO, "fashionId", SKIN));
            assertEquals(++revision, equip.path("assetRevision").asLong());
            assertEquals(SKIN, hero(peer.snapshot(revision)).path("fashionId").asInt());
            var upgrade = peer.ok("heroFashion.upgrade", Map.of("requestId", id(), "fashionId", SKIN, "expectedLevel", 0));
            assertEquals(++revision, upgrade.path("assetRevision").asLong());
            assertEquals(1, upgrade.path("level").asInt());
            assertEquals(10, upgrade.path("fragments").asInt());
            var salvage = peer.ok("heroFashion.decompose", Map.of("requestId", id(), "itemId", 906203, "quantity", 2));
            assertEquals(++revision, salvage.path("assetRevision").asLong());
            assertEquals(20, salvage.path("fragments").asInt());
            assertEquals(1, peer.ok("heroFashion.state", Map.of()).at("/fashions/0/level").asInt());
        }
        try (var peer = new Peer()) {
            var initial = peer.authenticate(token);
            assertEquals(SKIN, hero(initial).path("fashionId").asInt());
            var off = peer.ok("heroFashion.equip", Map.of("requestId", id(), "heroId", HERO, "fashionId", 0));
            assertEquals(initial.path("revision").asLong() + 1, off.path("assetRevision").asLong());
            assertFalse(hero(peer.snapshot(off.path("assetRevision").asLong())).has("fashionId"));
            assertEquals(SKIN, peer.ok("heroFashion.state", Map.of()).at("/fashions/0/fashionId").asInt());
        }
    }

    /** uint32 的高位在 Java 中表现为负数，不能作为有效的数量、穿戴 ID 或期望等级。 */
    @Test
    void rejectsUnsignedOverflowAndMissingZeroWithoutMutation() throws Exception {
        var player = login.login("badskin_" + UUID.randomUUID().toString().substring(0, 12), "local-1");
        try (var peer = new Peer()) {
            peer.authenticate(player.session().accessToken());
            var state = peer.ok("heroFashion.state", Map.of());
            assertEquals("INVALID_MESSAGE", peer.failure("heroFashion.activate", Map.of("requestId", id(), "itemId", -1)));
            assertEquals("INVALID_MESSAGE", peer.failure("heroFashion.equip",
                    Map.of("requestId", id(), "heroId", HERO, "fashionId", Integer.MIN_VALUE)));
            assertEquals("INVALID_MESSAGE", peer.failure("heroFashion.upgrade",
                    Map.of("requestId", id(), "fashionId", SKIN, "expectedLevel", -1)));
            for (int quantity : List.of(-1, 0)) {
                assertEquals("INVALID_MESSAGE", peer.failure("heroFashion.decompose",
                        Map.of("requestId", id(), "itemId", 906203, "quantity", quantity)));
            }
            assertEquals(state, peer.ok("heroFashion.state", Map.of()));
        }
        assertThrows(com.google.protobuf.UninitializedMessageException.class, () -> GameProtocolCodec.encode(
                Map.of("version", 1, "kind", "request", "name", "heroFashion.equip", "id", ID,
                        "body", Map.of("requestId", ID, "heroId", HERO))));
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
