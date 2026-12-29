/** 冥域魔都 H2 事务验收。仅隔离战斗输入增强攻方，真实战斗、扣费、发奖、开箱与重放。 */
package com.funsgamex.mxzg.hades;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.inventory.BagRandomBoxService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.*;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.util.*;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:hades_service;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class HadesServiceTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private MainFormationCommandService formations;
    @Autowired private HadesService service;
    @Autowired private RoleRepository roles;
    @Autowired private InventoryService inventory;
    @Autowired private HeroMainPowerService power;
    @Autowired private GameClock clock;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;
    @Autowired private BagRandomBoxService boxes;
    @MockitoSpyBean private HeroBattleInputService inputs;
    @MockitoSpyBean private WorldLevelService worlds;
    @MockitoSpyBean private RewardFeedbackService feedback;

    private record Player(String id, String token) {}

    /** 低等级能读取门槛，不得写。世界等级取服务端，空阵、越界或跳层都不扣券。 */
    @Test
    void validatesGateAndProgressBeforePaying() {
        var p = player(139, 0);
        var initial = service.info(p.token());
        assertEquals(140, initial.getRequiredRoleLevel());
        assertEquals(1, initial.getRequiredWorldLevel());
        assertEquals(6, initial.getMaxSweepCount());
        for (int domain : List.of(1, 2)) {
            reject("HADES_ROLE_LEVEL", () -> service.challenge(p.token(), challenge(domain, 1)));
            reject("HADES_ROLE_LEVEL", () -> service.sweep(p.token(), sweep(domain, 0)));
        }
        level(p, 140);
        doReturn(new WorldLevelService.Snapshot("local-1", 0, 0, 0, 1)).when(worlds).current("local-1");
        reject("HADES_WORLD_LEVEL", () -> service.challenge(p.token(), challenge(1, 1)));
        reject("HADES_WORLD_LEVEL", () -> service.sweep(p.token(), sweep(2, 0)));
        doReturn(new WorldLevelService.Snapshot("local-1", 1, 1, 1, 2)).when(worlds).current("local-1");
        for (int domain : List.of(0, 3, -1)) {
            reject("HADES_INVALID", () -> service.challenge(p.token(), challenge(domain, 1)));
            reject("HADES_INVALID", () -> service.sweep(p.token(), sweep(domain, 0)));
            reject("HADES_INVALID", () -> rank(p, domain));
        }
        reject("HADES_INVALID", () -> service.challenge(p.token(), challenge(1, 1).toBuilder()
                .setRequestId("bad").build()));
        for (int floor : List.of(0, 13, -1)) {
            reject("HADES_INVALID", () -> service.challenge(p.token(), challenge(1, floor)));
        }
        for (int count : List.of(-1, 6)) {
            reject("HADES_INVALID", () -> service.sweep(p.token(), sweep(2, count)));
        }
        reject("HADES_SWEEP_LOCKED", () -> service.sweep(p.token(), sweep(1, 0)));
        reject("HADES_FLOOR_MISMATCH", () -> service.challenge(p.token(), challenge(2, 2)));
        reject("HADES_EMPTY_TEAM", () -> service.challenge(p.token(), challenge(1, 1)));
        assertEquals(initial, service.info(p.token()));
        team(p, false);
        reject("HADES_TICKET_INSUFFICIENT", () -> service.challenge(p.token(), challenge(1, 1)));
        assertEquals(0, receipts(p));
    }

    /** 真实弱队失败同号并发只扣一次。次日等级与门票均不满足时原战报仍可恢复。 */
    @Test
    void lossIsChargedOnceAndRestoredBeforeReset() throws Exception {
        var p = player(140, 1);
        team(p, false);
        var before = service.info(p.token());
        var cmd = challenge(1, 1);
        var loss = race(() -> service.challenge(p.token(), cmd));
        assertFalse(loss.getWon());
        assertFalse(loss.getFirstClear());
        assertEquals(0, loss.getRewardsCount());
        assertEquals(before.toBuilder().setAssetRevision(before.getAssetRevision() + 1).build(), loss.getState());
        assertEquals(0, quantity(p, 901826));
        assertEquals(1, quantity(p, 901827));
        assertArrayEquals(loss.getBattleReport().toByteArray(), jdbc.queryForObject(
                "SELECT report_bytes FROM game_hades_request WHERE role_id=?", byte[].class, p.id()));
        assertEquals(1, receipts(p));
        try {
            clock.setEpochSeconds(before.getResetAtSeconds() + 1);
            level(p, 139);
            assertArrayEquals(loss.toByteArray(), service.challenge(p.token(), cmd).toByteArray());
            reject("IDEMPOTENCY_CONFLICT", () -> service.challenge(p.token(), cmd.toBuilder().setDomain(2).build()));
            jdbc.update("UPDATE game_hades_request SET report_bytes=? WHERE role_id=?", new byte[]{1}, p.id());
            assertThrows(IllegalStateException.class, () -> service.challenge(p.token(), cmd));
            assertEquals(1, receipts(p));
        } finally {
            clock.reset();
        }
    }

    /** 两域全通并核每一层券耗和速度宝石。有效攻击只在测试输入提高，不替换胜负或战报。 */
    @Test
    void clearsBothDomainsAndOpensEveryBoxFromActualSweeps() {
        var p = player(140, 24);
        team(p, true);
        long revision = roles.revision(p.id());
        int expectedPower = power.current(p.token()).total();
        assertTrue(expectedPower > 0);
        clearInvocations(feedback);
        int largest = 0;
        for (int domain : List.of(1, 2)) {
            int ticket = 901825 + domain;
            for (int floor = 1; floor <= 12; floor++) {
                var cmd = challenge(domain, floor);
                long balance = quantity(p, ticket);
                var win = service.challenge(p.token(), cmd);
                largest = Math.max(largest, win.getSerializedSize());
                assertTrue(win.getWon() && win.getFirstClear());
                assertEquals(floor, win.getFloor());
                assertEquals(++revision, win.getState().getAssetRevision());
                assertEquals(balance - (floor <= 6 ? 1 : 2), quantity(p, ticket));
                int gem = floor == 12 ? 1031005 : 1031001 + (floor - 1) / 3;
                assertEquals(Map.of(901904, 1L, 906201, 10L, gem, 1L), items(win.getRewardsList()));
                assertEquals(win, service.challenge(p.token(), cmd));
                var own = rank(p, domain).getOwn();
                assertEquals(expectedPower, own.getPower());
                assertTrue(own.getReachedAt() > 0 && own.getRank() > 0);
                assertEquals(floor, own.getFloor());
            }
            reject("HADES_MAX_FLOOR", () -> service.challenge(p.token(), challenge(domain, 12)));
        }
        assertTrue(largest < GameProtocolCodec.FRAME_LIMIT);
        assertEquals(240, quantity(p, 906201));
        assertEquals(24, quantity(p, 901904));
        assertEquals(24, receipts(p));
        verifyNoInteractions(feedback);
        var first = service.sweep(p.token(), sweep(1, 0));
        var second = service.sweep(p.token(), sweep(2, 1));
        for (var result : List.of(first, second)) {
            var expected = new TreeMap<Integer, Long>();
            int d = result.getDomain();
            expected.put(1031001, 12L);
            expected.put(904200 + d, 6L);
            expected.put(904202 + d, 6L);
            for (int floor = 1; floor <= 12; floor++) {
                expected.put(904000 + (d - 1) * 100 + floor, 1L);
            }
            assertEquals(expected, items(result.getRewardsList()));
            assertEquals(12, result.getSweptFloor());
            assertEquals(++revision, result.getState().getAssetRevision());
        }
        int opened = 0;
        for (int base : List.of(904000, 904100, 904200)) {
            for (int i = 1; i <= (base == 904200 ? 4 : 12); i++) {
                int item = base + i;
                long before = quantity(p, item);
                assertTrue(before >= 1);
                var request = new BagRandomBoxService.Request(item, null, 1, id());
                var actual = boxes.use(p.token(), request);
                assertEquals(actual, boxes.use(p.token(), request));
                assertFalse(actual.notice().items().isEmpty());
                assertEquals(before - 1, quantity(p, item));
                opened++;
            }
        }
        System.out.printf("[R144] wins=24 maxReceipt=%d tokens=36 cups=24 shards=240 opened=%d%n", largest, opened);
    }

    /** 两域共用次序，第三次之后每次多收 500 钻。隔日重放先于日切且无二次弹窗。 */
    @Test
    void sharesSixSweepsAndReplaysOriginalReceiptAcrossShanghaiMidnight() throws Exception {
        var p = player(140, 6);
        var initial = service.info(p.token());
        seed(p.id(), 2, 3);
        long reset = initial.getResetAtSeconds();
        try {
            clock.setEpochSeconds(reset - 1);
            clearInvocations(feedback);
            var cmd = sweep(1, 0);
            var original = race(() -> service.sweep(p.token(), cmd));
            assertEquals(Map.of(1031001, 2L, 904001, 1L, 904002, 1L, 904201, 2L), items(original.getRewardsList()));
            assertEquals(1, original.getSweepCount());
            reject("IDEMPOTENCY_CONFLICT", () -> service.sweep(p.token(), cmd.toBuilder().setDomain(2).build()));
            for (int i = 1; i < 6; i++) {
                if (i == 3) {
                    reject("HADES_SWEEP_COUNT_MISMATCH", () -> service.sweep(p.token(), sweep(2, 2)));
                    assertEquals(1500, diamonds(p));
                }
                var result = service.sweep(p.token(), sweep(i % 2 + 1, i));
                assertEquals(i + 1, result.getSweepCount());
                assertEquals(2 + i % 2, result.getSweptFloor());
                assertEquals(initial.getAssetRevision() + i + 1, result.getState().getAssetRevision());
                assertEquals(5 - i, quantity(p, 901826));
                assertEquals(5 - i, quantity(p, 901827));
                assertEquals(1500 - 500 * Math.max(i - 2, 0), diamonds(p));
            }
            reject("HADES_SWEEP_COUNT_MAX", () -> service.sweep(p.token(), sweep(2, 5)));
            clock.setEpochSeconds(reset);
            assertEquals(original, service.sweep(p.token(), cmd));
            assertEquals(6, jdbc.queryForObject("SELECT sweep_count FROM game_hades_role WHERE role_id=?",
                    Integer.class, p.id()));
            var today = service.info(p.token());
            assertEquals(0, today.getSweepCount());
            assertEquals(2, today.getDomain1Floor());
            assertEquals(3, today.getDomain2Floor());
            assertEquals(reset + 86400, today.getResetAtSeconds());
            assertEquals(original, service.sweep(p.token(), cmd));
            assertEquals(6, receipts(p));
            verify(feedback, times(6)).publish(anyString(), eq(p.id()), anyLong(),
                    eq(RewardFeedbackService.Mode.POPUP), any(), anyString());
        } finally {
            clock.reset();
        }
    }

    /** 双券或钻石任意一项不足，全组费用与日次均不变。成功事务显式回滚也不能残留回执。 */
    @Test
    void atomicPaymentAndPersistence() {
        var p = player(140, 2);
        service.info(p.token());
        seed(p.id(), 6, 0);
        jdbc.update("UPDATE game_hades_role SET sweep_count=3 WHERE role_id=?", p.id());
        var initial = service.info(p.token());
        var cmd = sweep(1, 3);
        reject("HADES_SWEEP_LOCKED", () -> service.sweep(p.token(), sweep(2, 3)));
        for (int missing : List.of(901826, 901827, 900002)) {
            jdbc.update("UPDATE game_inventory SET quantity=CASE WHEN item_id=? THEN 0 ELSE 2 END "
                    + "WHERE role_id=? AND item_id IN (901826,901827)", missing, p.id());
            jdbc.update("UPDATE game_role SET diamonds=? WHERE id=?", missing == 900002 ? 499 : 500, p.id());
            reject(missing == 900002 ? "NOT_ENOUGH_DIAMONDS" : "HADES_TICKET_INSUFFICIENT",
                    () -> service.sweep(p.token(), cmd));
            assertEquals(missing == 901826 ? 0 : 2, quantity(p, 901826));
            assertEquals(missing == 901827 ? 0 : 2, quantity(p, 901827));
            assertEquals(missing == 900002 ? 499 : 500, diamonds(p));
            assertEquals(initial, service.info(p.token()));
        }
        jdbc.update("UPDATE game_role SET diamonds=500 WHERE id=?", p.id());
        tx.executeWithoutResult(status -> {
            assertEquals(4, service.sweep(p.token(), cmd).getSweepCount());
            status.setRollbackOnly();
        });
        assertEquals(0, receipts(p));
        assertEquals(0, quantity(p, 904001));
        assertEquals(500, diamonds(p));
        assertEquals(initial, service.info(p.token()));
    }

    /** 百名窗口内测试先达、同秒战力和稳定的 UUID 末排序，区服或域不得串入。 */
    @Test
    void ranksExactlyOneHundredPerServerAndDomain() {
        var signed = login.login("rank_" + id().substring(0, 12), "local-2");
        var p = new Player(signed.role().id(), "Bearer " + signed.session().accessToken());
        assertEquals(0, rank(p, 1).getOwn().getRank());
        seed(p.id(), 1, 12);
        jdbc.update("UPDATE game_hades_role SET domain1_power=777,domain2_reached_at=1 WHERE role_id=?", p.id());
        var ids = new ArrayList<String>();
        for (int i = 0; i < 102; i++) {
            String owner = roles.create("r_" + id().substring(0, 13), i == 101 ? "local-1" : "local-2").id();
            ids.add(owner);
            jdbc.update("""
                    INSERT INTO game_hades_role(role_id,reset_day,domain1_floor,domain1_reached_at,domain1_power)
                    VALUES (?,CURRENT_DATE,?,?,?)
                    """, owner, i == 101 ? 12 : 11, i == 0 ? 1 : 2, i);
        }
        jdbc.update("UPDATE game_hades_role SET domain1_power=99 WHERE role_id=?", ids.get(100));
        var rank = rank(p, 1);
        assertEquals(100, rank.getEntriesCount());
        assertEquals(ids.getFirst(), rank.getEntries(0).getRoleId());
        assertEquals(ids.subList(99, 101).stream().sorted().toList(),
                rank.getEntriesList().subList(1, 3).stream().map(HadesRankEntry::getRoleId).toList());
        assertEquals(100, rank.getEntries(99).getRank());
        assertEquals(0, rank.getOwn().getRank());
        assertEquals(1, rank.getOwn().getFloor());
        assertEquals(777, rank.getOwn().getPower());
        assertEquals(1, rank(p, 2).getOwn().getRank());
        assertTrue(rank.getSerializedSize() < GameProtocolCodec.FRAME_LIMIT);
    }

    private Player player(int level, int tickets) {
        var signed = login.login("h_" + id().substring(0, 15));
        var p = new Player(signed.role().id(), "Bearer " + signed.session().accessToken());
        jdbc.update("UPDATE game_role SET role_level=?,diamonds=1500 WHERE id=?", level, p.id());
        if (tickets > 0) {
            tx.executeWithoutResult(status -> {
                roles.lock(p.id());
                inventory.credit(p.id(), 901826, tickets);
                inventory.credit(p.id(), 901827, tickets);
            });
        }
        return p;
    }

    private void level(Player p, int level) {
        jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, p.id());
    }

    private void seed(String owner, int first, int second) {
        jdbc.update("UPDATE game_hades_role SET domain1_floor=?,domain2_floor=? WHERE role_id=?", first, second, owner);
    }

    /** 用同一名真实持久英雄区分弱队和必胜输入，不修改玩家面板或 Boss 的任何属性。 */
    private void team(Player p, boolean strong) {
        String hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10104004,1,4,0)",
                hero, p.id());
        formations.save(p.token(), new MainFormationCommandService.Save(id(), 0L, 1, List.of(new Lineup.Slot(2, hero))));
        if (strong) {
            doAnswer(call -> {
                var input = (HeroBattleInputService.Input) call.callRealMethod();
                var unit = input.units().getFirst();
                var attributes = new HashMap<>(unit.attributes());
                attributes.put(220, 900_000_000L);
                attributes.put(223, 100_000_000L);
                attributes.put(101, 10_000L);
                var attacker = new HeroBattleInputService.Unit(unit.position(), unit.hero(), attributes, unit.skills(),
                        HeroBattleAttributeUtils.opening(attributes), unit.skillSchedule(), unit.element());
                return new HeroBattleInputService.Input(input.assetRevision(), input.lineupVersion(), input.formationId(),
                        List.of(attacker), input.pending(), input.dragon(), input.goddess());
            }).when(inputs).current(p.token());
        }
    }

    private HadesRankState rank(Player p, int domain) {
        return service.rank(p.token(), HadesRankRequest.newBuilder().setDomain(domain).build());
    }

    private long quantity(Player p, int item) {
        return inventory.find(p.id(), item).map(InventoryService.Item::quantity).orElse(0L);
    }

    private long diamonds(Player p) {
        return roles.findById(p.id()).orElseThrow().diamonds();
    }

    private int receipts(Player p) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_hades_request WHERE role_id=?", Integer.class, p.id());
    }

    private static Map<Integer, Long> items(List<SmithItemAmount> rewards) {
        return rewards.stream().collect(Collectors.toMap(SmithItemAmount::getItemId, SmithItemAmount::getQuantity));
    }

    private static HadesChallengeRequest challenge(int domain, int floor) {
        return HadesChallengeRequest.newBuilder().setRequestId(id()).setDomain(domain).setExpectedFloor(floor).build();
    }

    private static HadesSweepRequest sweep(int domain, int count) {
        return HadesSweepRequest.newBuilder().setRequestId(id()).setDomain(domain).setExpectedSweepCount(count).build();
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
