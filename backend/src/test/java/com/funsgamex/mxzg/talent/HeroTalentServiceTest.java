/** 天赋 H2 集成测试。用真实角色和消耗入口核对双槽、回执、战力及英雄销毁语义。 */
package com.funsgamex.mxzg.talent;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.altar.AltarService;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.hero.HeroStarService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.prophet.ProphetService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:hero_talent;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
@RecordApplicationEvents
class HeroTalentServiceTest {
    private static final int SPEED = 150010001;
    @Autowired private DevelopmentLoginService login;
    @Autowired private HeroTalentService service;
    @Autowired private HeroTalentSocketHandler handler;
    @Autowired private ObjectMapper mapper;
    @Autowired private InventoryService inventory;
    @Autowired private RoleRepository roles;
    @Autowired private HeroRepository heroes;
    @Autowired private HeroMainPowerService powers;
    @Autowired private HeroStarService stars;
    @Autowired private AltarService altar;
    @Autowired private ProphetService prophet;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;
    @Autowired private ApplicationEvents events;
    private String role;
    private String token;

    @BeforeEach
    void enter() {
        var entry = login.login("talent_" + id().substring(0, 12), "local-1");
        role = entry.role().id();
        token = "Bearer " + entry.session().accessToken();
        jdbc.update("UPDATE game_role SET role_level=100, diamonds=1000 WHERE id=?", role);
    }

    @Test
    void independentGatesEmptySlotAndDuplicateSkill() {
        String hero = hero(10105008, 5);
        give(920001, 4);
        give(920002, 1);
        reject("STAR_REQUIRED", () -> service.learn(token, id(), hero, 1, SPEED));
        star(hero, 6);
        assertEquals(1, service.learn(token, id(), hero, 1, SPEED).level());
        reject("NOT_EMPTY", () -> service.learn(token, id(), hero, 1, SPEED));
        String other = hero(10105008, 10);
        reject("STAR_REQUIRED", () -> service.learn(token, id(), other, 2, SPEED));
        star(other, 11);
        var second = service.learn(token, id(), other, 2, SPEED);
        assertEquals(List.of(new HeroTalentState.Slot(2, SPEED, 1)), second.hero().talents().slots());
        reject("DUPLICATE", () -> service.learn(token, id(), other, 1, SPEED));
        assertEquals(2, service.learn(token, id(), other, 1, 150020001).hero().talents().slots().size());
        service.forget(token, id(), other, 2);
        star(other, 10);
        var again = service.learn(token, id(), other, 2, SPEED);
        assertEquals(1, again.level(), "有空槽记录时不重复判星");
        assertEquals(1, amount(920001));
    }

    @ParameterizedTest
    @CsvSource({"1,1,0,100,1375", "2,4,10000,200,10500", "3,9,30000,500,28500"})
    void exactCostRefundAndFrozenReplay(int level, int stones, int mana, int diamonds, int refund) {
        String hero = hero(10105008, 6);
        jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,2,?)", role, hero);
        give(920001, stones);
        if (mana > 0) {
            give(901401, mana);
        }
        var base = heroes.find(role, hero).orElseThrow().panelStats();
        int initialPower = powers.readCurrentForRole(role);
        long before = roles.revision(role);
        events.clear();
        var first = service.learn(token, id(), hero, 1, SPEED);
        var last = first;
        for (int i = 2; i <= level; i++) {
            var next = service.upgrade(token, id(), hero, 1);
            assertEquals(i, next.level());
            assertEquals(next, service.upgrade(token, next.requestId(), hero, 1));
            assertTrue(next.hero().panelStats().values().spd() > last.hero().panelStats().values().spd());
            last = next;
        }
        if (level == 3) {
            reject("MAX_LEVEL", () -> service.upgrade(token, id(), hero, 1));
        }
        assertTrue(first.hero().panelStats().values().spd() > base.values().spd());
        assertEquals(last.hero().talents(), heroes.list(role).stream().filter(h -> h.id().equals(hero))
                .findFirst().orElseThrow().talents());
        assertEquals(powers.readCurrentForRole(role), power());
        assertTrue(power() > initialPower);
        assertEquals(0, amount(920001));
        assertEquals(0, amount(901401));
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
        var result = service.forget(token, id(), hero, 1);
        assertEquals(result, service.forget(token, result.requestId(), hero, 1));
        assertEquals(first, service.learn(token, first.requestId(), hero, 1, SPEED));
        assertEquals(List.of(new HeroTalentState.Slot(1, 0, 0)), result.hero().talents().slots());
        assertEquals(0, result.level());
        assertEquals(0, result.skillType());
        assertEquals(initialPower, power());
        assertEquals(0, amount(920001));
        assertEquals(refund, amount(901401));
        assertEquals(1000 - diamonds, roles.findById(role).orElseThrow().diamonds());
        assertEquals(901401, result.actual().items().getFirst().itemId());
        assertEquals(refund, result.actual().items().getFirst().credited());
        assertEquals(before + level + 1, result.assetRevision());
        assertEquals(result.assetRevision(), roles.revision(role));
        assertEquals(level + 1, events.stream(AssetSyncService.Changed.class).count());
        var notices = events.stream(RewardFeedbackService.Committed.class).toList();
        assertEquals(1, notices.size());
        assertEquals(RewardFeedbackService.Mode.POPUP, notices.getFirst().notice().mode());
        assertEquals(result.receiptId(), notices.getFirst().notice().receiptId());
        reject("NOT_LEARNED", () -> service.forget(token, id(), hero, 1));
    }

    @Test
    void rejectsUnknownTargetsInvalidSkillsAndRequestConflicts() {
        String hero = hero(10105008, 6);
        var foreign = login.login("other_" + id().substring(0, 12), "local-1");
        String stranger = "Bearer " + foreign.session().accessToken();
        reject("HERO_NOT_FOUND", () -> service.learn(stranger, id(), hero, 1, SPEED));
        reject("REQUEST_INVALID", () -> service.learn(token, "bad", hero, 1, SPEED));
        reject("REQUEST_INVALID", () -> service.learn(token, id(), hero, 3, SPEED));
        reject("SKILL_INVALID", () -> service.learn(token, id(), hero, 1, 150500001));
        reject("NOT_LEARNED", () -> service.upgrade(token, id(), hero, 1));
        reject("NOT_LEARNED", () -> service.forget(token, id(), hero, 1));
        String key = id();
        reject("MATERIAL_INSUFFICIENT", () -> service.learn(token, key, hero, 1, SPEED));
        give(920001, 1);
        var context = new GameSocketContext(token, role, "local-1", id(), key, null);
        var body = mapper.createObjectNode().put("requestId", key).put("heroId", hero)
                .put("slot", 1).put("skillType", SPEED);
        var receipt = service.learn(token, key, hero, 1, SPEED);
        assertEquals(receipt, handler.handle(context, "hero.talent.learn", body));
        reject("REQUEST_CONFLICT", () -> service.learn(token, key, id(), 1, SPEED));
        reject("REQUEST_CONFLICT", () -> service.learn(token, key, hero, 2, SPEED));
        reject("REQUEST_CONFLICT", () -> service.learn(token, key, hero, 1, 150020001));
        reject("REQUEST_CONFLICT", () -> service.forget(token, key, hero, 1));
        reject("REQUEST_CONFLICT", () -> service.upgrade(token, key, hero, 1));
        body.put("roleId", role);
        assertThrows(ResponseStatusException.class, () -> handler.handle(context, "hero.talent.learn", body));
        jdbc.update("UPDATE game_hero_talent_receipt SET payload_hash=? WHERE receipt_id=?",
                "0".repeat(64), receipt.receiptId());
        assertThrows(IllegalStateException.class, () -> service.learn(token, key, hero, 1, SPEED));
    }

    @Test
    void missingManaOrDiamondsAndOuterRollbackAreAtomic() {
        String hero = hero(10105008, 6);
        give(920001, 4);
        service.learn(token, id(), hero, 1, SPEED);
        jdbc.update("UPDATE game_role SET diamonds=99 WHERE id=?", role);
        long before = roles.revision(role);
        events.clear();
        reject("MATERIAL_INSUFFICIENT", () -> service.upgrade(token, id(), hero, 1));
        reject("DIAMONDS_INSUFFICIENT", () -> service.forget(token, id(), hero, 1));
        jdbc.update("UPDATE game_role SET diamonds=100 WHERE id=?", role);
        String request = id();
        tx.executeWithoutResult(status -> {
            service.forget(token, request, hero, 1);
            status.setRollbackOnly();
        });
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
        assertEquals(before, roles.revision(role));
        assertEquals(3, amount(920001));
        assertEquals(0, amount(901401));
        assertEquals(100, roles.findById(role).orElseThrow().diamonds());
        assertEquals(1375, service.forget(token, request, hero, 1).actual().items().getFirst().credited());
        assertEquals(1375, amount(901401));
    }

    @Test
    void starMaterialAndSacrificeConsumeTalentsWithoutRefundOrOrphans() {
        String target = hero(10105008, 9);
        String fodder = hero(10105010, 6);
        String offering = hero(10105010, 7);
        give(900102, 10000);
        give(920001, 3);
        var retained = service.learn(token, id(), target, 1, SPEED);
        var consumed = service.learn(token, id(), fodder, 1, SPEED);
        var sacrificed = service.learn(token, id(), offering, 1, SPEED);
        stars.upgrade(token, new HeroStarService.Request(id(), target, 9, List.of(
                new HeroStarService.Materials(0, List.of(hero(10105008, 5), hero(10105008, 5)), false),
                new HeroStarService.Materials(1, List.of(fodder), false),
                new HeroStarService.Materials(2, List.of(hero(10105010, 9)), false))));
        altar.sacrifice(token, id(), List.of(offering));
        assertEquals(retained.hero().talents(), heroes.find(role, target).orElseThrow().talents());
        assertEquals(List.of(target), jdbc.queryForList("SELECT hero_id FROM game_hero_talent WHERE role_id=?",
                String.class, role));
        assertTrue(heroes.find(role, fodder).isEmpty());
        assertTrue(heroes.find(role, offering).isEmpty());
        assertEquals(consumed, service.learn(token, consumed.requestId(), fodder, 1, SPEED));
        assertEquals(sacrificed, service.learn(token, sacrificed.requestId(), offering, 1, SPEED));
        assertEquals(0, amount(920001));
        assertEquals(0, amount(901401));
    }

    @Test
    void prophetKeepsHistoricalTalentOnSameInstanceAndBlocksPendingWrites() {
        String hero = hero(10105006, 5);
        // 先知仅接收四、五星，以已有空槽的历史实例复验保留语义。
        jdbc.update("INSERT INTO game_hero_talent(role_id,hero_id,slot,skill_type,level) VALUES (?,?,1,0,0)",
                role, hero);
        give(920001, 1);
        give(900602, 100);
        var original = service.learn(token, id(), hero, 1, SPEED);
        String begin = id();
        var swap = prophet.swapBegin(token, begin, hero, 10105006, 5);
        assertEquals(original, service.learn(token, original.requestId(), hero, 1, SPEED));
        assertEquals("HERO_PROPHET_SWAP_PENDING",
                assertThrows(ResponseStatusException.class, () -> service.forget(token, id(), hero, 1)).getReason());
        prophet.swapResolve(token, id(), begin, ProphetService.Decision.ACCEPT);
        var changed = heroes.find(role, hero).orElseThrow();
        assertEquals(swap.state().pending().targetTemplateId(), changed.templateId());
        assertEquals(original.hero().talents(), changed.talents());
        assertEquals(0, amount(920001));
        assertEquals(0, amount(901401));
    }

    private String hero(int template, int star) {
        String hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,?,1,?)",
                hero, role, template, star);
        return hero;
    }

    private void star(String hero, int star) {
        jdbc.update("UPDATE game_hero SET star=? WHERE role_id=? AND id=?", star, role, hero);
    }

    private void give(int item, int amount) {
        tx.executeWithoutResult(status -> {
            roles.lock(role);
            inventory.credit(role, item, amount);
        });
    }

    private long amount(int item) {
        return inventory.find(role, item).map(InventoryService.Item::quantity).orElse(0L);
    }

    private int power() {
        return jdbc.queryForObject("SELECT current_main_power FROM game_role WHERE id=?", Integer.class, role);
    }

    private static void reject(String code, Executable action) {
        assertEquals("HERO_TALENT_" + code, assertThrows(ResponseStatusException.class, action).getReason());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
