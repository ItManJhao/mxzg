/** 独立 H2 库验证排行榜门槛、真实取分、跨服边界及点赞奖励的持续幂等。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.arena.ArenaSeasonService;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.rank.RankService;
import com.funsgamex.mxzg.rank.RankService.Board;
import com.funsgamex.mxzg.rank.RankService.BoardKind;
import com.funsgamex.mxzg.rank.RankService.Entry;
import com.funsgamex.mxzg.rank.RankService.LikeCommand;
import com.funsgamex.mxzg.rank.RankSocketHandler;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Mode;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:rank_service;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false",
    "mxzg.arena-maintenance.enabled=false"
})
@ActiveProfiles("local")
class RankServiceTest {
    /** 使用线上同款服务和数据库迁移验证榜单及点赞。 */
    @Autowired private RankService ranking;
    @Autowired private RankSocketHandler socket;
    @Autowired private ArenaSeasonService arena;
    @Autowired private DevelopmentLoginService login;
    @Autowired private ObjectMapper mapper;
    /** 准备固定分值和启用区服、单独核查钱包。 */
    @Autowired private JdbcTemplate jdbc;
    /** 调整服务端时间以跨过上海零点。 */
    @Autowired private GameClock clock;

    /** 大厅按固定顺序展示非空榜，跨服只读同组已启用区服。 */
    @Test
    void pullsNonemptyBoardsFromActualServerScopesInOrder() {
        String local = server("rank-local", "rank-region", true);
        String peer = server("rank-peer", "rank-region", true);
        String disabled = server("rank-disabled", "rank-region", false);
        String foreign = server("rank-foreign", "other-region", true);
        String own = role(local, 42, 90, 120, 11);
        String leader = role(local, 41, 210, 300, 22);
        String guild = guild(local, leader, "本服公会");
        join(guild, own);
        String crossLeader = role(peer, 43, 425, 450, 55);
        String crossGuild = guild(peer, crossLeader, "同组公会");
        String crossPeak = role(peer, 44, 0, 500, 12);
        guild(disabled, role(disabled, 45, 30, 500, 44), "停用区公会");
        guild(foreign, role(foreign, 45, 300, 600, 100), "其他区公会");
        String locked = role(local, 17, 0, 0, 0);
        String localOnly = role(local, 18, 250, 250, 10);

        reject("RANK_LOCKED", () -> ranking.overview(locked));
        reject("RANK_CROSS_LOCKED", () -> ranking.list(localOnly, BoardKind.CROSS_POWER));
        assertFalse(ranking.overview(localOnly).crossUnlocked());
        assertEquals(List.of(BoardKind.CHAPTER, BoardKind.GUILD, BoardKind.POWER),
                ranking.overview(localOnly).boards().stream().map(Board::kind).toList());

        var available = ranking.overview(own);
        assertTrue(available.crossUnlocked());
        assertEquals(40, available.crossLevel());
        assertEquals(List.of(leader, guild, localOnly, crossGuild, crossLeader),
                available.boards().stream().map(row -> row.leader().id()).toList());
        assertEquals(List.of(22L, 420L, 250L, 450L, 425L),
                available.boards().stream().map(row -> row.leader().score()).toList());
        assertEquals(peer, available.boards().getLast().leader().serverId());
        assertEquals(11, ranking.list(own, BoardKind.CHAPTER).own().score());
        assertEquals(guild, ranking.list(own, BoardKind.CROSS_GUILD).own().id());
        var zero = ranking.list(crossPeak, BoardKind.CROSS_POWER).own();
        assertEquals(0, zero.rank());
        assertEquals(0, zero.score());
        assertNull(ranking.list(localOnly, BoardKind.GUILD).own());

        tower(own, 30, 100L);
        tower(crossLeader, 70, 100L);
        arena(leader, 800, 8001);
        arena(crossLeader, 900, 8002);
        var populated = ranking.overview(own);
        assertEquals(List.of(BoardKind.CHAPTER, BoardKind.TOWER, BoardKind.GUILD, BoardKind.ARENA,
                BoardKind.POWER, BoardKind.CROSS_GUILD, BoardKind.CROSS_POWER),
                populated.boards().stream().map(Board::kind).toList());
        assertEquals(List.of(leader, own, guild, leader, localOnly, crossGuild, crossLeader),
                populated.boards().stream().map(row -> row.leader().id()).toList());
    }

    /** 塔内详情从 16 级开放，大厅及其余本服操作保持 18 级。 */
    @Test
    void opensOnlyTowerDetailsAtLevelsSixteenAndSeventeen() {
        String world = server("rank-access", "rank-access", true);
        String champion = role(world, 16, 0, 0, 0);
        tower(champion, 1, 100L);
        String level15 = role(world, 15, 0, 0, 0);
        String level17 = role(world, 17, 0, 0, 0);

        reject("RANK_LOCKED", () -> ranking.list(level15, BoardKind.TOWER));
        long resetAt = ranking.overview(role(world, 18, 0, 0, 0)).resetAt();
        for (String viewer : List.of(champion, level17)) {
            reject("RANK_LOCKED", () -> ranking.overview(viewer));
            for (var kind : List.of(BoardKind.CHAPTER, BoardKind.GUILD, BoardKind.ARENA, BoardKind.POWER)) {
                reject("RANK_LOCKED", () -> ranking.list(viewer, kind));
            }
            reject("RANK_LOCKED", () -> ranking.like(viewer, new LikeCommand(id(), BoardKind.TOWER, champion, resetAt)));
            var context = new GameSocketContext(null, viewer, world, id(), id(), null);
            var state = (RankService.State) socket.handle(context, "ranking.list",
                    mapper.createObjectNode().put("kind", "TOWER"));
            assertEquals(champion, state.entries().getFirst().id());
            assertEquals(1, state.entries().getFirst().score());
        }
    }

    /** 塔榜同层依次按历史时间空值、达层时间、创角时间和角色编号排序。 */
    @Test
    void towerSortsLegacyAndRecordedClearsByTheCompleteTieBreak() {
        String world = server("rank-tower-order", "rank-tower-order", true);
        String highest = role(world, 18, 0, 0, 0);
        String legacyOlder = role(world, 18, 0, 0, 0);
        String legacyYounger = role(world, 18, 0, 0, 0);
        var equalTime = List.of(role(world, 18, 0, 0, 0), role(world, 18, 0, 0, 0)).stream().sorted().toList();
        String later = role(world, 18, 0, 0, 0);
        String zero = role(world, 18, 0, 0, 0);
        tower(highest, 5, 140L);
        tower(legacyOlder, 4, null);
        tower(legacyYounger, 4, null);
        equalTime.forEach(role -> tower(role, 4, 100L));
        tower(later, 4, 110L);
        tower(zero, 0, null);
        setCreatedAt(legacyOlder, 120);
        setCreatedAt(legacyYounger, 130);
        equalTime.forEach(role -> setCreatedAt(role, 90));
        setCreatedAt(later, 80);

        var state = ranking.list(zero, BoardKind.TOWER);
        assertEquals(List.of(highest, legacyOlder, legacyYounger, equalTime.getFirst(), equalTime.getLast(), later),
                state.entries().stream().map(Entry::id).toList());
        assertEquals(List.of(5L, 4L, 4L, 4L, 4L, 4L), state.entries().stream().map(Entry::score).toList());
        assertEquals(0, state.own().rank());
    }

    /** 详情只展示前五十，榜内前百仍可读取本人真实名次。 */
    @Test
    void retainsOwnRankFromFiftyOneThroughOneHundred() {
        String world = server("rank-pagination", "rank-pagination", true);
        var players = new ArrayList<String>();
        for (int place = 1; place <= 101; place++) {
            int score = 102 - place;
            String role = role(world, 40, score, score, 0);
            players.add(role);
            tower(role, 5, (long) place);
            arena(role, score, 8100 + place);
        }
        for (var kind : List.of(BoardKind.TOWER, BoardKind.ARENA, BoardKind.POWER)) {
            var state = ranking.list(players.get(50), kind);
            assertEquals(50, state.entries().size());
            assertEquals(kind == BoardKind.TOWER ? 5 : 101, state.entries().getFirst().score());
            assertEquals(50, state.entries().getLast().rank());
            assertEquals(51, state.own().rank());
            assertEquals(players.get(50), state.own().id());
            assertEquals(100, ranking.list(players.get(99), kind).own().rank());
            assertEquals(0, ranking.list(players.get(100), kind).own().rank());
            assertEquals(kind == BoardKind.TOWER ? 5 : 1, ranking.list(players.get(100), kind).own().score());
        }
    }

    /** 主城竞技场榜与原榜同分同序。原入口点赞后，主城仍无可领取的第二套奖励。 */
    @Test
    void arenaReusesAuthoritativeOrderAndLeavesLikesInArena() {
        String world = server("rank-arena", "rank-arena", true);
        var logged = login.login("rank_arena_viewer", world);
        String viewer = logged.role().id();
        String token = "Bearer " + logged.session().accessToken();
        jdbc.update("UPDATE game_role SET role_level=18,gold=0,cup=300,current_main_power=100 WHERE id=?", viewer);
        String mostCups = role(world, 40, 10, 10, 0);
        String strongest = role(world, 18, 220, 220, 0);
        var equal = List.of(role(world, 40, 200, 200, 0), role(world, 40, 200, 200, 0)).stream().sorted().toList();
        String lowerLevel = role(world, 39, 200, 200, 0);
        arena(mostCups, 1000, 8300);
        arena(strongest, 900, 8301);
        arena(equal.getLast(), 900, 8302);
        arena(equal.getFirst(), 900, 8303);
        arena(lowerLevel, 900, 8299);

        var context = new GameSocketContext(token, viewer, world, id(), id(), null);
        var state = (RankService.State) socket.handle(context, "ranking.list", mapper.createObjectNode().put("kind", "ARENA"));
        assertEquals(List.of(mostCups, strongest, equal.getLast(), equal.getFirst(), lowerLevel, viewer),
                state.entries().stream().map(Entry::id).toList());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_arena_schedule WHERE server_id=?", Integer.class, world));
        var authoritative = arena.ranking(token);
        assertEquals(authoritative.entries().stream().map(ArenaSeasonService.RankEntry::roleId).toList(),
                state.entries().stream().map(Entry::id).toList());
        assertEquals(authoritative.entries().stream().mapToLong(ArenaSeasonService.RankEntry::score).boxed().toList(),
                state.entries().stream().map(Entry::score).toList());
        assertEquals(authoritative.own().rank(), state.own().rank());
        arena.like(token, id(), mostCups, authoritative.dailyEndsAt());
        assertEquals(3000, gold(viewer));
        assertFalse(board(viewer, BoardKind.ARENA).liked());
        var payload = mapper.createObjectNode().put("kind", "ARENA").put("requestId", id())
                .put("targetId", mostCups).put("resetAt", ranking.overview(viewer).resetAt());
        reject("RANK_LIKE_UNSUPPORTED", () -> socket.handle(context, "ranking.like", payload));
        assertEquals(3000, gold(viewer));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_rank_like WHERE role_id=?", Integer.class, viewer));
    }

    /** 塔榜每日只发一次 30,000 金币，重试保留现有回执，换日恢复资格。 */
    @Test
    void grantsExactlyOneLikePerBoardAndShanghaiDay() {
        String world = server("rank-like", "rank-like", true);
        String own = role(world, 40, 100, 150, 12);
        String follower = role(world, 41, 10, 50, 8);
        tower(own, 2, 100L);
        tower(follower, 1, 10L);
        clock.setEpochSeconds(Instant.parse("2026-11-25T15:00:00Z").getEpochSecond());
        try {
            var resetAt = ranking.overview(own).resetAt();
            assertEquals(Instant.parse("2026-11-25T16:00:00Z").getEpochSecond(), resetAt);
            assertFalse(board(own, BoardKind.TOWER).liked());
            var staleLeader = new LikeCommand(id(), BoardKind.TOWER, follower, resetAt);
            reject("RANK_LEADER_CHANGED", () -> ranking.like(own, staleLeader));
            assertEquals(0, gold(own));

            var command = new LikeCommand(id(), BoardKind.TOWER, own, resetAt);
            var result = ranking.like(own, command);
            assertEquals(Mode.TIPS, result.rewardNotice().mode());
            assertEquals(30000, gold(own));
            assertTrue(board(own, BoardKind.TOWER).liked());
            assertEquals(result.rewardNotice(), ranking.like(own, command).rewardNotice());
            reject("RANK_REQUEST_CONFLICT", () -> ranking.like(own,
                    new LikeCommand(command.requestId(), BoardKind.CHAPTER, own, resetAt)));
            reject("RANK_ALREADY_LIKED", () -> ranking.like(own,
                    new LikeCommand(id(), BoardKind.TOWER, own, resetAt)));
            assertEquals(30000, gold(own));

            ranking.like(own, new LikeCommand(id(), BoardKind.CHAPTER, own, resetAt));
            assertEquals(60000, gold(own));
            clock.setEpochSeconds(resetAt);
            assertFalse(board(own, BoardKind.TOWER).liked());
            reject("RANK_LIKE_RESET", () -> ranking.like(own,
                    new LikeCommand(id(), BoardKind.TOWER, own, resetAt)));
            assertEquals(result.rewardNotice(), ranking.like(own, command).rewardNotice());
            ranking.like(own, new LikeCommand(id(), BoardKind.TOWER, own, ranking.overview(own).resetAt()));
            assertEquals(90000, gold(own));
        } finally {
            clock.reset();
        }
    }

    /** 同一角色并发重发相同请求只产生一笔实际发放，两个结果共享已提交回执。 */
    @Test
    void serializesAConcurrentRetryBehindTheRoleLock() throws Exception {
        String world = server("rank-like-retry", "rank-like-retry", true);
        String own = role(world, 40, 100, 100, 12);
        var command = new LikeCommand(id(), BoardKind.POWER, own, ranking.overview(own).resetAt());
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> {
                start.await();
                return ranking.like(own, command);
            });
            var second = pool.submit(() -> {
                start.await();
                return ranking.like(own, command);
            });
            start.countDown();
            assertEquals(first.get(10, TimeUnit.SECONDS).rewardNotice(), second.get(10, TimeUnit.SECONDS).rewardNotice());
        }
        assertEquals(30000, gold(own));
    }

    /** 找到已实际开放的榜，避免将空榜或门槛误当成未点赞状态。 */
    private Board board(String role, BoardKind kind) {
        return ranking.overview(role).boards().stream().filter(row -> row.kind() == kind).findFirst().orElseThrow();
    }

    /** 写入确定用于跨服过滤测试的服务器记录。 */
    private String server(String id, String region, boolean enabled) {
        jdbc.update("INSERT INTO game_server(id,region_id,region_name,server_name,enabled) VALUES (?,?,?,?,?)",
                id, region, region, id, enabled);
        return id;
    }

    /** 用真实角色主队投影、峰值和关卡记录驱动排名。 */
    private String role(String server, int level, int power, int peak, int chapter) {
        String id = id();
        jdbc.update("""
                INSERT INTO game_role(id,account_key,nickname,role_level,gold,diamonds,server_id,login_account,
                    current_main_power,max_main_power) VALUES (?,?,?,?,0,0,?,?,?,?)
                """, id, id, id, level, server, id, power, peak);
        if (chapter > 0) {
            jdbc.update("INSERT INTO game_main_chapter(role_id,max_cleared) VALUES (?,?)", id, chapter);
        }
        return id;
    }

    /** 通过持久进度覆盖首通时间已记录与历史缺失两种数据。 */
    private void tower(String role, int floor, Long clearedAt) {
        jdbc.update("""
                INSERT INTO game_tower(role_id,highest_cleared,highest_cleared_at_seconds,energy,energy_time_seconds,
                    sweep_times,sweep_reset_at_seconds) VALUES (?,?,?,20,0,0,1)
                """, role, floor, clearedAt);
    }

    /** 设定已有积分及稳定公开编号，按普通竞技场真实排序读取。 */
    private void arena(String role, int cups, long publicId) {
        jdbc.update("UPDATE game_role SET cup=? WHERE id=?", cups, role);
        jdbc.update("INSERT INTO game_role_public_number(role_id,public_id) VALUES (?,?)", role, publicId);
    }

    /** 调整用于塔榜平局的持久创角时间，同时满足最后登录时间约束。 */
    private void setCreatedAt(String role, long createdAt) {
        jdbc.update("UPDATE game_role SET created_at_seconds=?,last_login_at_seconds=? WHERE id=?", createdAt, createdAt, role);
    }

    /** 建立实际公会及会长成员关系。 */
    private String guild(String server, String leader, String name) {
        String guild = id();
        jdbc.update("""
                INSERT INTO game_guild(id,server_id,name,name_key,description,leader_role_id,created_at_seconds)
                    VALUES (?,?,?,?,'',?,120)
                """, guild, server, name, name, leader);
        join(guild, leader);
        return guild;
    }

    /** 添加公会成员，真实历史峰值计入公会总分。 */
    private void join(String guild, String member) {
        jdbc.update("INSERT INTO game_guild_member(role_id,guild_id,joined_at_seconds) VALUES (?,?,200)", member, guild);
    }

    /** 直接读取持久钱包以核对实际发放，而非只看响应展示。 */
    private long gold(String role) {
        return jdbc.queryForObject("SELECT gold FROM game_role WHERE id=?", Long.class, role);
    }

    /** 断言服务器拒绝类别，避免通用异常被当成预期业务结果。 */
    private static void reject(String code, Executable action) {
        assertEquals(code, assertThrows(ResponseStatusException.class, action).getReason());
    }

    /** 生成与线上协议一致的小写请求标识。 */
    private static String id() {
        return UUID.randomUUID().toString();
    }
}
