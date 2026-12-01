/**
 * 酒馆派遣的真实 WebSocket 验收。通过隔离 H2 检查等级门槛、任务接取、刷新、重连和领赏。
 * 仅使用独立测试角色和时钟准备数据，发奖与每日进度由真实玩家命令产生。
 */
package com.funsgamex.mxzg;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.time.GameClock;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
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
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
class TavernDispatchSocketTest {
    /** 当前测试类独占的随机内存库，与日常开发机数据库隔离。 */
    private static final String DATABASE_URL = "jdbc:h2:mem:tavern_dispatch_" + UUID.randomUUID()
            + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1";

    /** 上海时间当天上午，确保两小时的测试任务在当天完成。 */
    private static final long START_AT = Instant.parse("2026-12-01T02:00:00Z").getEpochSecond();

    /** 真实连接只访问 Spring 分配给当前隔离实例的端口。 */
    @LocalServerPort
    private int port;

    /** 为当前测试创建独立角色和登录凭证。 */
    @Autowired
    private DevelopmentLoginService login;

    /** 只用于放置等级、阵营和余额夹具及核对真实事务的结果。 */
    @Autowired
    private JdbcTemplate jdbc;

    /** 推进当前测试实例的服务端时间，结束后恢复。 */
    @Autowired
    private GameClock clock;

    /** 明确设置独立库地址，避免测试依赖活动开发机数据。 */
    @DynamicPropertySource
    static void isolatedDatabase(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> DATABASE_URL);
    }

    /** 12 级前拒绝开窗，开窗后派遣、刷新、重连和领取走完整二进制链路。 */
    @Test
    void dispatchPersistsAcrossRefreshAndReconnectThenGrantsExactlyOnce() throws Exception {
        clock.setEpochSeconds(START_AT);
        try {
            var player = login.login("dispatch_" + UUID.randomUUID().toString().substring(0, 12));
            String roleId = player.role().id();
            String token = player.session().accessToken();
            jdbc.update("UPDATE game_role SET role_level=11 WHERE id=?", roleId);
            try (var locked = new Peer()) {
                locked.authenticate(token);
                assertFalse(locked.request("tavern.dispatch.list", Map.of()).path("ok").asBoolean());
            }

            jdbc.update("UPDATE game_role SET role_level=12,goddess_vip=4 WHERE id=?", roleId);
            var heroIds = List.of(createHero(roleId, 10203003, 3), createHero(roleId, 10204004, 4));
            Map<String, Object> order;
            JsonNode firstReceipt;
            long finish;
            String taskId;
            int itemId;
            long quantity;
            try (var first = new Peer()) {
                first.authenticate(token);
                jdbc.update("UPDATE game_tavern_point SET adventure_count=8000 WHERE role_id=?", roleId);
                JsonNode initial = body(first.request("tavern.dispatch.list", Map.of()));
                assertEquals(roleId, initial.path("roleId").asString());
                assertEquals(5, initial.path("tasks").size());
                assertEquals(3, initial.path("freeRefreshes").asInt());
                assertDailyProgress(first, 0);

                JsonNode task = initial.path("tasks").valueStream()
                        .filter(row -> row.path("configId").asInt() == 5).findFirst().orElseThrow();
                taskId = task.path("taskId").asString();
                itemId = task.at("/rewards/0/itemId").asInt();
                quantity = task.at("/rewards/0/quantity").asLong();
                assertEquals(900701, itemId);
                assertEquals(1, quantity);
                assertEquals(0, task.path("endsAt").asLong());
                var invalidStart = first.request("tavern.dispatch.start",
                        Map.of("requestId", uuid(), "taskId", taskId, "heroIds",
                                List.of(heroIds.getFirst(), heroIds.getFirst())));
                assertFalse(invalidStart.path("ok").asBoolean());
                assertEquals(8000, pointBalance(roleId));

                order = Map.of("requestId", uuid(), "taskId", taskId, "heroIds", heroIds);
                firstReceipt = body(first.request("tavern.dispatch.start", order));
                JsonNode running = findTask(firstReceipt.path("state"), taskId);
                finish = running.path("endsAt").asLong();
                assertTrue(finish >= START_AT + task.path("durationSeconds").asLong());
                assertEquals(heroIds.stream().sorted().toList(),
                        running.path("heroIds").valueStream().map(JsonNode::asString).toList());
                assertEquals(8000 - task.path("pointCost").asLong(), pointBalance(roleId));
                assertDailyProgress(first, 1);

                var earlyClaim = first.request("tavern.dispatch.claim",
                        Map.of("requestId", uuid(), "taskId", taskId));
                assertFalse(earlyClaim.path("ok").asBoolean());
                var refresh = Map.of("requestId", uuid(), "expectedRevision", firstReceipt.path("assetRevision").asLong());
                JsonNode refreshed = body(first.request("tavern.dispatch.refresh", refresh));
                JsonNode refreshedState = refreshed.path("state");
                assertEquals(2, refreshedState.path("freeRefreshes").asInt());
                assertEquals(finish, findTask(refreshedState, taskId).path("endsAt").asLong());
                assertEquals(refreshed, body(first.request("tavern.dispatch.refresh", refresh)));
            }

            try (var restored = new Peer()) {
                assertVipFourDispatchProgress(restored.authenticate(token), 0);
                var state = body(restored.request("tavern.dispatch.list", Map.of()));
                assertEquals(finish, findTask(state, taskId).path("endsAt").asLong());
                assertEquals(firstReceipt, body(restored.request("tavern.dispatch.start", order)));
                assertDailyProgress(restored, 1);

                clock.setEpochSeconds(finish + 1);
                long before = itemQuantity(roleId, itemId);
                var claim = Map.of("requestId", uuid(), "taskId", taskId);
                JsonNode response = restored.request("tavern.dispatch.claim", claim);
                JsonNode awarded = body(response);
                assertTrue(awarded.has("rewardNotice"));
                assertEquals(before + quantity, itemQuantity(roleId, itemId));
                assertFalse(awarded.at("/state/tasks").valueStream()
                        .anyMatch(task -> task.path("taskId").asString().equals(taskId)));
                assertEquals(awarded, body(restored.request("tavern.dispatch.claim", claim)));
                assertFalse(restored.request("tavern.dispatch.claim",
                        Map.of("requestId", uuid(), "taskId", taskId)).path("ok").asBoolean());
                assertEquals(before + quantity, itemQuantity(roleId, itemId));
                assertDailyProgress(restored, 1);
                Files.write(Path.of("target", "tavern-dispatch-claim.pb"), GameProtocolCodec.encode(response));
            }
        } finally {
            clock.reset();
        }
    }

    /** 四星和六星照常推进每日，只有恰好五星推进 VIP4 契约。 */
    @Test
    void onlyFiveStarDispatchCountsForVipFour() throws Exception {
        clock.setEpochSeconds(START_AT);
        try {
            var player = login.login("dispatch_" + UUID.randomUUID().toString().substring(0, 12));
            String roleId = player.role().id();
            String token = player.session().accessToken();
            jdbc.update("UPDATE game_role SET role_level=12,goddess_vip=4 WHERE id=?", roleId);
            var fourStarTeam = List.of(createHero(roleId, 10305006, 5), createHero(roleId, 10405004, 5),
                    createHero(roleId, 10405005, 5));
            var sixStarTeam = List.of(createHero(roleId, 10205007, 6), createHero(roleId, 10305007, 5),
                    createHero(roleId, 10305008, 5));
            var fiveStarTeam = List.of(createHero(roleId, 10205006, 5), createHero(roleId, 10105006, 5),
                    createHero(roleId, 10105007, 5));

            try (var peer = new Peer()) {
                peer.authenticate(token);
                jdbc.update("UPDATE game_tavern_point SET adventure_count=12000 WHERE role_id=?", roleId);
                body(peer.request("tavern.dispatch.list", Map.of()));
                // 用两条真实配置替换隔离货架上的待派遣行，免去反复随机刷新。
                assertEquals(1, jdbc.update("UPDATE game_tavern_dispatch SET config_id=52 WHERE role_id=? AND config_id=30",
                        roleId));
                assertEquals(1, jdbc.update("UPDATE game_tavern_dispatch SET config_id=40 WHERE role_id=? AND config_id=11",
                        roleId));
                dispatchOffer(peer, 28, 4, fourStarTeam);
                dispatchOffer(peer, 52, 6, sixStarTeam);
                assertDailyProgress(peer, 2);
            }
            try (var peer = new Peer()) {
                assertVipFourDispatchProgress(peer.authenticate(token), 0);
                var prematureClaim = peer.request("vip.claim", Map.of("requestId", uuid(), "taskId", 101800));
                assertEquals("VIP_TASK_NOT_REACHED", prematureClaim.at("/error/code").asString());
                dispatchOffer(peer, 40, 5, fiveStarTeam);
                assertDailyProgress(peer, 3);
            }
            try (var peer = new Peer()) {
                assertVipFourDispatchProgress(peer.authenticate(token), 1);
                long diamondsBefore = diamondBalance(roleId);
                var claim = Map.of("requestId", uuid(), "taskId", 101800);
                var receipt = body(peer.request("vip.claim", claim));
                assertEquals(101800, receipt.path("taskId").asInt());
                assertEquals(diamondsBefore + 50, diamondBalance(roleId));
                assertEquals(receipt, body(peer.request("vip.claim", claim)));
                assertEquals(diamondsBefore + 50, diamondBalance(roleId));
            }
        } finally {
            clock.reset();
        }
    }

    /** 从真实列表选定指定星级任务并经玩家命令提交派遣。 */
    private static void dispatchOffer(Peer peer, int configId, int stars, List<String> heroIds) throws Exception {
        var state = body(peer.request("tavern.dispatch.list", Map.of()));
        var offer = state.path("tasks").valueStream().filter(row -> row.path("configId").asInt() == configId)
                .findFirst().orElseThrow();
        assertEquals(stars, offer.path("stars").asInt());
        body(peer.request("tavern.dispatch.start",
                Map.of("requestId", uuid(), "taskId", offer.path("taskId").asString(), "heroIds", heroIds)));
    }

    /** 从鉴权快照读契约号 101800 的持久计数。 */
    private static void assertVipFourDispatchProgress(JsonNode initial, int progress) {
        assertEquals(4, initial.at("/vip/level").asInt());
        var mission = initial.at("/vip/tasks").valueStream().filter(task -> task.path("id").asInt() == 101800)
                .findFirst().orElseThrow();
        assertEquals(progress, mission.path("progress").asInt(-1));
    }

    /** 准备任一测试所需的英雄归属和基础星级，返回要提交给玩家协议的实例 ID。 */
    private String createHero(String roleId, int templateId, int star) {
        String id = uuid();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,1,?,0)",
                id, roleId, templateId, star);
        return id;
    }

    /** 校验日常任务 11 只按成功派遣次数推进，并可跳转真实入口。 */
    private static void assertDailyProgress(Peer peer, int progress) throws Exception {
        JsonNode state = body(peer.request("quest.list", Map.of()));
        var mission = state.path("daily").valueStream()
                .filter(task -> task.path("id").asInt() == 11).findFirst().orElseThrow();
        assertEquals(progress, mission.path("current").asInt());
        assertEquals("main_pub_task", mission.path("destination").asString());
    }

    /** 读取服务端持久余额，用于排查失败、重放时是否误扣。 */
    private long pointBalance(String roleId) {
        return jdbc.queryForObject("SELECT adventure_count FROM game_tavern_point WHERE role_id=?",
                Long.class, roleId);
    }

    /** 从普通库存核对领奖前后同一物品的总数。 */
    private long itemQuantity(String roleId, int itemId) {
        return jdbc.queryForObject("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=?",
                Long.class, roleId, itemId);
    }

    /** 从角色钱包读取钻石，验证 VIP 发奖和重放各自的实际影响。 */
    private long diamondBalance(String roleId) {
        return jdbc.queryForObject("SELECT diamonds FROM game_role WHERE id=?", Long.class, roleId);
    }

    /** 按持久任务 ID 找到当前货架记录。 */
    private static JsonNode findTask(JsonNode state, String taskId) {
        return state.path("tasks").valueStream()
                .filter(row -> row.path("taskId").asString().equals(taskId)).findFirst().orElseThrow();
    }

    /** 提取成功回包正文，失败时只报告错误字段。 */
    private static JsonNode body(JsonNode reply) {
        assertTrue(reply.path("ok").asBoolean(), () -> reply.path("error").toString());
        return reply.path("body");
    }

    /** 隔离资源和业务请求使用已有 UUID 格式。 */
    private static String uuid() {
        return UUID.randomUUID().toString();
    }

    /** 单个真实二进制连接，逐帧组装文本业务契约对应的 Protobuf 响应。 */
    private final class Peer implements WebSocket.Listener, AutoCloseable {
        /** 回环连接使用独立 HTTP 握手客户端。 */
        private final HttpClient client = HttpClient.newHttpClient();

        /** 网络线程交付的完整帧，测试线程逐次消费。 */
        private final BlockingQueue<byte[]> frames = new LinkedBlockingQueue<>();

        /** 分片缓冲，收完一帧后立即清空。 */
        private final ByteArrayOutputStream fragment = new ByteArrayOutputStream();

        /** 本次会话的真实 WebSocket，关闭后创建新连接验证重载。 */
        private final WebSocket socket;

        /** 认证响应分配的连接 ID，重新连接后从新首包取得。 */
        private String connectionId;

        /** 使用生产子协议连接当前独立测试实例。 */
        private Peer() {
            socket = client.newWebSocketBuilder().subprotocols(GameProtocolCodec.SUBPROTOCOL)
                    .connectTimeout(Duration.ofSeconds(5))
                    .buildAsync(URI.create("ws://127.0.0.1:" + port + "/api/v1/game/socket"), this).join();
        }

        /** 首帧就绪后继续允许服务端返回业务消息。 */
        @Override
        public void onOpen(WebSocket opened) {
            opened.request(1);
        }

        /** 合并同一二进制消息的分片，最后一片到达时入队。 */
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

        /** 旧凭证只用于鉴权，返回重新取得的权威资产首包。 */
        private JsonNode authenticate(String token) throws Exception {
            JsonNode accepted = body(request("session.authenticate",
                    Map.of("accessToken", token, "clientInstanceId", uuid())));
            connectionId = accepted.path("connectionId").asString();
            return accepted.path("initial");
        }

        /** 提交一条业务帧，跳过此前的服务端事件并按请求 ID 验证响应。 */
        private JsonNode request(String name, Map<String, ?> payload) throws Exception {
            String frameId = uuid();
            var request = new LinkedHashMap<String, Object>(Map.of("version", 1, "kind", "request",
                    "name", name, "id", frameId, "body", payload));
            if (connectionId != null) {
                request.put("connectionId", connectionId);
            }
            socket.sendBinary(ByteBuffer.wrap(GameProtocolCodec.encode(request)), true).get(5, TimeUnit.SECONDS);
            JsonNode frame;
            do {
                byte[] wire = frames.poll(5, TimeUnit.SECONDS);
                assertNotNull(wire, "酒馆 WS 未收到真实回包 " + name);
                frame = GameProtocolCodec.decode(wire);
            } while (frame.path("kind").asString().equals("event"));
            assertEquals("response", frame.path("kind").asString());
            assertEquals(frameId, frame.path("id").asString());
            return frame;
        }

        /** 销毁本连接和 HTTP 握手客户端，恢复连接必须创建独立 Peer。 */
        @Override
        public void close() {
            socket.abort();
            client.close();
        }
    }
}
