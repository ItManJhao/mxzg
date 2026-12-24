/** 诸神遗迹 H2 隔离回归。仅用合成角色，验证角色锁、跨日、回执、战报和奖励到账。 */
package com.funsgamex.mxzg.ruins;

import static org.junit.jupiter.api.Assertions.*;
import static com.funsgamex.mxzg.ruins.GodRelicService.Action.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroGodEquipmentShopService;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.ruins.GodRelicService.Action;
import com.funsgamex.mxzg.ruins.GodRelicService.Command;
import com.funsgamex.mxzg.ruins.GodRelicService.Receipt;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:god_relic;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class GodRelicServiceTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private MainFormationCommandService formations;
    @Autowired private GodRelicService relic;
    @Autowired private GodRelicRepository repository;
    @Autowired private GodRelicRules rules;
    @Autowired private GodRelicSocketHandler handler;
    @Autowired private RoleRepository roles;
    @Autowired private HeroGodEquipmentShopService shop;
    @Autowired private GameClock clock;
    @Autowired private JdbcTemplate jdbc;

    private record Player(String id, String token) {}

    /** 同星整组替换、不取并集，低星不覆盖；只有新增星才刷新达成时间。 */
    @Test
    void replacesWholeSetAndChecksChapterUnlock() {
        var mission = rules.mission(1);
        var p = new GodRelicProgress("test", LocalDate.of(2026, 12, 24), 1, 0, 0, 4, 0, 0);
        assertTrue(p.firstClear(mission, 0));
        assertTrue(p.recordWin(mission, true, List.of(1, 5), 10));
        assertFalse(p.firstClear(mission, 0));
        assertTrue(p.recordWin(mission, false, List.of(1, 3), 20));
        assertFalse(p.recordWin(mission, false, List.of(1), 30));
        assertEquals(List.of(1, 3), p.best.get(1));
        assertEquals(2, p.stars);
        assertEquals(10, p.reachedAt);
        assertTrue(p.recordWin(mission, false, List.of(1, 5, 3), 40));
        assertEquals(3, p.stars);
        assertEquals(40, p.reachedAt);
        assertEquals(0, p.remaining);
        p.chapter = 3;
        p.level = 9;
        p.stars = 59;
        var next = rules.mission(31);
        reject("GOD_RELIC_LOCKED", () -> p.firstClear(next, rules.unlockStars(4)));
        p.level = 10;
        reject("GOD_RELIC_STARS", () -> p.firstClear(next, rules.unlockStars(4)));
        p.stars++;
        assertTrue(p.firstClear(next, rules.unlockStars(4)));
    }

    /** 所有入口都要鉴权，非法请求、空阵与未开放关卡不得写回执。 */
    @Test
    void rejectsInvalidTargetsLevelsAndUnformedTeam() {
        var player = player();
        String token = player.token();
        jdbc.update("UPDATE game_role SET role_level=69 WHERE id=?", player.id());
        reject("GOD_EQUIPMENT_ROLE_LEVEL", () -> relic.state(token));
        reject("GOD_EQUIPMENT_ROLE_LEVEL", () -> relic.rank(token));
        for (var action : Action.values()) {
            reject("GOD_EQUIPMENT_ROLE_LEVEL", () -> relic.execute(token, cmd(action, action == BUY_COUNT ? 0 : 1)));
        }
        jdbc.update("UPDATE game_role SET role_level=70 WHERE id=?", player.id());
        reject("GOD_RELIC_INVALID", () -> relic.execute(token, new Command(BUY_COUNT, "bad", 0)));
        reject("GOD_RELIC_INVALID", () -> relic.execute(token, cmd(CHALLENGE, 361)));
        reject("GOD_RELIC_INVALID", () -> relic.execute(token, cmd(CLAIM_STAR_REWARD, 1)));
        reject("GOD_RELIC_LOCKED", () -> relic.execute(token, cmd(CHALLENGE, 2)));
        reject("GOD_RELIC_STARS", () -> relic.execute(token, cmd(CLAIM_STAR_REWARD, 100100)));
        reject("GOD_RELIC_NOT_PERFECT", () -> relic.execute(token, cmd(SWEEP, 1)));
        reject("GOD_RELIC_EMPTY_TEAM", () -> relic.execute(token, cmd(CHALLENGE, 1)));
        assertEquals(0, receiptCount(player));
        assertEquals(2, relic.state(token).canChallengeCount());
        assertEquals(0, relic.rank(token).own().rank());
    }

    /** 同号并发只能扣一次。跨上海午夜后原回执不变，新状态恢复两次且购次归零。 */
    @Test
    void buysUnderLockAndResetsOnlyDailyCounters() throws Exception {
        var player = player();
        String token = player.token();
        var initial = relic.state(token);
        var request = cmd(BUY_COUNT, 0);
        var first = race(player, request);
        assertWire(player, "ruins.buyCount", Map.of("requestId", request.requestId()));
        assertEquals(3, first.state().canChallengeCount());
        assertEquals(1, first.state().buyCount());
        assertEquals(900, roles.findById(player.id()).orElseThrow().diamonds());
        assertEquals(initial.assetRevision() + 1, first.state().assetRevision());
        jdbc.update("UPDATE game_role SET diamonds=99 WHERE id=?", player.id());
        reject("NOT_ENOUGH_DIAMONDS", () -> relic.execute(token, cmd(BUY_COUNT, 0)));
        jdbc.update("UPDATE game_role SET diamonds=100 WHERE id=?", player.id());
        assertEquals(4, relic.execute(token, cmd(BUY_COUNT, 0)).state().canChallengeCount());
        reject("GOD_RELIC_BUY_LIMIT", () -> relic.execute(token, cmd(BUY_COUNT, 0)));
        assertEquals(2, receiptCount(player));
        try {
            clock.setEpochSeconds(initial.resetAtSeconds());
            assertEquals(first, relic.execute(token, request));
            var today = relic.state(token);
            assertEquals(0, today.buyCount());
            assertEquals(2, today.canChallengeCount());
            assertEquals(initial.resetAtSeconds() + 86400, today.resetAtSeconds());
            assertEquals(initial.assetRevision() + 2, today.assetRevision());
        } finally {
            clock.reset();
        }
    }

    /** 弱队必败，保留实际战报，但无奖励、无扣次、无资产版本变化。 */
    @Test
    void failedChallengeOnlyFreezesBattle() {
        var player = player();
        team(player, false);
        var before = relic.state(player.token());
        var command = cmd(CHALLENGE, 1);
        var failed = relic.execute(player.token(), command);
        assertFalse(failed.won());
        assertFalse(failed.firstClear());
        assertEquals(before, failed.state());
        assertEquals(1, failed.battleReports().size());
        assertTrue(failed.rewards().isEmpty());
        assertEquals(failed, relic.execute(player.token(), command));
        jdbc.update("UPDATE game_god_relic_request SET report_bytes=? WHERE role_id=?", new byte[]{1}, player.id());
        assertThrows(IllegalStateException.class, () -> relic.execute(player.token(), command));
        assertEquals(before, relic.state(player.token()));
    }

    /** 首通和重打互斥。实战、扫荡同号重放及异参冲突均不能重复扣发。 */
    @Test
    void firstClearReplaySweepAndWireFormat() throws Exception {
        var player = player();
        team(player, true);
        var before = relic.state(player.token());
        var command = cmd(CHALLENGE, 1);
        var first = race(player, command);
        assertTrue(first.won());
        assertTrue(first.firstClear());
        assertEquals(1, first.battleReports().size());
        assertEquals(3, first.bestTargets().size());
        assertEquals(3, first.state().sumStar());
        assertEquals(1, first.state().canChallengeCount());
        assertEquals(before.assetRevision() + 1, first.state().assetRevision());
        assertTrue(first.rewards().containsAll(List.of(new Reward(901812, 16), new Reward(900002, 50), new Reward(901814, 4))));
        reject("IDEMPOTENCY_CONFLICT", () -> relic.execute(player.token(), new Command(CHALLENGE, command.requestId(), 2)));
        var second = relic.execute(player.token(), cmd(CHALLENGE, 1));
        assertTrue(second.won());
        assertFalse(second.firstClear());
        assertEquals(3, second.state().sumStar());
        assertTrue(second.rewards().containsAll(List.of(new Reward(901812, 5), new Reward(901814, 2))));
        reject("GOD_RELIC_NO_COUNT", () -> relic.execute(player.token(), cmd(SWEEP, 1)));
        relic.execute(player.token(), cmd(BUY_COUNT, 0));
        var swept = race(player, cmd(SWEEP, 1));
        assertWire(player, "ruins.sweep", Map.of("requestId", swept.command().requestId(), "missionId", 1));
        assertEquals(second.rewards(), swept.rewards());
        assertEquals(0, swept.state().canChallengeCount());
        reject("IDEMPOTENCY_CONFLICT", () -> relic.execute(player.token(), new Command(SWEEP, swept.command().requestId(), 2)));
        assertEquals(26, quantity(player, 901812));
        assertEquals(8, quantity(player, 901814));
        var exchange = new HeroGodEquipmentShopService.BuyRequest(id(), 1, 1, shop.state(player.id()).resetAt());
        var bought = shop.buy(player.token(), exchange);
        assertEquals(bought, shop.buy(player.token(), exchange));
        assertEquals(21, quantity(player, 901812));
        assertEquals(9, quantity(player, 901814));
        assertEquals(3, relic.rank(player.token()).own().score());
        assertEquals(first, relic.execute(player.token(), command));
        assertEquals(4, receiptCount(player));
        assertWire(player, "ruins.challenge", Map.of("requestId", command.requestId(), "missionId", 1));
        assertWire(player, "ruins.state", Map.of());
        assertWire(player, "ruins.rank", Map.of());
    }

    /** 全关最佳星记录作为前置。108 个星箱逐个真实发放、重放并拒绝重复领取。 */
    @Test
    void grantsAllChestsAndKeepsPermanentProgressAfterReset() throws Exception {
        var player = player();
        String token = player.token();
        var initial = relic.state(token);
        for (var mission : rules.missions()) {
            repository.saveBest(player.id(), mission, mission.targets(), true);
        }
        jdbc.update("UPDATE game_god_relic_role SET max_chapter=36,max_level=10,sum_star=1080 WHERE role_id=?",
                player.id());
        assertEquals(108, rules.chests().size());
        for (var chest : rules.chests()) {
            var request = cmd(CLAIM_STAR_REWARD, chest.rewardId());
            var receipt = relic.execute(token, request);
            assertFalse(receipt.rewards().isEmpty());
            assertEquals(receipt, relic.execute(token, request));
            reject("IDEMPOTENCY_CONFLICT", () -> relic.execute(token,
                    new Command(CLAIM_STAR_REWARD, request.requestId(), chest.rewardId() + 100)));
            reject("GOD_RELIC_CLAIMED", () -> relic.execute(token, cmd(CLAIM_STAR_REWARD, chest.rewardId())));
        }
        assertEquals(108, receiptCount(player));
        var before = relic.state(token);
        assertEquals(360, before.levels().size());
        assertEquals(108, before.claimedRewardIds().size());
        assertEquals(initial.assetRevision() + 108, before.assetRevision());
        jdbc.update("UPDATE game_god_relic_role SET reset_day=?,buy_count=2,challenge_count=0 WHERE role_id=?",
                LocalDate.of(2000, 1, 1), player.id());
        assertEquals(1080, relic.rank(token).own().score());
        assertEquals(before, relic.state(token));
        assertWire(player, "ruins.state", Map.of());
    }

    /** 真实主阵容连打首章十关。只补充隔离角色次数，不预写通关与星目标。 */
    @Test
    void completesFirstChapterAndReplaysBothWaves() throws Exception {
        var player = player();
        team(player, true);
        relic.state(player.token());
        jdbc.update("UPDATE game_god_relic_role SET challenge_count=10 WHERE role_id=?", player.id());
        for (int i = 1; i <= 10; i++) {
            var command = cmd(CHALLENGE, i);
            var result = relic.execute(player.token(), command);
            assertTrue(result.won(), "mission " + i);
            assertEquals(3, result.completedTargets().size(), "mission " + i + " " + result.completedTargets());
            assertEquals(i * 3, result.state().sumStar());
            assertEquals(10 - i, result.state().canChallengeCount());
            assertEquals(i == 10 ? 2 : 1, result.battleReports().size());
            assertEquals(result, relic.execute(player.token(), command));
            assertWire(player, "ruins.challenge", Map.of("requestId", command.requestId(), "missionId", i));
        }
        for (var chest : rules.chests().subList(0, 3)) {
            var claim = cmd(CLAIM_STAR_REWARD, chest.rewardId());
            race(player, claim);
            assertWire(player, "ruins.claimStarReward", Map.of("requestId", claim.requestId(), "rewardId", chest.rewardId()));
        }
        assertEquals(13, receiptCount(player));
    }

    /** 本服同星按先达、角色号排序。第 51 名能查到自己，异服和零星不占位。 */
    @Test
    @org.springframework.transaction.annotation.Transactional
    void ordersPerServerAndIncludesOwnPositionOutsideTopFifty() {
        var player = player();
        String server = roles.findById(player.id()).orElseThrow().serverId();
        relic.state(player.token());
        jdbc.update("UPDATE game_god_relic_role SET sum_star=0");
        jdbc.update("UPDATE game_god_relic_role SET sum_star=1 WHERE role_id=?", player.id());
        var ids = new ArrayList<String>();
        for (int i = 0; i < 52; i++) {
            String role = id();
            var realm = i == 50 ? "other-server" : server;
            jdbc.update("""
                    INSERT INTO game_role(id,account_key,nickname,role_level,role_experience,gold,diamonds,server_id,login_account)
                    VALUES (?,?,?,70,0,0,0,?,?)
                    """, role, role, "遗迹排行", realm, role.substring(0, 24));
            jdbc.update("INSERT INTO game_god_relic_role(role_id,sum_star,reset_day,updated_at) VALUES(?,?,?,?)",
                    role, i == 51 ? 0 : 20, LocalDate.of(2026, 12, 24), i / 2);
            ids.add(role);
        }
        var rank = relic.rank(player.token());
        assertEquals(50, rank.entries().size());
        assertEquals(51, rank.own().rank());
        assertEquals(1, rank.own().score());
        for (int i = 0; i < 50; i += 2) {
            var expected = ids.subList(i, i + 2).stream().sorted().toList();
            assertEquals(expected, rank.entries().subList(i, i + 2).stream().map(entry -> entry.id()).toList());
        }
    }

    /** 构造两条同时到达的同号命令。两个调用方都应看到同一份完整原始回执。 */
    private Receipt race(Player player, Command command) throws Exception {
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var tasks = IntStream.range(0, 2).mapToObj(i -> pool.submit(() -> {
                start.await(10, TimeUnit.SECONDS);
                return relic.execute(player.token(), command);
            })).toList();
            var result = tasks.getFirst().get(30, TimeUnit.SECONDS);
            assertEquals(result, tasks.getLast().get(30, TimeUnit.SECONDS));
            return result;
        }
    }

    /** 使用真实协议分发和编解码核验必填字段与单帧上限。 */
    private void assertWire(Player player, String protocol, Map<String, Object> payload) throws Exception {
        String requestId = id();
        String connectionId = id();
        var request = GameProtocolCodec.encode(Map.of("version", 1, "kind", "request", "name", protocol,
                "id", requestId, "connectionId", connectionId, "body", payload));
        var context = new GameSocketContext(player.token(), player.id(), "local-1", connectionId, requestId, null);
        var body = handler.handle(context, protocol, GameProtocolCodec.decode(request).path("body"));
        var bytes = GameProtocolCodec.encode(Map.of("version", 1, "kind", "response", "name", protocol,
                "id", requestId, "connectionId", connectionId, "ok", true, "body", body));
        if (!protocol.equals("ruins.challenge") || Integer.valueOf(10).equals(payload.get("missionId"))) {
            GodRelicSocketFrames.sample(protocol, request, bytes);
        }
        assertTrue(bytes.length < GameProtocolCodec.FRAME_LIMIT);
        assertEquals(player.id(), GameProtocolCodec.decode(bytes).path("body").path("roleId").asString());
    }

    private Player player() {
        var signed = login.login("ruins_" + id().substring(0, 16));
        jdbc.update("UPDATE game_role SET role_level=200,diamonds=1000 WHERE id=?", signed.role().id());
        return new Player(signed.role().id(), "Bearer " + signed.session().accessToken());
    }

    private void team(Player p, boolean strong) {
        var slots = new ArrayList<Lineup.Slot>();
        int[] positions = {2, 3, 5, 6, 7, 8};
        int[] templates = {10405008, 10505005, 10105010, 10105011, 10305010, 10205011};
        for (int i = 0; i < (strong ? positions.length : 1); i++) {
            String hero = id();
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,?,?,?)",
                    hero, p.id(), strong ? templates[i] : 10104004, strong ? 310 : 1, strong ? 12 : 4, strong ? 6 : 0);
            slots.add(new Lineup.Slot(positions[i], hero));
        }
        formations.save(p.token(), new MainFormationCommandService.Save(id(), 0L, 1, slots));
    }

    private int quantity(Player player, int item) {
        return jdbc.queryForObject("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=?",
                Integer.class, player.id(), item);
    }

    private int receiptCount(Player player) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_god_relic_request WHERE role_id=?",
                Integer.class, player.id());
    }

    private static Command cmd(Action action, int target) {
        return new Command(action, id(), target);
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private static void reject(String reason, Runnable action) {
        var exception = assertThrows(ResponseStatusException.class, action::run);
        assertEquals(reason, exception.getReason());
    }
}
