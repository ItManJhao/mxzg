/** 浮空岛长连接协议验收。独立编码八帧与 TS 逐字节互验，再用真实处理器检查交易和断线重放。 */
package com.funsgamex.mxzg.floating;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.protocol.GameProtocol.*;
import com.funsgamex.mxzg.time.GameClock;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.JsonNode;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:floating_wire;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false",
        "mxzg.arena-maintenance.enabled=false", "mxzg.floating-maintenance.enabled=false"
})
@ActiveProfiles("local")
class FloatingIslandsProtocolTest {
    private static final String ID = "e6f7ac3d-9df6-4eee-8717-93b0e0ffdf47";
    private static final String DAY = "2026-12-29";
    @Autowired private DevelopmentLoginService login;
    @Autowired private MainFormationCommandService formations;
    @Autowired private FloatingIslandsSocketHandler handler;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private GameClock clock;

    /** 验证末档总伤、首次购买的显式零值、64 位资产版本及请求载荷号。 */
    @Test
    void matchesTypeScriptFrames() throws IOException {
        var entry = FloatingIslandsRankEntry.newBuilder().setRank(1).setRoleId("other").setName("浮空").setLevel(150)
                .setHeadId(10).setBorderId(11).setTotalDamage(55_000_000_000L).setBestDamage(50_000_000_000L)
                .setLastDamageAt(1_798_516_800).build();
        var own = FloatingIslandsRankEntry.newBuilder().setRank(2).setRoleId("role").setName("本人").setLevel(85)
                .setHeadId(1).setBorderId(0).setTotalDamage(15_000_000_000L).setBestDamage(10_000_000_000L)
                .setLastDamageAt(1_798_516_810).build();
        var state = FloatingIslandsState.newBuilder().setRoleId("role").setSessionDay(DAY)
                .setStage(2).setStageEndAtSeconds(1_798_552_800).setServerTotalDamage(70_000_000_000L)
                .setOwnTotalDamage(own.getTotalDamage()).setOwnBestDamage(own.getBestDamage())
                .setRemainingAttempts(1).setBoughtCount(0).setMaxBuyCount(10).setNextBuyPrice(100)
                .addTopThree(entry).addTopThree(own).setRequiredRoleLevel(85).setRequiredWorldLevel(1)
                .setAssetRevision(4_294_967_299L).build();
        check(16, "floating.info", "request", Map.of());
        check(445, "floating.info", "response", GameProtocolCodec.tree(state));
        check(446, "floating.challenge", "request", Map.of("requestId", ID, "expectedSessionDay", DAY));
        check(447, "floating.challenge", "response", GameProtocolCodec.tree(FloatingIslandsChallengeReceipt.newBuilder()
                .setRequestId(ID).setSessionDay(DAY).setDamage(5_000_000_000L).setBestDamage(own.getBestDamage())
                .setState(state).addRewards(SmithItemAmount.newBuilder().setItemId(902034).setQuantity(500))
                .setBattleReport(BattleReplay.newBuilder().setSchemaVersion(1).setScenario("floating:" + DAY)
                        .setRounds(15).setOutcome("DEFENDER_WIN")).build()));
        check(448, "floating.buyCount", "request", Map.of("requestId", ID, "expectedSessionDay", DAY,
                "expectedBoughtCount", 0, "expectedPrice", 100));
        check(449, "floating.buyCount", "response", GameProtocolCodec.tree(FloatingIslandsBuyCountReceipt.newBuilder()
                .setRequestId(ID).setSessionDay(DAY).setBoughtCount(1).setPaidDiamonds(100)
                .setState(state.toBuilder().setBoughtCount(1).setRemainingAttempts(2)
                        .setAssetRevision(state.getAssetRevision() + 1)).build()));
        check(450, "floating.rank", "request", Map.of("sessionDay", DAY));
        check(451, "floating.rank", "response", GameProtocolCodec.tree(FloatingIslandsRankState.newBuilder()
                .setRoleId("role").setSessionDay(DAY).setServerTotalDamage(state.getServerTotalDamage())
                .addEntries(entry).addEntries(own).setOwn(own).build()));
        var wrong = Frame.newBuilder().setVersion(1).setName("floating.buyCount").setKind("request")
                .setFloatingIslandsRankRequest(FloatingIslandsRankRequest.newBuilder().setSessionDay(DAY)).build();
        assertThrows(IllegalArgumentException.class, () -> GameProtocolCodec.decode(wrong.toByteArray()));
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
        String ts = System.getenv("MXZG_FLOATING_TS_FRAMES");
        String java = System.getenv("MXZG_FLOATING_FRAMES");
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

    /** 使用真实请求和回执往返，购次后再挑战，重新登录时重放原单不重复扣发。 */
    @Test
    void handlesTypedFramesAndRestoresFrozenReportAfterLogin() throws Exception {
        try {
            clock.setEpochSeconds(Instant.parse("2026-12-29T06:00:00Z").getEpochSecond());
            String account = "floating_" + id().substring(0, 12);
            var player = login.login(account, "local-1");
            String role = player.role().id();
            String hero = id();
            jdbc.update("UPDATE game_role SET role_level=85, diamonds=100 WHERE id=?", role);
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES(?,?,10104004,1,4,0)",
                    hero, role);
            formations.save("Bearer " + player.session().accessToken(), new MainFormationCommandService.Save(
                    id(), 0L, 1, List.of(new Lineup.Slot(2, hero))));
            var info = call(player, "floating.info", Map.of());
            assertEquals(role, info.path("roleId").asString());
            assertEquals(DAY, info.path("sessionDay").asString());
            long revision = info.path("assetRevision").asLong();
            var request = Map.of("requestId", id(), "expectedSessionDay", DAY, "expectedBoughtCount", 0, "expectedPrice", 100);
            var paid = call(player, "floating.buyCount", request);
            assertEquals(4, paid.at("/state/remainingAttempts").asInt());
            assertEquals(++revision, paid.at("/state/assetRevision").asLong());
            var attack = Map.of("requestId", id(), "expectedSessionDay", DAY);
            var report = call(player, "floating.challenge", attack);
            assertEquals(3, report.at("/state/remainingAttempts").asInt());
            assertEquals(++revision, report.at("/state/assetRevision").asLong());
            assertEquals("floating:" + DAY, report.at("/battleReport/scenario").asString());
            assertFalse(report.at("/battleReport/phases").isEmpty());
            assertEquals(902034, report.at("/rewards/0/itemId").asInt());
            assertEquals(500, report.at("/rewards/0/quantity").asInt());
            var rank = call(player, "floating.rank", Map.of());
            assertEquals(role, rank.at("/own/roleId").asString());
            assertEquals(rank, call(player, "floating.rank", Map.of("sessionDay", DAY)));
            var restored = login.login(account, "local-1");
            assertEquals(report, call(restored, "floating.challenge", attack));
            assertEquals(paid, call(restored, "floating.buyCount", request));
            assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM game_floating_request WHERE role_id=?", Integer.class, role));
        } finally {
            clock.reset();
        }
    }

    /** 用连接身份进入真实处理器。仅输出不含会话令牌的响应样本供 TS 回读。 */
    private JsonNode call(DevelopmentLoginService.LoginResult player, String name, Object body) throws Exception {
        String request = id();
        String connection = id();
        var context = new GameSocketContext("Bearer " + player.session().accessToken(), player.role().id(),
                "local-1", connection, request, null);
        byte[] bytes = GameProtocolCodec.encode(Map.of("version", 1, "kind", "request", "name", name, "id", request,
                "connectionId", connection, "body", body));
        var response = handler.handle(context, name, GameProtocolCodec.decode(bytes).path("body"));
        byte[] result = GameProtocolCodec.encode(Map.of("version", 1, "kind", "response", "name", name,
                "id", request, "connectionId", connection, "ok", true, "body", response));
        assertTrue(result.length <= GameProtocolCodec.FRAME_LIMIT);
        String folder = System.getenv("MXZG_FLOATING_FRAMES");
        if (folder != null) {
            Files.write(Files.createDirectories(Path.of(folder, "samples")).resolve(name + ".pb"), result);
        }
        return GameProtocolCodec.decode(result).path("body");
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
