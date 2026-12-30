/** 浮空岛本服事务与上海排期测试。使用隔离库、真实阵容和冻结战报验证门槛与重放。 */
package com.funsgamex.mxzg.floating;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doReturn;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.*;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:floating_service;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false",
    "mxzg.arena-maintenance.enabled=false", "mxzg.floating-maintenance.enabled=false"
})
@ActiveProfiles("local")
class FloatingIslandsServiceTest {
    private static final ZoneId SHANGHAI = ZoneId.of("Asia/Shanghai");
    @Autowired private DevelopmentLoginService login;
    @Autowired private MainFormationCommandService formations;
    @Autowired private FloatingIslandsService service;
    @Autowired private FloatingIslandsRules rules;
    @MockitoSpyBean private RoleRepository roles;
    @Autowired private InventoryService inventory;
    @Autowired private GameClock clock;
    @Autowired private JdbcTemplate jdbc;
    @MockitoSpyBean private WorldLevelService worlds;
    @MockitoSpyBean private HeroBattleInputService inputs;

    private record Player(String id, String token) {}

    @AfterEach
    void resetClock() {
        clock.reset();
    }

    /** 秒边界以固定输入测试，不受 JVM 停顿干扰。跨周跨年按绝对日期返回。 */
    @Test
    void shanghaiCalendar() {
        for (var d : List.of("2026-12-29", "2026-12-31", "2027-01-02")) {
            assertEquals(1, at(d + "T09:59:59").stage());
            assertEquals(at(d + "T10:00").stageEnd(), at(d + "T21:59:59").stageEnd());
            assertEquals(2, at(d + "T10:00").stage());
            assertEquals(2, at(d + "T21:59:59").stage());
            assertEquals(seconds(d + "T22:00"), at(d + "T10:00").stageEnd());
            assertEquals(3, at(d + "T22:00").stage());
            assertEquals(3, at(d + "T23:59:59").stage());
            assertEquals(LocalDate.parse(d).plusDays(1).atStartOfDay(SHANGHAI).toEpochSecond(),
                    at(d + "T22:00").stageEnd());
        }
        for (var d : List.of("2026-12-30", "2027-01-01", "2027-01-03", "2027-01-04")) {
            assertEquals(1, at(d + "T12:00").stage());
        }
        assertEquals(seconds("2027-01-05T10:00"), at("2027-01-03T00:00").stageEnd());
        assertEquals(seconds("2027-01-05T10:00"), at("2027-01-05T09:59:59").stageEnd());
    }

    private FloatingIslandsSchedule at(String value) {
        return FloatingIslandsSchedule.at(LocalDateTime.parse(value).atZone(SHANGHAI), rules);
    }

    @Test
    void readBelowGateAndRejectInvalidOrdersWithoutSideEffects() {
        String day = "2027-01-05";
        clock.setEpochSeconds(seconds(day + "T14:00"));
        var p = player(84);
        var s = service.info(p.token());
        assertEquals(85, s.getRequiredRoleLevel());
        assertEquals(1, s.getRequiredWorldLevel());
        assertEquals(0, rank(p).getOwn().getRank());
        rejectBoth(p, day, "FLOATING_ROLE_LEVEL");
        jdbc.update("UPDATE game_role SET role_level=85 WHERE id=?", p.id());
        doReturn(new WorldLevelService.Snapshot("local-1", 0, 0, 0, 1)).when(worlds).current("local-1");
        rejectBoth(p, day, "FLOATING_WORLD_LEVEL");
        doReturn(new WorldLevelService.Snapshot("local-1", 1, 1, 1, 2)).when(worlds).current("local-1");
        rejectBoth(p, "2026-12-31", "FLOATING_SESSION_CHANGED");
        reject("FLOATING_EMPTY_TEAM", () -> service.challenge(p.token(), challenge(day)));
        reject("FLOATING_INVALID", () -> service.challenge(p.token(), challenge(day).toBuilder().setRequestId("x").build()));
        reject("FLOATING_INVALID", () -> service.rank(p.token(), FloatingIslandsRankRequest.newBuilder()
                .setSessionDay("2027-02-30").build()));
        reject("FLOATING_PRICE_CHANGED", () -> service.buyCount(p.token(), buy(day, 0, 99)));
        jdbc.update("UPDATE game_role SET diamonds=99 WHERE id=?", p.id());
        reject("NOT_ENOUGH_DIAMONDS", () -> service.buyCount(p.token(), buy(day, 0, 100)));
        clock.setEpochSeconds(seconds(day + "T22:00"));
        assertEquals(3, service.info(p.token()).getStage());
        rejectBoth(p, day, "FLOATING_NOT_OPEN");
        clock.setEpochSeconds(seconds("2027-01-06T10:01"));
        rejectBoth(p, day, "FLOATING_NOT_OPEN");
        assertEquals(0, requests(p));
        assertEquals(s.getAssetRevision(), roles.revision(p.id()));
    }

    /** 在等待角色锁期间跨入开放和结算段。无需后台定时器即可保证同一请求看到新场次。 */
    @Test
    void crossingStageDuringRoleLockRechecksBeforeReading() {
        String day = "2027-01-21";
        var p = player(85);
        clock.setEpochSeconds(seconds(day + "T09:59"));
        doAnswer(call -> {
            call.callRealMethod();
            clock.setEpochSeconds(seconds(day + "T10:00"));
            return null;
        }).when(roles).lock(p.id());
        assertEquals(1, service.buyCount(p.token(), buy(day, 0, 100)).getBoughtCount());
        clock.setEpochSeconds(seconds(day + "T21:59"));
        doAnswer(call -> {
            call.callRealMethod();
            clock.setEpochSeconds(seconds(day + "T22:00"));
            return null;
        }).when(roles).lock(p.id());
        assertEquals(3, service.info(p.token()).getStage());
        assertEquals(1, jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_floating_session WHERE server_id='local-1'
                AND session_day=? AND settled_at IS NOT NULL
                """, Integer.class, LocalDate.parse(day)));
        doAnswer(call -> call.callRealMethod()).when(roles).lock(p.id());
        clock.setEpochSeconds(seconds(day + "T11:00"));
        assertEquals(0, service.info(p.token()).getRemainingAttempts());
        reject("FLOATING_NOT_OPEN", () -> service.buyCount(p.token(), buy(day, 1, 100)));
    }

    /** 前五次可在免费未用时购买。跨价档换号重提不再扣钻，原号重放不再加次。 */
    @Test
    void buysExactlyTenAndReplaysAfterClosing() throws Exception {
        String day = "2027-01-07";
        clock.setEpochSeconds(seconds(day + "T20:00"));
        var p = player(85);
        long initial = roles.revision(p.id());
        FloatingIslandsBuyCountRequest fifth = buy(day, 4, 100);
        FloatingIslandsBuyCountReceipt frozen = null;
        for (int i = 0; i < 10; i++) {
            int price = i < 5 ? 100 : 200;
            if (i == 5) {
                reject("FLOATING_PRICE_CHANGED", () -> service.buyCount(p.token(), buy(day, 4, 100)));
                reject("FLOATING_PRICE_CHANGED", () -> service.buyCount(p.token(), buy(day, 5, 100)));
            }
            var result = i == 4 ? race(() -> service.buyCount(p.token(), fifth))
                    : service.buyCount(p.token(), buy(day, i, price));
            if (i == 4) {
                frozen = result;
            }
            assertEquals(price, result.getPaidDiamonds());
            assertEquals(initial + i + 1, result.getState().getAssetRevision());
            assertEquals(i + 4, result.getState().getRemainingAttempts());
            assertEquals(i + 1, result.getBoughtCount());
            assertEquals(i == 9 ? 0 : i >= 4 ? 200 : 100, result.getState().getNextBuyPrice());
        }
        assertEquals(0, roles.findById(p.id()).orElseThrow().diamonds());
        reject("FLOATING_BUY_LIMIT", () -> service.buyCount(p.token(), buy(day, 10, 200)));
        assertEquals(0, rank(p).getOwn().getRank());
        clock.setEpochSeconds(seconds("2027-01-09T10:00"));
        assertEquals(3, service.info(p.token()).getRemainingAttempts());
        assertEquals(frozen, service.buyCount(p.token(), fifth));
        reject("IDEMPOTENCY_CONFLICT", () -> service.buyCount(p.token(), fifth.toBuilder().setExpectedPrice(200).build()));
        assertEquals(10, requests(p));
    }

    /** 战败仍计全部伤害与即时奖励，断线并重发同一单不得再扣。 */
    @Test
    void countsAttemptsAndRestoresFrozenStateEvenAfterSettlement() throws Exception {
        String day = "2027-01-12";
        clock.setEpochSeconds(seconds(day + "T21:55"));
        var p = fighter();
        long before = roles.revision(p.id());
        var cmd = challenge(day);
        var first = race(() -> service.challenge(p.token(), cmd));
        assertTrue(first.getSerializedSize() < GameProtocolCodec.FRAME_LIMIT);
        assertTrue(first.getDamage() > 0);
        assertEquals(first.getDamage(), first.getBestDamage());
        assertEquals(first.getDamage(), first.getState().getServerTotalDamage());
        assertEquals(1, first.getState().getTopThreeCount());
        assertEquals(902034, first.getRewards(0).getItemId());
        assertEquals(500, first.getRewards(0).getQuantity());
        assertEquals(2, first.getState().getRemainingAttempts());
        assertEquals(before + 1, first.getState().getAssetRevision());
        long sum = first.getDamage();
        long best = sum;
        for (int i = 1; i < 3; i++) {
            var next = service.challenge(p.token(), challenge(day));
            sum += next.getDamage();
            best = Math.max(best, next.getDamage());
            assertEquals(best, next.getBestDamage());
            assertEquals(sum, next.getState().getOwnTotalDamage());
            assertEquals(sum, next.getState().getServerTotalDamage());
        }
        reject("FLOATING_ATTEMPTS_EXHAUSTED", () -> service.challenge(p.token(), challenge(day)));
        var bought = service.buyCount(p.token(), buy(day, 0, 100));
        assertEquals(1, bought.getState().getRemainingAttempts());
        var extra = service.challenge(p.token(), challenge(day));
        assertEquals(0, extra.getState().getRemainingAttempts());
        assertEquals(sum + extra.getDamage(), rank(p).getOwn().getTotalDamage());
        assertEquals(2000, inventory.find(p.id(), 902034).orElseThrow().quantity());
        clock.setEpochSeconds(seconds("2027-01-13T00:01"));
        jdbc.update("UPDATE game_role SET role_level=1 WHERE id=?", p.id());
        assertEquals(day, service.info(p.token()).getSessionDay());
        assertEquals(1, service.info(p.token()).getStage());
        assertEquals(sum + extra.getDamage(), rank(p).getServerTotalDamage());
        assertArrayEquals(first.toByteArray(), service.challenge(p.token(), cmd).toByteArray());
        reject("IDEMPOTENCY_CONFLICT", () -> service.challenge(p.token(),
                cmd.toBuilder().setExpectedSessionDay("2027-01-14").build()));
        assertEquals(before + 5, roles.revision(p.id()));
        assertEquals(5, requests(p));
        jdbc.update("UPDATE game_floating_request SET report_bytes=? WHERE role_id=? AND request_id=?",
                new byte[]{1}, p.id(), cmd.getRequestId());
        assertThrows(IllegalStateException.class, () -> service.challenge(p.token(), cmd));
    }

    /** 验证第 50/51 名截断、未参战、同伤先达、跨服隔离与历史回看。 */
    @Test
    void ownRankOutsideFifty() {
        String day = "2027-01-14";
        clock.setEpochSeconds(seconds(day + "T11:00"));
        var p = player(85);
        assertEquals(0, rank(p).getOwn().getRank());
        var participants = new ArrayList<String>();
        for (int i = 0; i < 50; i++) {
            String owner = roles.create("fr_" + id().substring(0, 13), "local-1").id();
            participants.add(owner);
            seed(owner, day, i == 0 ? 1 : 2);
        }
        seed(p.id(), day, 3);
        jdbc.update("UPDATE game_floating_session SET total_damage=5100 WHERE server_id='local-1' AND session_day=?",
                LocalDate.parse(day));
        var result = rank(p);
        assertEquals(50, result.getEntriesCount());
        assertEquals(51, result.getOwn().getRank());
        assertEquals(participants.getFirst(), result.getEntries(0).getRoleId());
        assertEquals(participants.subList(1, 50).stream().sorted().toList(),
                result.getEntriesList().subList(1, 50).stream().map(FloatingIslandsRankEntry::getRoleId).toList());
        assertEquals(50, result.getEntries(49).getRank());
        assertEquals(result.getEntriesList().subList(0, 3), service.info(p.token()).getTopThreeList());
        assertTrue(result.getSerializedSize() < GameProtocolCodec.FRAME_LIMIT);
        var other = login.login("is_" + id().substring(0, 14), "local-2");
        assertEquals(0, service.info("Bearer " + other.session().accessToken()).getServerTotalDamage());
        clock.setEpochSeconds(seconds("2027-01-16T20:00"));
        assertEquals(0, rank(p).getOwn().getRank());
        assertEquals(result, service.rank(p.token(), FloatingIslandsRankRequest.newBuilder().setSessionDay(day).build()));
    }

    private void seed(String owner, String day, int time) {
        jdbc.update("""
                INSERT INTO game_floating_role(server_id,session_day,role_id,total_damage,best_damage,last_damage_at,used_count)
                VALUES ('local-1',?,?,100,100,?,1)
                """, LocalDate.parse(day), owner, time);
    }

    /** 超出 JS 安全整数时，场次、角色、奖励、回执和资产版本必须一起回滚。 */
    @Test
    void rollsBackWhenCombinedDamageExceedsWireRange() {
        String day = "2027-01-19";
        clock.setEpochSeconds(seconds(day + "T13:00"));
        var p = fighter();
        long revision = service.info(p.token()).getAssetRevision();
        jdbc.update("UPDATE game_floating_session SET total_damage=? WHERE server_id='local-1' AND session_day=?",
                9_007_199_254_740_991L, LocalDate.parse(day));
        reject("FLOATING_DAMAGE_OVERFLOW", () -> service.challenge(p.token(), challenge(day)));
        var state = service.info(p.token());
        assertEquals(9_007_199_254_740_991L, state.getServerTotalDamage());
        assertEquals(0, state.getOwnTotalDamage());
        assertEquals(3, state.getRemainingAttempts());
        assertEquals(revision, state.getAssetRevision());
        assertEquals(0, requests(p));
        assertTrue(inventory.find(p.id(), 902034).isEmpty());
    }

    /** 弱队会在出手前战败。只提高隔离输入的生存与输出，战斗、扣次、回执仍为真实服务。 */
    private Player fighter() {
        var p = player(85);
        String hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10104004,1,4,0)",
                hero, p.id());
        formations.save(p.token(), new MainFormationCommandService.Save(id(), 0L, 1, List.of(new Lineup.Slot(2, hero))));
        doAnswer(invocation -> {
            var input = (HeroBattleInputService.Input) invocation.callRealMethod();
            var unit = input.units().getFirst();
            var attributes = new HashMap<>(unit.attributes());
            attributes.put(220, 100_000L);
            attributes.put(223, 100_000_000L);
            attributes.put(101, 10_000L);
            var attacker = new HeroBattleInputService.Unit(unit.position(), unit.hero(), attributes, unit.skills(),
                    HeroBattleAttributeUtils.opening(attributes), unit.skillSchedule(), unit.element());
            return new HeroBattleInputService.Input(input.assetRevision(), input.lineupVersion(), input.formationId(),
                    List.of(attacker), input.pending(), input.dragon(), input.goddess());
        }).when(inputs).current(p.token());
        return p;
    }

    private Player player(int level) {
        var signed = login.login("fl_" + id().substring(0, 14));
        var p = new Player(signed.role().id(), "Bearer " + signed.session().accessToken());
        jdbc.update("UPDATE game_role SET role_level=?,diamonds=1500 WHERE id=?", level, p.id());
        return p;
    }

    private int requests(Player p) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_floating_request WHERE role_id=?", Integer.class, p.id());
    }

    private FloatingIslandsRankState rank(Player p) {
        return service.rank(p.token(), FloatingIslandsRankRequest.getDefaultInstance());
    }

    private void rejectBoth(Player p, String day, String reason) {
        reject(reason, () -> service.challenge(p.token(), challenge(day)));
        reject(reason, () -> service.buyCount(p.token(), buy(day, 0, 100)));
    }

    private static long seconds(String value) {
        return LocalDateTime.parse(value).atZone(SHANGHAI).toEpochSecond();
    }

    private static FloatingIslandsChallengeRequest challenge(String day) {
        return FloatingIslandsChallengeRequest.newBuilder().setRequestId(id()).setExpectedSessionDay(day).build();
    }

    private static FloatingIslandsBuyCountRequest buy(String day, int used, int price) {
        return FloatingIslandsBuyCountRequest.newBuilder().setRequestId(id()).setExpectedSessionDay(day)
                .setExpectedBoughtCount(used).setExpectedPrice(price).build();
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private static void reject(String reason, Runnable action) {
        assertEquals(reason, assertThrows(ResponseStatusException.class, action::run).getReason());
    }

    private static <T> T race(Supplier<T> operation) throws Exception {
        var start = new CyclicBarrier(2);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var tasks = IntStream.range(0, 2).mapToObj(i -> executor.submit(() -> {
                start.await(15, TimeUnit.SECONDS);
                return operation.get();
            })).toList();
            var result = tasks.getFirst().get(45, TimeUnit.SECONDS);
            assertEquals(result, tasks.getLast().get(45, TimeUnit.SECONDS));
            return result;
        }
    }
}
