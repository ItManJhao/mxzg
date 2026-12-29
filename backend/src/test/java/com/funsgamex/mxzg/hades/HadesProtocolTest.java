/** 冥域魔都协议双向字节契约及隔离服长连接实测，验证战报、断线回执和两类资产通知。 */
package com.funsgamex.mxzg.hades;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.*;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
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
        "spring.datasource.url=jdbc:h2:mem:hades_wire;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class HadesProtocolTest {
    private static final String ID = "e6f7ac3d-9df6-4eee-8717-93b0e0ffdf47";
    @LocalServerPort private int port;
    @Autowired private DevelopmentLoginService login;
    @Autowired private InventoryService inventory;
    @Autowired private MainFormationCommandService formations;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;

    /** 四对协议含显式零值、超 32 位战力和版本、榜外本人及 30 回合战报。 */
    @Test
    void matchesTypeScriptFrames() throws IOException {
        var state = HadesState.newBuilder().setRoleId("role").setDomain1Floor(1)
                .setDomain1ReachedAt(1_812_345_678).setDomain1Power(5_000_000_000L)
                .setDomain2Floor(0).setDomain2ReachedAt(0).setDomain2Power(0)
                .setSweepCount(0).setMaxSweepCount(6).setResetAtSeconds(1_812_384_000)
                .setRequiredRoleLevel(140).setRequiredWorldLevel(1).setAssetRevision(4_294_967_299L).build();
        check(16, "hades.info", "request", Map.of());
        check(438, "hades.info", "response", GameProtocolCodec.tree(state));
        check(439, "hades.challenge", "request", Map.of("requestId", ID, "domain", 1, "expectedFloor", 1));
        check(440, "hades.challenge", "response", GameProtocolCodec.tree(HadesChallengeReceipt.newBuilder()
                .setRequestId(ID).setDomain(1).setFloor(1).setWon(true).setFirstClear(true).setState(state)
                .addRewards(item(901904, 1)).addRewards(item(906201, 10)).addRewards(item(1031001, 1))
                .setBattleReport(BattleReplay.newBuilder().setSchemaVersion(1).setScenario("hades:1:1")
                        .setRounds(30).setOutcome("ATTACKER_WIN")).build()));
        check(441, "hades.sweep", "request", Map.of("requestId", ID, "domain", 1, "expectedSweepCount", 0));
        check(442, "hades.sweep", "response", GameProtocolCodec.tree(HadesSweepReceipt.newBuilder()
                .setRequestId(ID).setDomain(1).setSweptFloor(1).setSweepCount(1).setState(state.toBuilder().setSweepCount(1))
                .addRewards(item(1031001, 1)).addRewards(item(904001, 1)).addRewards(item(904201, 1)).build()));
        check(443, "hades.rank", "request", Map.of("domain", 2));
        check(444, "hades.rank", "response", GameProtocolCodec.tree(HadesRankState.newBuilder()
                .setRoleId("role").setDomain(2)
                .addEntries(HadesRankEntry.newBuilder().setRank(1).setRoleId("other").setName("魔都").setLevel(150)
                        .setHeadId(10).setBorderId(11).setFloor(12).setPower(6_000_000_000L).setReachedAt(1_812_345_000))
                .setOwn(HadesRankEntry.newBuilder().setRank(0).setRoleId("role").setName("本人").setLevel(140)
                        .setHeadId(1).setBorderId(0).setFloor(0).setPower(0).setReachedAt(0)).build()));
        var wrong = Frame.newBuilder().setVersion(1).setName("hades.sweep").setKind("request")
                .setHadesRankRequest(HadesRankRequest.newBuilder().setDomain(1)).build();
        assertThrows(IllegalArgumentException.class, () -> GameProtocolCodec.decode(wrong.toByteArray()));
    }

    private static SmithItemAmount item(int id, int count) {
        return SmithItemAmount.newBuilder().setItemId(id).setQuantity(count).build();
    }

    /** 独立从本端生成标准帧，可选比对 TS 导出，再输出供 TS 回读的 Java 结果。 */
    private static void check(int field, String name, String kind, Object body) throws IOException {
        var frame = new HashMap<String, Object>(Map.of("name", name, "kind", kind, "version", 1,
                "id", ID, "connectionId", "a", "body", body));
        if (kind.equals("response")) {
            frame.put("ok", true);
        }
        byte[] bytes = GameProtocolCodec.encode(frame);
        assertEquals(field, Frame.parseFrom(bytes).getPayloadCase().getNumber());
        assertArrayEquals(bytes, GameProtocolCodec.encode(GameProtocolCodec.decode(bytes)));
        String file = name + "-" + kind + ".pb";
        String ts = System.getenv("MXZG_HADES_TS_FRAMES");
        String java = System.getenv("MXZG_HADES_FRAMES");
        if (ts != null) {
            byte[] original = Files.readAllBytes(Path.of(ts, file));
            assertArrayEquals(bytes, original, file);
            assertEquals(GameProtocolCodec.decode(bytes), GameProtocolCodec.decode(original));
        }
        if (java != null) {
            var folder = Files.createDirectories(Path.of(java));
            assertTrue(ts == null || !Files.isSameFile(folder, Path.of(ts)));
            Files.write(folder.resolve(file), bytes);
        }
    }

    /** 隔离角色以弱阵挑战；另在域二预置已通第一层，走实际扫荡并在重连后重放两笔旧单。 */
    @Test
    void playsLossAndSweepsWithoutDuplicatingNotificationsAfterReconnect() throws Exception {
        var player = login.login("hades_" + id().substring(0, 12), "local-1");
        String token = player.session().accessToken();
        String role = player.role().id();
        String hero = id();
        jdbc.update("UPDATE game_role SET role_level=140 WHERE id=?", role);
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES(?,?,10104004,1,4,0)",
                hero, role);
        formations.save("Bearer " + token, new MainFormationCommandService.Save(id(), 0L, 1,
                List.of(new Lineup.Slot(2, hero))));
        tx.executeWithoutResult(status -> {
            inventory.credit(role, 901826, 2);
            inventory.credit(role, 901827, 1);
        });
        var challenge = Map.of("requestId", id(), "domain", 1, "expectedFloor", 1);
        var sweep = Map.of("requestId", id(), "domain", 2, "expectedSweepCount", 0);
        JsonNode loss;
        JsonNode swept;
        try (var peer = new Peer(token)) {
            var info = peer.ok("hades.info", Map.of());
            assertEquals(role, info.path("roleId").asString());
            long revision = info.path("assetRevision").asLong();
            loss = peer.ok("hades.challenge", challenge);
            assertFalse(loss.path("won").asBoolean());
            assertEquals(0, loss.at("/state/domain1Floor").asInt());
            assertEquals(++revision, loss.at("/state/assetRevision").asLong());
            assertEquals("hades:1:1", loss.at("/battleReport/scenario").asString());
            assertFalse(loss.at("/battleReport/phases").isEmpty());
            peer.event("state.changed", "revision", revision);
            jdbc.update("UPDATE game_hades_role SET domain2_floor=1, domain2_power=150, domain2_reached_at=1 WHERE role_id=?", role);
            var rank = peer.ok("hades.rank", Map.of("domain", 2));
            assertEquals(role, rank.at("/own/roleId").asString());
            assertEquals(1, rank.at("/own/rank").asInt());
            swept = peer.ok("hades.sweep", sweep);
            assertEquals(1, swept.path("sweepCount").asInt());
            assertEquals(++revision, swept.at("/state/assetRevision").asLong());
            assertEquals(3, swept.path("rewards").size());
            peer.event("state.changed", "revision", revision);
            assertEquals("POPUP", peer.event("reward.granted", "assetRevision", revision).path("mode").asString());
            assertEquals(1, peer.count("reward.granted"));
        }
        try (var peer = new Peer(token)) {
            assertEquals(loss, peer.ok("hades.challenge", challenge));
            assertEquals(swept, peer.ok("hades.sweep", sweep));
            assertEquals(swept.path("state"), peer.ok("hades.info", Map.of()));
            assertEquals(0, peer.count("reward.granted"));
            assertEquals(0, peer.count("state.changed"));
        }
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    /** 只保留测试连接中的二进制消息。推送可先于响应到达，按资产版本独立匹配。 */
    private final class Peer implements WebSocket.Listener, AutoCloseable {
        private final HttpClient client = HttpClient.newHttpClient();
        private final BlockingQueue<byte[]> incoming = new LinkedBlockingQueue<>();
        private final ByteArrayOutputStream fragments = new ByteArrayOutputStream();
        private final List<JsonNode> events = new ArrayList<>();
        private final WebSocket socket;
        private final String connection;

        Peer(String token) throws Exception {
            socket = client.newWebSocketBuilder().subprotocols(GameProtocolCodec.SUBPROTOCOL)
                    .buildAsync(URI.create("ws://127.0.0.1:" + port + "/api/v1/game/socket"), this)
                    .get(10, TimeUnit.SECONDS);
            connection = ok("session.authenticate", Map.of("clientInstanceId", id(), "accessToken", token))
                    .path("connectionId").asString();
        }

        @Override
        public CompletionStage<?> onBinary(WebSocket ws, ByteBuffer data, boolean last) {
            byte[] part = new byte[data.remaining()];
            data.get(part);
            fragments.writeBytes(part);
            if (last) {
                incoming.add(fragments.toByteArray());
                fragments.reset();
            }
            ws.request(1);
            return null;
        }

        private JsonNode receive() throws Exception {
            var bytes = incoming.poll(15, TimeUnit.SECONDS);
            assertNotNull(bytes, "二进制帧超时");
            var frame = GameProtocolCodec.decode(bytes);
            if (frame.path("kind").asString().equals("event")) {
                events.add(frame);
            }
            return frame;
        }

        private JsonNode ok(String name, Object body) throws Exception {
            String request = id();
            var frame = new HashMap<String, Object>(Map.of("name", name, "kind", "request", "version", 1,
                    "id", request, "body", body));
            if (connection != null) {
                frame.put("connectionId", connection);
            }
            socket.sendBinary(ByteBuffer.wrap(GameProtocolCodec.encode(frame)), true).get(10, TimeUnit.SECONDS);
            var reply = receive();
            while (reply.path("kind").asString().equals("event")) {
                reply = receive();
            }
            assertEquals(request, reply.path("id").asString());
            assertEquals(name, reply.path("name").asString());
            assertTrue(reply.path("ok").asBoolean(), name + " " + reply.at("/error/code").asString());
            return reply.path("body");
        }

        private long count(String name) {
            return events.stream().filter(event -> name.equals(event.path("name").asString())).count();
        }

        private JsonNode event(String name, String field, long revision) throws Exception {
            while (true) {
                for (var event : events) {
                    if (name.equals(event.path("name").asString()) && event.path("body").path(field).asLong() == revision) {
                        return event.path("body");
                    }
                }
                receive();
            }
        }

        @Override
        public void close() {
            socket.abort();
            client.close();
        }
    }
}
