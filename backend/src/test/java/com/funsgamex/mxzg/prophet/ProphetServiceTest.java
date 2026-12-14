/** 隔离 H2 实际提交先知结算，检查发放、持久回执、置换继承和互斥。 */
package com.funsgamex.mxzg.prophet;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.doAnswer;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules.Kind;
import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.hero.GodEquipmentRules;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.prophet.ProphetService.Decision;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.spirit.SpiritInventoryService;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:prophet;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
@RecordApplicationEvents
class ProphetServiceTest {
    private record Player(String account, String id, String token) {}

    @Autowired private ProphetService service;
    @MockitoSpyBean private ProphetRules rules;
    @Autowired private DevelopmentLoginService login;
    @Autowired private InventoryService inventory;
    @Autowired private RoleRepository roles;
    @Autowired private HeroRepository heroes;
    @Autowired private GodEquipmentRules godRules;
    @Autowired private GodEquipmentRepository godEquipment;
    @Autowired private SpiritInventoryService spirits;
    @Autowired private PlatformTransactionManager transactions;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ApplicationEvents events;

    /** 首抽由永久成功数决定，失败不占号，累计跨池而幸运值按池推进。 */
    @Test
    void drawIsAtomicAndOnlyFirstSuccessEmitsFacts() {
        var p = player(19);
        String request = uuid();
        String token = p.token();
        failWith("PROPHET_LEVEL", () -> service.draw(token, request, 1));
        level(p, 20);
        failWith("PROPHET_INVALID_POOL", () -> service.draw(token, request, 5));
        failWith("INVALID_MESSAGE", () -> service.draw(token, "bad", 1));
        failWith("PROPHET_INSUFFICIENT_ORBS", () -> service.draw(token, request, 1));
        assertTrue(service.state(token).firstDrawAvailable());
        credit(p, 900601, 4);
        long before = roles.revision(p.id());
        events.clear();
        var receipt = service.draw(token, request, 1);
        assertEquals(before + 1, receipt.assetRevision());
        assertEquals(3, receipt.actual().items().size());
        assertEquals(50, receipt.actual().items().getFirst().credited());
        assertTrue(rules.preview(1, 3).entries().stream().anyMatch(row ->
                row.weight() > 0 && row.reward().itemId() == receipt.actual().items().getFirst().itemId()));
        assertEquals(30, quantity(p, 900602));
        assertEquals(1, quantity(p, 900603));
        assertEquals(3, quantity(p, 900601));
        assertFalse(receipt.state().firstDrawAvailable());
        assertEquals(List.of(1, 0, 0, 0), receipt.state().poolMiss());
        assertEquals(receipt, service.draw(token, request, 1));
        failWith("IDEMPOTENCY_CONFLICT", () -> service.draw(token, request, 2));
        failWith("IDEMPOTENCY_CONFLICT", () -> service.swapBegin(token, request, uuid(), 10104004, 4));
        assertEquals(1, events.stream(QuestProgressEvent.class).filter(e -> e.metric() == QuestMetric.PROPHECY).count());
        assertEquals(1, events.stream(HeroPassFact.class).filter(e -> e.kind() == Kind.PROPHECY).count());
        assertEquals(1, events.stream(AssetSyncService.Changed.class).count());
        var second = service.draw(token, uuid(), 2);
        assertEquals(List.of(1, 1, 0, 0), second.state().poolMiss());
        service.draw(token, uuid(), 3);
        var fourth = service.draw(token, uuid(), 4);
        assertEquals(4, fourth.state().totalDraws());
        assertEquals(receipt, service.draw(token, request, 1));
        assertEquals(4, service.state(token).revision());
        jdbc.update("UPDATE game_prophet_request SET receipt_hash=? WHERE role_id=? AND request_id=?",
                "f".repeat(64), p.id(), request);
        assertThrows(IllegalStateException.class, () -> service.draw(token, request, 1));
        assertEquals(before + 4, roles.revision(p.id()));
    }

    /** 火系普通阶段没有清零项，跨登录核实从首抽起连续三十次后保底。 */
    @Test
    void thirtyMissesForceNextDrawEvenAfterRelogin() {
        var p = player(20);
        credit(p, 900601, 31);
        for (int miss = 1; miss <= 30; miss++) {
            var state = service.draw(p.token(), uuid(), 1).state();
            assertEquals(List.of(miss, 0, 0, 0), state.poolMiss());
        }
        String token = relogin(p);
        assertEquals(30, service.state(token).poolMiss().getFirst());
        var guaranteed = service.draw(token, uuid(), 1);
        assertEquals(List.of(0, 0, 0, 0), guaranteed.state().poolMiss());
        assertEquals(31, guaranteed.state().totalDraws());
        assertTrue(rules.preview(1, 2).entries().stream().anyMatch(row ->
                row.reward().itemId() == guaranteed.actual().items().getFirst().itemId()));
        assertEquals(930, quantity(p, 900602));
        assertEquals(31, quantity(p, 900603));
    }

    /** 最后一种副产溢出时，先扣的球、主产物、精华和状态全部回滚。 */
    @Test
    void failureInLastBonusRollsBackWholeDraw() {
        var p = player(20);
        credit(p, 900601, 1);
        credit(p, 900603, Long.MAX_VALUE);
        long before = roles.revision(p.id());
        events.clear();
        assertThrows(ArithmeticException.class, () -> service.draw(p.token(), uuid(), 4));
        assertEquals(1, quantity(p, 900601));
        assertEquals(0, quantity(p, 900602));
        assertEquals(before, roles.revision(p.id()));
        assertEquals(0, service.state(p.token()).revision());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_prophet_request WHERE role_id=?", Integer.class, p.id()));
    }

    /** 发起时同时校验归属、模板、现星、阵营和费用。 */
    @Test
    void beginRejectsChangedOrIneligibleHeroes() {
        var p = player(19);
        String token = p.token();
        String hero = hero(p, 10104004, 4);
        failWith("PROPHET_LEVEL", () -> service.swapBegin(token, uuid(), hero, 10104004, 4));
        level(p, 20);
        failWith("PROPHET_INSUFFICIENT_ESSENCE", () -> service.swapBegin(token, uuid(), hero, 10104004, 4));
        credit(p, 900602, 100);
        failWith("PROPHET_HERO_CHANGED", () -> service.swapBegin(token, uuid(), hero, 10104005, 4));
        failWith("PROPHET_HERO_CHANGED", () -> service.swapBegin(token, uuid(), hero, 10104004, 5));
        String foreign = hero(player(20), 10104004, 4);
        failWith("PROPHET_HERO_CHANGED", () -> service.swapBegin(token, uuid(), foreign, 10104004, 4));
        for (int template : List.of(10405005, 10505005)) {
            String invalid = hero(p, template, 5);
            failWith("PROPHET_HERO_UNSUPPORTED", () -> service.swapBegin(token, uuid(), invalid, template, 5));
        }
        String high = hero(p, 10105010, 6);
        failWith("PROPHET_HERO_UNSUPPORTED", () -> service.swapBegin(token, uuid(), high, 10105010, 6));
        assertEquals(100, quantity(p, 900602));
        assertNull(service.state(token).pending());
    }

    /** 三系分别验证两个收费档。放弃可跨等级恢复，不能误取消下一笔。 */
    @Test
    void discardNeverRefundsAndOldDecisionsCannotResolveAnotherSwap() {
        var p = player(20);
        credit(p, 900602, 360);
        String previous = uuid();
        int spent = 0;
        for (int template : List.of(10104004, 10204004, 10304004, 10105006, 10204013, 10305006)) {
            int star = spent < 60 ? 4 : 5;
            int cost = star == 4 ? 20 : 100;
            String hero = hero(p, template, star);
            String request = uuid();
            String token = p.token();
            var start = service.swapBegin(token, request, hero, template, star);
            assertEquals(start, service.swapBegin(token, request, hero, template, star));
            assertEquals(cost, start.state().pending().paidCount());
            assertNotEquals(template, start.state().pending().targetTemplateId());
            spent += cost;
            assertEquals(360 - spent, quantity(p, 900602));
            String stale = previous;
            failWith("PROPHET_SWAP_MISMATCH", () -> service.swapResolve(token, uuid(), stale, Decision.ACCEPT));
            failWith("PROPHET_SWAP_PENDING", () -> service.swapBegin(token, uuid(), hero, template, star));
            failWith("PROPHET_INVALID_DECISION", () -> service.swapResolve(token, uuid(), request, null));
            level(p, 1);
            failWith("PROPHET_LEVEL", () -> service.swapResolve(token, uuid(), request, Decision.ACCEPT));
            String discard = uuid();
            var end = service.swapResolve(token, discard, request, Decision.DISCARD);
            assertEquals(end, service.swapResolve(token, discard, request, Decision.DISCARD));
            failWith("IDEMPOTENCY_CONFLICT", () -> service.swapResolve(token, discard, request, Decision.ACCEPT));
            assertNull(end.state().pending());
            assertEquals(template, heroes.find(p.id(), hero).orElseThrow().templateId());
            assertEquals(360 - spent, quantity(p, 900602));
            level(p, 20);
            previous = request;
        }
        assertEquals(12, service.state(p.token()).revision());
    }

    /** 置换四星不能误计为五星，重放也不能重复触发任务。 */
    @Test
    void fourStarAcceptanceEmitsItsActualStarOnlyOnce() {
        var p = player(20);
        String source = hero(p, 10104004, 4);
        credit(p, 900602, 20);
        String begin = uuid();
        service.swapBegin(p.token(), begin, source, 10104004, 4);
        events.clear();
        String request = uuid();
        var result = service.swapResolve(p.token(), request, begin, Decision.ACCEPT);
        assertEquals(result, service.swapResolve(p.token(), request, begin, Decision.ACCEPT));
        assertEquals(List.of(4), events.stream(HeroPassFact.class).filter(e -> e.kind() == Kind.GET_HERO)
                .map(HeroPassFact::target).toList());
        assertEquals(0, result.state().totalDraws());
        assertEquals(4, heroes.find(p.id(), source).orElseThrow().star());
    }

    /** 原生四星升五星应按五星收费、四星组选目标，原实例和全部可用穿戴持久保留。 */
    @Test
    void upgradedHeroKeepsInstanceGrowthAndEquipmentAfterReconnect() {
        var p = player(70);
        String role = p.id();
        String hero = hero(p, 10104004, 5);
        jdbc.update("UPDATE game_hero SET hero_level=31,stage=1 WHERE id=?", hero);
        jdbc.update("INSERT INTO game_equipment(id,role_id,hero_id,template_id,slot) VALUES (?,?,?,1001001,1)",
                uuid(), role, hero);
        jdbc.update("INSERT INTO game_hero_jewel(id,role_id,hero_id,template_id,slot) VALUES (?,?,?,1011001,1)",
                uuid(), role, hero);
        jdbc.update("INSERT INTO game_hero_artifact(id,role_id,hero_id,template_id,slot) VALUES (?,?,?,908101,1)",
                uuid(), role, hero);
        var tx = new TransactionTemplate(transactions);
        tx.executeWithoutResult(status -> {
            var definition = godRules.require(1040101);
            String instance = godEquipment.create(role, definition, godRules.rollModifiers(definition, new Random(1)));
            godEquipment.wear(role, instance, hero);
            spirits.grant(role, 2000002, 1, new Random(2));
        });
        var spirit = tx.execute(status -> spirits.current(role));
        credit(p, 900602, 100);
        long before = roles.revision(role);
        int count = heroes.countFiveStarAcquisitions(role);
        String begin = uuid();
        var start = service.swapBegin(p.token(), begin, hero, 10104004, 5);
        int target = start.state().pending().targetTemplateId();
        assertTrue(List.of(10104005, 10104012, 10104016, 10104017).contains(target));
        assertEquals(100, start.state().pending().paidCount());
        assertEquals(before + 1, start.assetRevision());
        String token = relogin(p);
        long afterLogin = roles.revision(role);
        assertEquals(start.state(), service.state(token));
        assertEquals(start, service.swapBegin(token, begin, hero, 10104004, 5));
        String request = uuid();
        jdbc.update("UPDATE game_hero SET is_locked=TRUE WHERE id=?", hero);
        failWith("PROPHET_HERO_LOCKED", () -> service.swapResolve(token, request, begin, Decision.ACCEPT));
        jdbc.update("UPDATE game_hero SET is_locked=FALSE WHERE id=?", hero);
        events.clear();
        var end = service.swapResolve(token, request, begin, Decision.ACCEPT);
        assertEquals(end, service.swapResolve(token, request, begin, Decision.ACCEPT));
        assertEquals(afterLogin + 1, end.assetRevision());
        assertEquals(end.assetRevision(), roles.revision(role));
        assertNull(end.state().pending());
        assertEquals(0, end.state().totalDraws());
        assertTrue(end.state().firstDrawAvailable());
        assertEquals(0, quantity(p, 900602));
        var changed = heroes.find(role, hero).orElseThrow();
        assertEquals(target, changed.templateId());
        assertEquals(5, changed.star());
        assertEquals(31, changed.level());
        assertEquals(1, changed.stage());
        assertNotNull(changed.panelStats());
        assertTrue(heroes.illustrations(role).contains(new HeroRepository.Illustration(target, 5)));
        assertEquals(count, heroes.countFiveStarAcquisitions(role));
        for (String table : List.of("game_equipment", "game_hero_jewel", "game_hero_artifact", "game_god_equipment")) {
            assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM " + table + " WHERE role_id=? AND hero_id=?",
                    Integer.class, role, hero));
        }
        assertEquals(spirit, tx.execute(status -> spirits.current(role)));
        assertEquals(List.of(5), events.stream(HeroPassFact.class).filter(e -> e.kind() == Kind.GET_HERO)
                .map(HeroPassFact::target).toList());
        assertEquals(0, events.stream(QuestProgressEvent.class).filter(e -> e.metric() == QuestMetric.PROPHECY).count());
    }

    /** 同时开始的两次请求串行获得版本 1/2，确认和取消只能有一个提交。 */
    @Test
    void concurrentFirstDrawAndOppositeDecisions() throws Exception {
        var p = player(20);
        String token = p.token();
        credit(p, 900601, 2);
        // 首抽奖励也在普通池内，直接观察真实抽取阶段，不能用产物反推。
        var stages = new ConcurrentLinkedQueue<Integer>();
        doAnswer(call -> {
            var result = (ProphetRules.Draw) call.callRealMethod();
            stages.add(result.type());
            return result;
        }).when(rules).draw(anyInt(), anyLong(), anyInt(), any());
        var draws = race(() -> service.draw(token, uuid(), 1), () -> service.draw(token, uuid(), 1));
        assertEquals(List.of(3, 1), List.copyOf(stages));
        assertEquals(List.of(1L, 2L), draws.stream().map(r -> r.state().totalDraws()).sorted().toList());
        assertEquals(0, quantity(p, 900601));
        assertEquals(60, quantity(p, 900602));
        String hero = hero(p, 10104004, 4);
        String begin = uuid();
        var pending = service.swapBegin(token, begin, hero, 10104004, 4).state().pending();
        var decisions = race(() -> resolve(token, begin, Decision.ACCEPT), () -> resolve(token, begin, Decision.DISCARD));
        assertEquals(1, decisions.stream().filter("PROPHET_SWAP_NOT_FOUND"::equals).count());
        assertEquals(decisions.contains("ACCEPT") ? pending.targetTemplateId() : 10104004,
                heroes.find(p.id(), hero).orElseThrow().templateId());
        assertEquals(40, quantity(p, 900602));
        assertEquals(4, service.state(token).revision());
    }

    private String resolve(String token, String begin, Decision decision) {
        try {
            service.swapResolve(token, uuid(), begin, decision);
            return decision.name();
        } catch (ResponseStatusException ex) {
            return ex.getReason();
        }
    }

    private static <T> List<T> race(Callable<T> a, Callable<T> b) throws Exception {
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var results = List.of(a, b).stream().map(task -> pool.submit(() -> {
                start.await(5, TimeUnit.SECONDS);
                return task.call();
            })).toList();
            return List.of(results.getFirst().get(15, TimeUnit.SECONDS), results.getLast().get(15, TimeUnit.SECONDS));
        }
    }

    private Player player(int level) {
        String account = "prop_" + uuid().substring(0, 12);
        var session = login.login(account);
        var p = new Player(account, session.role().id(), "Bearer " + session.session().accessToken());
        level(p, level);
        return p;
    }

    private String relogin(Player player) {
        return "Bearer " + login.login(player.account()).session().accessToken();
    }

    private void level(Player p, int level) {
        jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, p.id());
    }

    private void credit(Player p, int itemId, long amount) {
        new TransactionTemplate(transactions).executeWithoutResult(status -> inventory.credit(p.id(), itemId, amount));
    }

    private long quantity(Player p, int itemId) {
        return inventory.find(p.id(), itemId).map(InventoryService.Item::quantity).orElse(0L);
    }

    private String hero(Player p, int template, int star) {
        String id = uuid();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,?,1,?)",
                id, p.id(), template, star);
        return id;
    }

    private static String uuid() {
        return UUID.randomUUID().toString();
    }

    private static void failWith(String reason, Runnable action) {
        assertEquals(reason, assertThrows(ResponseStatusException.class, action::run).getReason());
    }
}
