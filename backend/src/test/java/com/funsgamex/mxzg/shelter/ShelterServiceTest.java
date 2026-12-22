/** 月神庇护所事务集成测试。使用独立 H2 角色核对锁队、续战、结算和重放。 */
package com.funsgamex.mxzg.shelter;

import static com.funsgamex.mxzg.shelter.ShelterProgress.*;
import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.shelter.ShelterService.Command;
import com.funsgamex.mxzg.time.GameClock;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:shelter;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
@RecordApplicationEvents
class ShelterServiceTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private GameClock clock;

    @Autowired private ShelterService shelter;
    @Autowired private ShelterRepository repository;
    @Autowired private ShelterRules rules;
    @Autowired private ShelterCombat combat;
    @Autowired private ObjectMapper mapper;
    @Autowired private ApplicationEvents events;
    private String role;
    private String token;
    private String account;
    private ShelterState state;
    private long initialRound;

    @BeforeEach
    void prepare() {
        account = "moon_" + id().substring(0, 16);
        var user = login.login(account, "local-1");
        role = user.role().id();
        token = "Bearer " + user.session().accessToken();
        jdbc.update("UPDATE game_role SET role_level=50,diamonds=100000 WHERE id=?", role);
        state = shelter.state(token);
        initialRound = state.roundId();
        events.clear();
    }

    @AfterEach
    void reset() {
        clock.reset();
        // 测试共用同一 H2 上下文，恢复区服时间窗，避免影响其他独立角色。
        if (initialRound != 0) {
            jdbc.update("UPDATE game_shelter_round SET round_id=?,started_at_seconds=?,ends_at_seconds=? WHERE server_id='local-1'",
                    initialRound, initialRound, initialRound + 172800);
        }
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private String hero(int template) {
        String id = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,?,250,11)",
                id, role, template);
        return id;
    }

    private void stock(int item, long quantity) {
        jdbc.update("UPDATE game_shelter_inventory SET quantity=? WHERE role_id=? AND item_id=?", quantity, role, item);
    }

    private ShelterState.Stock item(int item) {
        return state.inventory().stream().filter(row -> row.itemId() == item).findFirst().orElseThrow();
    }

    private Command command(String name, Object... values) {
        var fields = mapper.createObjectNode();
        fields.put("requestId", id());
        fields.put("expectedRoundId", state.roundId());
        fields.put("expectedFloor", state.currentFloor());
        for (int i = 0; i < values.length; i += 2) {
            fields.set((String) values[i], mapper.valueToTree(values[i + 1]));
        }
        return ShelterSocketHandler.command("shelter." + name, fields);
    }

    private Command team(String... heroes) {
        return command("lockTeam", "heroIds", List.of(heroes));
    }

    private Command challenge(int boss) {
        return command("challenge", "heroSlot", 1, "bossIndex", boss, "skipReplay", true);
    }

    private Command dispel(int boss) {
        return command("useItem", "itemId", DISPEL, "bossIndex", boss);
    }

    private Command heal() {
        return command("useItem", "itemId", HEAL, "heroSlot", 1);
    }

    private Command cell(String action, int x, int y) {
        return command(action, "gridX", x, "gridY", y);
    }

    private void reject(String code, Executable action) {
        assertEquals(code, assertThrows(ResponseStatusException.class, action).getReason());
    }

    /** 所有写请求均验证同参原回执、不同参数冲突以及不多推一次。 */
    private ShelterService.Receipt apply(Command c) {
        long before = events.stream(RewardFeedbackService.Committed.class).count();
        var result = shelter.execute(token, c);
        assertEquals(c.operation().name(), result.operation());
        long changes = events.stream(ShelterState.class).count();
        long feedback = events.stream(RewardFeedbackService.Committed.class).count();
        assertEquals(before + (result.actual() == null ? 0 : 1), feedback);
        if (result.actual() != null) {
            var notice = events.stream(RewardFeedbackService.Committed.class).skip(before).findFirst().orElseThrow().notice();
            assertEquals(result.receiptId(), notice.receiptId());
            assertEquals(c.operation() == ShelterService.Operation.COLLECT_GRID
                    ? RewardFeedbackService.Mode.TIPS : RewardFeedbackService.Mode.POPUP, notice.mode());
        }
        assertEquals(result, shelter.execute(token, c));
        var other = new Command(c.requestId(), c.expectedRoundId(), c.expectedFloor() + 1, c.operation(),
                c.heroIds(), c.heroSlot(), c.bossIndex(), c.skipReplay(), c.gridX(), c.gridY(), c.itemId(),
                c.kills(), c.shopIndex());
        reject("IDEMPOTENCY_CONFLICT", () -> shelter.execute(token, other));
        assertEquals(changes, events.stream(ShelterState.class).count());
        assertEquals(feedback, events.stream(RewardFeedbackService.Committed.class).count());
        state = result.state();
        assertEquals(state, shelter.state(token));
        return result;
    }

    private ShelterProgress progress() {
        return repository.load(role, "local-1", state.roundId());
    }

    private List<QuestProgressEvent> facts(QuestMetric type) {
        return events.stream(QuestProgressEvent.class).filter(e -> e.metric() == type).toList();
    }

    @Test
    void migrationCreatesAllFourTables() {
        assertEquals(4, jdbc.queryForObject("""
                SELECT COUNT(*) FROM information_schema.tables
                WHERE table_schema='public' AND table_name LIKE 'game_shelter_%'
                """, Integer.class));
    }

    @Test
    void levelOwnershipTeamFreezeBattleAndDeadHero() {
        assertEquals(state, shelter.state(token));
        assertTrue(state.grids().stream().allMatch(g -> !g.unlocked() && g.gridType() == 0 && g.eventId() == 0));
        assertEquals(5, state.bosses().size());
        assertEquals(20, state.grids().size());
        assertEquals("map38", state.mapId());
        String mine = hero(10105008);
        jdbc.update("UPDATE game_role SET role_level=49 WHERE id=?", role);
        reject("SHELTER_LOCKED", () -> shelter.state(token));
        reject("SHELTER_LOCKED", () -> shelter.rank(token));
        reject("SHELTER_LOCKED", () -> shelter.execute(token, team(mine)));
        jdbc.update("UPDATE game_role SET role_level=50 WHERE id=?", role);
        reject("SHELTER_REQUEST_INVALID", () -> shelter.execute(token, team()));
        reject("SHELTER_HERO_INVALID", () -> shelter.execute(token, team(mine, mine)));
        reject("SHELTER_HERO_INVALID", () -> shelter.execute(token, team(mine, hero(10105008))));
        reject("SHELTER_HERO_INVALID", () -> shelter.execute(token, team(id())));
        reject("SHELTER_HERO_INVALID", () -> shelter.execute(token, challenge(1)));
        apply(team(mine));
        reject("SHELTER_TEAM_LOCKED", () -> shelter.execute(token, team(mine)));
        reject("SHELTER_BOSS_LOCKED", () -> shelter.execute(token, challenge(5)));
        jdbc.update("UPDATE game_hero SET hero_level=1 WHERE id=?", mine);
        assertEquals(250, shelter.state(token).team().getFirst().level());
        var result = apply(challenge(1));
        assertTrue(result.skipReplay());
        assertNotNull(result.battleReport());
        assertEquals(1, state.winTimes());
        assertEquals(1, facts(QuestMetric.SHELTER_KILL).size());
        reject("SHELTER_BOSS_INVALID", () -> shelter.execute(token, challenge(1)));
        var p = progress();
        p.team.set(0, p.team.getFirst().withHp(0));
        repository.save(p, false);
        stock(DISPEL, 1);
        stock(HEAL, 1);
        reject("SHELTER_HERO_INVALID", () -> shelter.execute(token, challenge(2)));
        reject("SHELTER_HERO_INVALID", () -> shelter.execute(token, heal()));
        apply(dispel(2));
        assertEquals(2, state.winTimes());
        assertEquals(1, facts(QuestMetric.SHELTER_KILL).size());
        assertEquals(DISPEL, facts(QuestMetric.SHELTER_MEDICINE).getFirst().condition());
    }

    @Test
    void rolloverPreservesStocksAndHistoryAndReplaysBeforeAccess() {
        assertEquals(172800, state.endsAtSeconds() - state.startedAtSeconds());
        assertEquals(0, (state.startedAtSeconds() + 28800) % 86400);
        stock(DISPEL, 10);
        var lock = team(hero(10105008));
        var original = apply(lock);
        apply(dispel(1));
        var p = progress();
        p.best = 10;
        p.bestAt = clock.epochSeconds();
        p.buffs.put(201, 50L);
        p.claimed.add(5);
        p.earnings.put(900001, 100L);
        p.misses.put(110, 1000);
        repository.save(p, false);
        apply(commandWithTicket());
        long end = state.endsAtSeconds();
        var stale = dispel(2);
        clock.setEpochSeconds(end - 30);
        assertEquals(state, shelter.state(token));
        clock.setEpochSeconds(end);
        reject("SHELTER_ROUND_CHANGED", () -> shelter.execute(token, stale));
        assertEquals(original, shelter.execute(token, lock));
        jdbc.update("UPDATE game_role SET role_level=49 WHERE id=?", role);
        assertEquals(original, shelter.execute(token, lock));
        jdbc.update("UPDATE game_role SET role_level=50 WHERE id=?", role);
        state = shelter.state(token);
        assertEquals(end, state.startedAtSeconds());
        assertEquals(10, state.maxClearedFloor());
        assertEquals(6, state.currentFloor());
        assertEquals(6, state.startFloor());
        assertTrue(state.team().isEmpty() && state.buffs().isEmpty() && state.claimedKillRewards().isEmpty()
                && state.shop().isEmpty() && state.earnings().isEmpty());
        assertEquals(0, state.winTimes());
        assertEquals(9, item(DISPEL).quantity());
        assertEquals(0, item(DISPEL).usedInRound());
        assertTrue(progress().misses.get(110) <= 20);
        clock.setEpochSeconds(state.endsAtSeconds() + 172800);
        login.login(account, "local-1");
        assertEquals(end + 345600, jdbc.queryForObject(
                "SELECT current_round_id FROM game_shelter_progress WHERE role_id=?", Long.class, role));
    }

    private Command commandWithTicket() {
        stock(MERCHANT, 1);
        return command("useItem", "itemId", MERCHANT);
    }

    @Test
    void overlapCenterAllFiveKillsNextFloorAndLatePacket() {
        stock(DISPEL, 6);
        apply(team(hero(10105008)));
        var late = cell("flipGrid", 1, 1);
        reject("SHELTER_GRID_LOCKED", () -> shelter.execute(token, late));
        reject("SHELTER_BOSS_LOCKED", () -> shelter.execute(token, dispel(5)));
        reject("SHELTER_NEXT_FLOOR_INVALID", () -> shelter.execute(token, command("nextFloor")));
        apply(dispel(1));
        reject("SHELTER_BOSS_INVALID", () -> shelter.execute(token, dispel(1)));
        reject("SHELTER_GRID_LOCKED", () -> shelter.execute(token, cell("flipGrid", 1, 3)));
        apply(dispel(2));
        apply(cell("flipGrid", 1, 3));
        apply(dispel(3));
        apply(dispel(4));
        apply(dispel(5));
        assertEquals(5, state.winTimes());
        assertEquals(0, state.maxClearedFloor());
        assertEquals(0, shelter.rank(token).own().score());
        var team = state.team();
        var oldMap = state.bosses();
        apply(command("nextFloor"));
        assertEquals(1, state.maxClearedFloor());
        assertEquals(2, state.currentFloor());
        assertEquals(team, state.team());
        assertNotEquals(oldMap, state.bosses());
        assertEquals(1, shelter.rank(token).own().score());
        reject("SHELTER_FLOOR_CHANGED", () -> shelter.execute(token, late));
        reject("SHELTER_MEDICINE_LIMIT", () -> shelter.execute(token, dispel(1)));
        assertEquals(5, facts(QuestMetric.SHELTER_MEDICINE).size());
        assertTrue(facts(QuestMetric.SHELTER_KILL).isEmpty());
        assertEquals(1, item(DISPEL).quantity());
    }

    @Test
    void medicineHealsOnlyLivingWoundsAndHasItsOwnCap() {
        apply(team(hero(10105008)));
        reject("SHELTER_HP_FULL", () -> shelter.execute(token, heal()));
        for (int i = 1; i <= 6; i++) {
            var p = progress();
            var unit = p.team.getFirst();
            long before = i == 2 ? unit.maxHp() - 1 : 1;
            p.team.set(0, unit.withHp(before));
            repository.save(p, false);
            if (i == 1) {
                reject("SHELTER_ITEM_INSUFFICIENT", () -> shelter.execute(token, heal()));
                stock(HEAL, 6);
            }
            if (i == 6) {
                reject("SHELTER_MEDICINE_LIMIT", () -> shelter.execute(token, heal()));
                break;
            }
            apply(heal());
            assertEquals(Math.min(before + unit.maxHp() / 2, unit.maxHp()), state.team().getFirst().hp());
            assertEquals(i, item(HEAL).usedInRound());
        }
        assertTrue(facts(QuestMetric.SHELTER_KILL).isEmpty());
        assertEquals(5, facts(QuestMetric.SHELTER_MEDICINE).stream().filter(e -> e.condition() == HEAL).count());
        assertEquals(0, state.winTimes());
        assertEquals(1, item(HEAL).quantity());
    }

    /** 选择确定性格子来隔离领取、消耗及限购逻辑，实际地图抽样由 ShelterGridTest 校验。 */
    private void seedCell(int eventId, Reward reward) {
        var p = progress();
        p.bosses.set(0, p.bosses.getFirst().withHp(0));
        p.cells.set(0, new ShelterGrid.Cell(1, 1, 1, eventId, reward, eventId == 106 ? 102 : 0,
                eventId == 106 ? 50 : 0, false, false));
        repository.save(p, false);
    }

    @Test
    void gridEventsKeyPaymentBuffAndShopAreAtomic() {
        apply(team(hero(10105008)));
        var hero = state.team().getFirst();
        seedCell(105, new Reward(20005000, 2));
        var collect = cell("collectGrid", 1, 1);
        reject("SHELTER_GRID_UNAVAILABLE", () -> shelter.execute(token, collect));
        apply(cell("flipGrid", 1, 1));
        reject("SHELTER_GRID_OPEN", () -> shelter.execute(token, cell("flipGrid", 1, 1)));
        reject("SHELTER_ITEM_INSUFFICIENT", () -> shelter.execute(token, collect));
        stock(KEY, 1);
        assertEquals(2, apply(collect).actual().items().getFirst().credited());
        assertEquals(0, item(KEY).quantity());
        reject("SHELTER_GRID_UNAVAILABLE", () -> shelter.execute(token, cell("collectGrid", 1, 1)));
        seedCell(104, new Reward(KEY, 1));
        apply(cell("flipGrid", 1, 1));
        assertEquals(new Reward(KEY, 1), apply(cell("collectGrid", 1, 1)).specialItem());
        assertEquals(1, item(KEY).quantity());
        seedCell(106, null);
        apply(cell("flipGrid", 1, 1));
        assertEquals(new ShelterState.Buff(102, 50), apply(cell("collectGrid", 1, 1)).buff());
        assertEquals(hero, state.team().getFirst());
        reject("SHELTER_HP_FULL", () -> shelter.execute(token, heal()));
        apply(challenge(2));
        assertTrue(state.team().getFirst().maxHp() > hero.maxHp());
        seedCell(101, new Reward(900001, 30000));
        apply(cell("flipGrid", 1, 1));
        assertEquals(30000, apply(cell("collectGrid", 1, 1)).actual().items().getFirst().credited());
        assertTrue(state.earnings().contains(new Reward(900001, 30000)));
        seedCell(103, new Reward(901401, 50));
        apply(cell("flipGrid", 1, 1));
        assertEquals(50, apply(cell("collectGrid", 1, 1)).actual().items().getFirst().credited());
        seedCell(108, null);
        apply(cell("flipGrid", 1, 1));
        assertEquals(3, state.shop().size());
        assertTrue(state.grids().getFirst().collected());
        apply(commandWithTicket());
        assertEquals(4, state.shop().size());
        assertTrue(facts(QuestMetric.SHELTER_MEDICINE).isEmpty());
        var offer = state.shop().getLast();
        var buy = command("shopBuy", "shopIndex", 4);
        jdbc.update("UPDATE game_role SET diamonds=0 WHERE id=?", role);
        reject("SHELTER_DIAMONDS_INSUFFICIENT", () -> shelter.execute(token, buy));
        assertFalse(shelter.state(token).shop().getLast().purchased());
        jdbc.update("UPDATE game_role SET diamonds=100000 WHERE id=?", role);
        var bought = apply(buy);
        assertEquals(offer.reward().itemId(), bought.actual().items().getFirst().itemId());
        assertEquals(100000 - offer.cost(), jdbc.queryForObject("SELECT diamonds FROM game_role WHERE id=?", Long.class, role));
        reject("SHELTER_SOLD_OUT", () -> shelter.execute(token, command("shopBuy", "shopIndex", 4)));
        reject("SHELTER_REQUEST_INVALID", () -> shelter.execute(token, command("shopBuy", "shopIndex", 5)));
    }

    @Test
    void killRewardsAreIndependentThresholdsWithOneGrant() {
        for (int kills : List.of(5, 10, 15, 20, 30)) {
            var claim = command("claimKillReward", "kills", kills);
            jdbc.update("UPDATE game_shelter_progress SET win_times=? WHERE role_id=?", kills - 1, role);
            reject("SHELTER_KILL_REWARD_UNAVAILABLE", () -> shelter.execute(token, claim));
            jdbc.update("UPDATE game_shelter_progress SET win_times=? WHERE role_id=?", kills, role);
            var result = apply(claim);
            assertEquals(2, result.actual().items().size());
            for (Reward item : rules.killReward(kills).rewards()) {
                assertTrue(result.actual().items().stream().anyMatch(i -> i.itemId() == item.itemId()
                        && i.credited() == item.quantity()));
            }
            reject("SHELTER_KILL_REWARD_UNAVAILABLE", () ->
                    shelter.execute(token, command("claimKillReward", "kills", kills)));
        }
        assertEquals(5, state.claimedKillRewards().size());
        reject("SHELTER_KILL_REWARD_UNAVAILABLE", () ->
                shelter.execute(token, command("claimKillReward", "kills", 6)));
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void finalKillPostsImmediatelyAndKeepsEarlierTie(boolean byDispel) {
        apply(team(hero(10105008)));
        var p = progress();
        p.floor = 200;
        p.wins = 999;
        p.best = 199;
        p.bestAt = clock.epochSeconds() - 10;
        for (int i = 1; i <= 5; i++) {
            var guard = rules.guard(200, i);
            var boss = combat.guard(guard);
            p.bosses.set(i - 1, boss.withHp(i == 5 ? 1 : 0));
        }
        // 合成先手、必中条件，只隔离测试末敌结算，不依赖真实装备养成或随机闪避。
        var hero = p.team.getFirst();
        var u = hero.unit();
        var attrs = new HashMap<>(u.attributes());
        attrs.merge(101, 8000L, Long::sum);
        attrs.put(226, 10000L);
        var fast = new Unit(u.id(), u.faction(), u.template(), u.level(), u.star(), u.stage(), u.position(),
                attrs, HeroBattleAttributeUtils.opening(attrs), u.skills(), u.portraitIconId());
        p.team.set(0, new ShelterCombat.Fighter(hero.heroId(), fast, hero.power(), hero.hp(), hero.maxHp(), hero.uses()));
        repository.save(p, false);
        stock(DISPEL, 1);
        state = shelter.state(token);
        apply(byDispel ? dispel(5) : challenge(5));
        assertEquals(10505018, state.bosses().getLast().templateId());
        assertEquals(0, state.bosses().getLast().hp());
        assertEquals(200, state.maxClearedFloor());
        assertEquals(1000, state.winTimes());
        assertEquals(byDispel ? 0 : 1, facts(QuestMetric.SHELTER_KILL).size());
        var rank = shelter.rank(token);
        assertEquals(200, rank.own().score());
        assertTrue(rank.entries().contains(rank.own()));
        reject("SHELTER_NEXT_FLOOR_INVALID", () -> shelter.execute(token, command("nextFloor")));
        var other = login.login("tie_" + id().substring(0, 13), "local-1");
        String second = other.role().id();
        jdbc.update("UPDATE game_role SET role_level=50 WHERE id=?", second);
        String otherToken = "Bearer " + other.session().accessToken();
        shelter.state(otherToken);
        jdbc.update("UPDATE game_shelter_progress SET max_cleared_floor=200,max_cleared_at_seconds=? WHERE role_id=?",
                state.maxClearedAtSeconds() - 1, second);
        assertTrue(shelter.rank(otherToken).own().rank() < shelter.rank(token).own().rank());
    }
}
