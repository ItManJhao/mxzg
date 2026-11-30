/**
 * 公会战首期隔离验收。以可控上海时钟和真实数据库名册运行匹配，
 * 并用真实认证 WebSocket 复核冻结对手及二进制快照。
 */
package com.funsgamex.mxzg.guild;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import com.funsgamex.mxzg.server.ServerCatalog;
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
import java.util.List;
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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:guild_war_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.websocket.enabled=true",
        "mxzg.gm.enabled=false", "mxzg.guild-war-maintenance.enabled=false"
})
@ActiveProfiles("local")
class GuildWarMatchingTest {
    /** 该组用例统一从上海周二零点开始。 */
    private static final long TUESDAY = Instant.parse("2026-11-30T16:00:00Z").getEpochSecond();
    /** 精确到自然日边界的固定测试区间，测试日期没有夏令时。 */
    private static final long DAY = 86400L;

    /** 测试容器使用实际 WebSocket 随机端口。 */
    @LocalServerPort private int port;
    /** 装配真实匹配逻辑。 */
    @Autowired private GuildWarService wars;
    /** 只在这里写测试区服、会籍和近期活动。 */
    @Autowired private JdbcTemplate jdbc;
    /** 为测试玩家创建可实际鉴权的账号。 */
    @Autowired private DevelopmentLoginService login;
    /** 测试期间推进实际活动时钟，最后还原。 */
    @Autowired private GameClock clock;
    /** 模拟等锁时仍通过同样的数据库事务代理执行匹配。 */
    @Autowired private PlatformTransactionManager transactions;
    /** 复用生产公会准入，等锁用例不修改这些服务。 */
    @Autowired private GuildService guildAccess;
    /** 复用生产会籍仓储，等锁用例不写入真实成员。 */
    @Autowired private GuildRepository guilds;

    /** 保存测试公会与可登录的会长，也用于后续冻结名册验证。 */
    private record Fixture(String guildId, DevelopmentLoginService.LoginResult leader) {
        /** 当前测试公会会长的持久角色 ID。 */
        String roleId() { return leader.role().id(); }
    }

    /** 匹配、冻结、历史避让、阶段切换和配对会籍保护都走生产服务。 */
    @Test
    void freezesPairsByesAndEligibilityAcrossTwoMatchDays() throws Exception {
        clock.setEpochSeconds(TUESDAY);
        try {
            long openedAt = TUESDAY - 3 * DAY + 3600;
            jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id IN ('local-1','local-2')", openedAt);
            addServer("war-outer", "outside", openedAt);
            addServer("war-new", "local", TUESDAY - DAY);
            var strong = guild("local-1", "甲", 5, 5, 1200);
            var peer = guild("local-2", "乙", 5, 5, 1000);
            var last = guild("local-1", "丙", 5, 5, 800);
            var fallback = guild("local-2", "丁", 3, 1, 100);
            var inactive = guild("local-1", "戊", 5, 0, 10);
            var outside = guild("war-outer", "外组", 5, 5, 9000);
            var unopened = guild("war-new", "新服", 5, 5, 9001);
            assertEquals("MATCHING", wars.info(strong.roleId()).matchStatus());
            assertEquals("LOCKED", wars.info(unopened.roleId()).stage());
            assertEquals(TUESDAY + 2 * DAY, wars.info(unopened.roleId()).nextStageTime());
            wars.matchCurrentRound();

            assertPair(strong, peer, 5);
            assertPair(peer, strong, 5);
            assertPair(last, fallback, 5);
            assertPair(fallback, last, 1);
            assertEquals("INACTIVE", wars.info(inactive.roleId()).matchStatus());
            var bye = wars.info(outside.roleId());
            assertEquals("BYE", bye.matchStatus());
            assertFalse(bye.eligibleMember());
            assertEquals(0, jdbc.queryForObject(
                    "SELECT COUNT(*) FROM game_guild_war_entry WHERE guild_id=?", Integer.class, unopened.guildId()));

            var afterMatch = member("local-1", strong.guildId(), TUESDAY + 1, 9999, TUESDAY);
            jdbc.update("UPDATE game_role SET current_main_power=9000,last_active_at_seconds=1 WHERE id=?", peer.roleId());
            wars.matchCurrentRound();
            assertFalse(wars.info(afterMatch.role().id()).eligibleMember());
            assertEquals(5, wars.info(strong.roleId()).activeMembers());
            assertEquals(5000, wars.info(strong.roleId()).opponent().power());
            assertEquals(6, jdbc.queryForObject("SELECT COUNT(*) FROM game_guild_war_entry", Integer.class));
            assertSocketState(peer, strong);

            clock.setEpochSeconds(TUESDAY + 19 * 3600);
            assertEquals("ADJUST", wars.info(strong.roleId()).stage());
            assertEquals(TUESDAY + 20 * 3600, wars.info(strong.roleId()).nextStageTime());
            clock.setEpochSeconds(TUESDAY + 20 * 3600);
            assertEquals("FIGHTING", wars.info(strong.roleId()).stage());
            assertEquals(TUESDAY + DAY, wars.info(strong.roleId()).nextStageTime());
            var leave = new GuildService.Command(UUID.randomUUID().toString(), GuildService.Action.LEAVE,
                    strong.guildId(), null, null, null);
            var held = assertThrows(ResponseStatusException.class,
                    () -> guildAccess.change(afterMatch.role().id(), leave));
            assertEquals("GUILD_WAR_LEAVE_LOCKED", held.getReason());
            clock.setEpochSeconds(TUESDAY + DAY);
            assertEquals("REST", wars.info(strong.roleId()).stage());
            assertEquals(TUESDAY + 2 * DAY, wars.info(strong.roleId()).nextStageTime());
            new TransactionTemplate(transactions).executeWithoutResult(status -> {
                assertEquals(null, guildAccess.change(afterMatch.role().id(), leave).guild());
                status.setRollbackOnly();
            });

            clock.setEpochSeconds(TUESDAY + 2 * DAY);
            // 保留开服前公会的真实角色，但本轮不与该组争夺回避历史对手的断言。
            jdbc.update("UPDATE game_server SET enabled=FALSE WHERE id='war-new'");
            jdbc.update("UPDATE game_role SET current_main_power=1000,last_active_at_seconds=? WHERE id=?",
                    TUESDAY, peer.roleId());
            wars.matchCurrentRound();
            assertPair(strong, last, 6);
            assertEquals(5, jdbc.queryForObject("SELECT COUNT(*) FROM game_guild_war_member WHERE guild_id=? AND start_at=?",
                    Integer.class, strong.guildId(), TUESDAY));
            assertEquals(6, jdbc.queryForObject("SELECT COUNT(*) FROM game_guild_war_member WHERE guild_id=? AND start_at=?",
                    Integer.class, strong.guildId(), TUESDAY + 2 * DAY));
        } finally {
            clock.reset();
        }
    }

    /** 区组等待轮次锁跨到 19:00 后，不能再冻结名单或提交成功对阵。 */
    @Test
    void skipsMatchingWhenLockReturnsAfterPreparationDeadline() {
        String serverId = "war-local";
        var servers = mock(ServerCatalog.class);
        var repository = mock(GuildWarRepository.class);
        var key = new GuildWarRepository.RoundKey("test", TUESDAY);
        when(servers.list()).thenReturn(List.of(
                new ServerCatalog.Server(serverId, key.groupId(), "测试区", "测试区服", true, null)));
        when(repository.openedAt(serverId)).thenReturn(TUESDAY - 4 * DAY);
        when(repository.claimRound(key)).thenAnswer(ignored -> {
            clock.setEpochSeconds(TUESDAY + 19 * 3600);
            return true;
        });
        var service = new GuildWarService(guildAccess, guilds, repository, mock(GuildWarLineupService.class),
                mock(GuildWarBattleService.class), mock(GuildWarRewardService.class), servers, clock, transactions);
        clock.setEpochSeconds(TUESDAY + 18 * 3600 + 58 * 60);
        try {
            service.matchCurrentRound();
            verify(repository).claimRound(key);
            verify(repository, never()).members(anyString(), anyList(), anyLong());
            verify(repository, never()).finishRound(any(), anyLong());
        } finally {
            clock.reset();
        }
    }

    /** 直接比较持久读模型中的对手和名单资格。 */
    private void assertPair(Fixture own, Fixture rival, int active) {
        var view = wars.info(own.roleId());
        assertEquals("PREPARE", view.stage());
        assertEquals("MATCHED", view.matchStatus());
        assertEquals(active, view.activeMembers());
        assertTrue(view.eligibleMember());
        assertNotNull(view.opponent());
        assertEquals(rival.guildId(), view.opponent().guildId());
    }

    /** 登记同库启用的真实测试区服，通用开发登录随后验证区服归属。 */
    private void addServer(String serverId, String region, long openedAt) {
        jdbc.update("""
                INSERT INTO game_server(id,region_id,region_name,server_name,enabled,opened_at_seconds)
                VALUES (?,?,?,?,TRUE,?)
                """, serverId, region, region, serverId, openedAt);
    }

    /** 创建测试公会和指定人数，只有布置到时窗内的玩家计入活跃。 */
    private Fixture guild(String server, String name, int members, int active, int power) {
        var leader = player(server, power, active > 0 ? TUESDAY : TUESDAY - 3 * DAY);
        String guildId = id();
        jdbc.update("""
                INSERT INTO game_guild(id,server_id,name,name_key,description,leader_role_id,created_at_seconds,badge_id)
                VALUES (?,?,?,?,?,?,?,?)
                """, guildId, server, name, name, "", leader.role().id(), TUESDAY - 999, 2);
        jdbc.update("INSERT INTO game_guild_member(role_id,guild_id,joined_at_seconds) VALUES (?,?,?)",
                leader.role().id(), guildId, TUESDAY - 999);
        for (int index = 1; index < members; index++) {
            member(server, guildId, TUESDAY - 999, power, index < active ? TUESDAY : TUESDAY - 3 * DAY);
        }
        return new Fixture(guildId, leader);
    }

    /** 添加拥有单独登录身份的测试会籍；可用跨匹配时点的入会时间实测冻结。 */
    private DevelopmentLoginService.LoginResult member(String server, String guildId, long joinedAt, int power,
                                                        long activeAt) {
        var member = player(server, power, activeAt);
        jdbc.update("INSERT INTO game_guild_member(role_id,guild_id,joined_at_seconds) VALUES (?,?,?)",
                member.role().id(), guildId, joinedAt);
        return member;
    }

    /** 借开发登录创建新角色，调整其等级、主阵战力和历史活跃时刻。 */
    private DevelopmentLoginService.LoginResult player(String server, int power, long activeAt) {
        var player = login.login("war_" + id().substring(0, 8), server);
        jdbc.update("UPDATE game_role SET role_level=80,current_main_power=?,last_active_at_seconds=? WHERE id=?",
                power, activeAt, player.role().id());
        return player;
    }

    /** 用正式鉴权和空业务请求读取配对快照，可额外导出供 TypeScript 验证。 */
    private void assertSocketState(Fixture player, Fixture opponent) throws Exception {
        try (var client = HttpClient.newHttpClient()) {
            var listener = new Receiver();
            var socket = client.newWebSocketBuilder().subprotocols(GameProtocolCodec.SUBPROTOCOL)
                    .connectTimeout(Duration.ofSeconds(5))
                    .buildAsync(URI.create("ws://127.0.0.1:" + port + "/api/v1/game/socket"), listener).join();
            try {
                var accepted = listener.exchange(socket, request("session.authenticate")
                        .setAuthenticate(GameProtocol.Authenticate.newBuilder()
                                .setAccessToken(player.leader().session().accessToken()).setClientInstanceId(id())));
                assertEquals(player.roleId(), accepted.getAccepted().getRoleId());
                var reply = listener.exchange(socket, request("guild.war.info")
                        .setConnectionId(accepted.getAccepted().getConnectionId())
                        .setEmpty(GameProtocol.Empty.getDefaultInstance()));
                var state = reply.getGuildWarState();
                assertEquals(player.guildId(), state.getGuildId());
                assertEquals(opponent.guildId(), state.getOpponent().getGuildId());
                assertEquals("MATCHED", state.getMatchStatus());
                assertEquals("PREPARE", state.getStage());
                assertTrue(state.getEligibleMember());
                var directory = System.getProperty("mxzg.test.guild-war.fixture-directory");
                if (directory != null) {
                    Files.write(Files.createDirectories(Path.of(directory)).resolve("guild-war-matched.pb"),
                            reply.toByteArray());
                }
            } finally {
                socket.abort();
            }
        }
    }

    /** 生成真实业务信封，以唯一请求编号校验服务器回包。 */
    private static Frame.Builder request(String protocol) {
        return Frame.newBuilder().setVersion(1).setKind("request").setName(protocol).setId(id());
    }

    /** 网络和数据库一律使用规范 UUID。 */
    private static String id() {
        return UUID.randomUUID().toString();
    }

    /** 从 Java WebSocket 接收真实二进制信封，处理常规分片和事件。 */
    private static final class Receiver implements WebSocket.Listener {
        /** 由回调线程提交完整帧，由断言线程按请求取出。 */
        private final BlockingQueue<Frame> frames = new LinkedBlockingQueue<>();
        /** 暂存单报文分片，最终帧到达后清空。 */
        private final ByteArrayOutputStream fragments = new ByteArrayOutputStream();

        /** 开启接收窗口。 */
        @Override
        public void onOpen(WebSocket socket) {
            socket.request(1);
        }

        /** 将收到的分片解码为生产 Protobuf 消息。 */
        @Override
        public CompletionStage<?> onBinary(WebSocket socket, ByteBuffer data, boolean last) {
            byte[] bytes = new byte[data.remaining()];
            data.get(bytes);
            fragments.writeBytes(bytes);
            if (last) {
                try {
                    frames.add(Frame.parseFrom(fragments.toByteArray()));
                } catch (Exception failure) {
                    throw new AssertionError("公会战二进制无法解码", failure);
                }
                fragments.reset();
            }
            socket.request(1);
            return null;
        }

        /** 发送二进制请求，确认对应的成功回包并忽略正常推送。 */
        private Frame exchange(WebSocket socket, Frame.Builder request) throws Exception {
            socket.sendBinary(request.build().toByteString().asReadOnlyByteBuffer(), true)
                    .get(5, TimeUnit.SECONDS);
            Frame reply;
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
            do {
                reply = frames.poll(Math.max(0, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
                assertNotNull(reply, "公会战回包超时");
            } while ("event".equals(reply.getKind()));
            assertEquals(request.getId(), reply.getId());
            assertEquals(request.getName(), reply.getName());
            assertTrue(reply.getOk(), reply.getError().getCode());
            return reply;
        }
    }
}
