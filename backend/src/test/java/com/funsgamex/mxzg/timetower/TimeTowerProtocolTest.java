/** 时空魔塔长连接验收。独立构造六帧与 TS 逐字节互验，真实处理器覆盖鉴权与断线重放。 */
package com.funsgamex.mxzg.timetower;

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
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:time_tower_wire;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false",
        "mxzg.arena-maintenance.enabled=false", "mxzg.floating-maintenance.enabled=false",
        "mxzg.time-tower-maintenance.enabled=false"
})
@ActiveProfiles("local")
class TimeTowerProtocolTest {
    private static final String ID = "e6f7ac3d-9df6-4eee-8717-93b0e0ffdf47";
    private static final String WEEK = "2026-12-28";
    @Autowired private DevelopmentLoginService login;
    @Autowired private MainFormationCommandService formations;
    @Autowired private TimeTowerSocketHandler handler;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private GameClock clock;

    /** 独立覆盖首个分组的跳关奖励、评分列表、本人榜外名次和 64 位战力与资产版本。 */
    @Test
    void matchesTypeScriptFrames() throws IOException {
        var entry = TimeTowerRankEntry.newBuilder().setRank(1).setRoleId("other").setName("塔主").setLevel(150)
                .setHeadId(10).setBorderId(11).setCurrentLayer(1000).setPower(50_000_000_000L)
                .setReachedAt(1_798_516_800).build();
        var own = TimeTowerRankEntry.newBuilder().setRank(51).setRoleId("role").setName("本人").setLevel(95)
                .setHeadId(1).setBorderId(0).setCurrentLayer(6).setPower(10_000_000_000L)
                .setReachedAt(1_798_516_810).build();
        var state = TimeTowerState.newBuilder().setRoleId("role").setSeasonWeek(WEEK)
                .setStage(2).setStageEndAtSeconds(1_799_003_400).setNextStartAtSeconds(1_799_005_200)
                .setCurrentLayer(6).setMaxLayer(6).setRemainingHearts(0).setMaxHearts(3).setWeekPass(6)
                .addMarks(5).addMarks(1).setRequiredRoleLevel(95).setRequiredWorldLevel(1)
                .setTeamJewelStars(25).setNextRequiredJewelStars(0).setAssetRevision(4_294_967_299L).build();
        check(16, "timeTower.info", "request", Map.of());
        check(452, "timeTower.info", "response", GameProtocolCodec.tree(state));
        check(453, "timeTower.challenge", "request", Map.of("requestId", ID, "expectedSeasonWeek", WEEK, "expectedMission", 2));
        check(454, "timeTower.challenge", "response", GameProtocolCodec.tree(TimeTowerChallengeReceipt.newBuilder()
                .setRequestId(ID).setSeasonWeek(WEEK).setMission(2).setWon(true).setMark(1)
                .setJumpedToMission(6).setJumpedCount(4).setState(state)
                .addRewards(SmithItemAmount.newBuilder().setItemId(902035).setQuantity(50))
                .addJumpRewards(SmithItemAmount.newBuilder().setItemId(902035).setQuantity(200))
                .setBattleReport(BattleReplay.newBuilder().setSchemaVersion(1).setScenario("timetower:2")
                        .setRounds(3).setOutcome("ATTACKER_WIN")).build()));
        check(455, "timeTower.rank", "request", Map.of("seasonWeek", WEEK));
        check(456, "timeTower.rank", "response", GameProtocolCodec.tree(TimeTowerRankState.newBuilder()
                .setRoleId("role").setSeasonWeek(WEEK).addEntries(entry).setOwn(own).build()));
    }

    /** 禁止把查询当作挑战、把响应冒充请求或在空查询体注入角色标识。 */
    @Test
    void rejectsWrongOneofDirectionAndOwnerSpoofing() {
        var wrong = Frame.newBuilder().setVersion(1).setName("timeTower.challenge").setKind("request")
                .setTimeTowerRankRequest(TimeTowerRankRequest.newBuilder().setSeasonWeek(WEEK)).build();
        assertThrows(IllegalArgumentException.class, () -> GameProtocolCodec.decode(wrong.toByteArray()));
        var reversed = wrong.toBuilder().setName("timeTower.rank").setKind("response").setOk(true).build();
        assertThrows(IllegalArgumentException.class, () -> GameProtocolCodec.decode(reversed.toByteArray()));
        assertThrows(IllegalArgumentException.class, () -> GameProtocolCodec.encode(Map.of("version", 1,
                "kind", "request", "name", "timeTower.info", "body", Map.of("roleId", id()))));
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
        String ts = System.getenv("MXZG_TIME_TOWER_TS_FRAMES");
        String java = System.getenv("MXZG_TIME_TOWER_FRAMES");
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

    /** 采用未认证连接探测三个操作，再验证真实败战扣心、榜单归属和重登恢复。 */
    @Test
    void authenticatesRealRequestsAndRestoresFrozenReportAfterLogin() throws Exception {
        try {
            clock.setEpochSeconds(Instant.parse("2026-12-29T06:00:00Z").getEpochSecond());
            String account = "tower_" + id().substring(0, 12);
            var player = login.login(account, "local-1");
            String role = player.role().id();
            String hero = id();
            jdbc.update("UPDATE game_role SET role_level=95 WHERE id=?", role);
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES(?,?,10104004,1,4,0)",
                    hero, role);
            formations.save("Bearer " + player.session().accessToken(), new MainFormationCommandService.Save(
                    id(), 0L, 1, List.of(new Lineup.Slot(2, hero))));
            var attack = Map.of("requestId", id(), "expectedSeasonWeek", WEEK, "expectedMission", 1);
            var ranking = Map.of("seasonWeek", WEEK);
            var unauthenticated = new GameSocketContext("Bearer bad", role, "local-1", id(), id(), null);
            var requests = Map.of("timeTower.info", Map.of(), "timeTower.challenge", attack, "timeTower.rank", ranking);
            assertEquals(requests.keySet(), handler.protocols());
            for (var name : handler.protocols()) {
                var body = GameProtocolCodec.decode(GameProtocolCodec.encode(Map.of("version", 1, "kind", "request",
                        "name", name, "body", requests.get(name)))).path("body");
                var error = assertThrows(ResponseStatusException.class, () -> handler.handle(unauthenticated, name, body));
                assertEquals(401, error.getStatusCode().value());
            }
            var info = call(player, "timeTower.info", Map.of());
            assertEquals(role, info.path("roleId").asString());
            assertEquals(WEEK, info.path("seasonWeek").asString());
            assertEquals(3, info.path("remainingHearts").asInt());
            var invalid = Map.of("requestId", id(), "expectedSeasonWeek", WEEK, "expectedMission", 0);
            assertEquals("TIME_TOWER_INVALID", assertThrows(ResponseStatusException.class,
                    () -> call(player, "timeTower.challenge", invalid)).getReason());
            var report = call(player, "timeTower.challenge", attack);
            assertEquals(role, report.at("/state/roleId").asString());
            assertFalse(report.path("won").asBoolean());
            assertEquals(2, report.at("/state/remainingHearts").asInt());
            assertEquals(info.path("assetRevision").asLong() + 1, report.at("/state/assetRevision").asLong());
            assertEquals("timetower:1", report.at("/battleReport/scenario").asString());
            assertFalse(report.at("/battleReport/phases").isEmpty());
            assertTrue(report.path("rewards").isEmpty());
            assertTrue(report.path("jumpRewards").isEmpty());
            var rank = call(player, "timeTower.rank", ranking);
            assertEquals(role, rank.path("roleId").asString());
            assertEquals(role, rank.at("/own/roleId").asString());
            assertEquals(0, rank.at("/own/rank").asInt());
            var restored = login.login(account, "local-1");
            assertEquals(report, call(restored, "timeTower.challenge", attack));
            assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM game_time_tower_request WHERE role_id=?", Integer.class, role));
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
        String folder = System.getenv("MXZG_TIME_TOWER_FRAMES");
        if (folder != null) {
            Files.write(Files.createDirectories(Path.of(folder, "samples")).resolve(name + ".pb"), result);
        }
        return GameProtocolCodec.decode(result).path("body");
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
