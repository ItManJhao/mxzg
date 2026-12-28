/** 皮肤按角色共享、外观按实例、过期与交易原子性测试。仅使用独立内存库和固定的游戏秒。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.chat.ChatService;
import com.funsgamex.mxzg.comment.HeroCommentService;
import com.funsgamex.mxzg.hero.HeroFashionMaintenance;
import com.funsgamex.mxzg.hero.HeroFashionService;
import com.funsgamex.mxzg.hero.HeroFashionService.Command;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.hero.TimeTempleService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.prophet.ProphetService;
import com.funsgamex.mxzg.role.RoleProfileService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.role.RoleRules;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "mxzg.hero-fashion.maintenance-ms=3600000",
        "spring.datasource.url=jdbc:h2:mem:fashion;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
@RecordApplicationEvents
class HeroFashionServiceTest {
    static class PinnedClock extends GameClock {
        long second;

        PinnedClock() {
            super("Asia/Shanghai");
            second = Instant.now().getEpochSecond();
        }

        @Override
        public Instant instant() {
            return Instant.ofEpochSecond(second);
        }
    }

    @TestConfiguration
    static class ClockConfig {
        @Bean
        @Primary
        PinnedClock fixedTime() {
            return new PinnedClock();
        }
    }

    @Autowired private DevelopmentLoginService login;
    @Autowired private HeroFashionService service;
    @Autowired private HeroFashionMaintenance maintenance;
    @Autowired private ChatService chat;
    @Autowired private HeroCommentService comments;
    @Autowired private HeroRepository heroes;
    @Autowired private HeroMainPowerService powers;
    @Autowired private RoleRepository roles;
    @Autowired private RoleRules defaults;
    @Autowired private RoleProfileService profiles;
    @Autowired private TimeTempleService temple;
    @Autowired private ProphetService prophet;
    @Autowired private PinnedClock clock;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;
    @Autowired private InventoryService inventory;
    @Autowired private ApplicationEvents events;
    private String role;
    private String token;
    private static final int ID = 30101001;

    @BeforeEach
    void enter() {
        clock.second = Instant.now().getEpochSecond();
        var entry = login.login("fashion_" + id().substring(0, 10), "local-1");
        role = entry.role().id();
        token = "Bearer " + entry.session().accessToken();
        jdbc.update("UPDATE game_role SET role_level=32 WHERE id=?", role);
        give(906202, 2);
        give(906203, 2);
        events.clear();
    }

    /** 同模板未穿也生效，换装不加第二遍。异模和异主不能穿戴。 */
    @Test
    void rightsAreSharedOnlyByTemplateAndAppearanceIsPerInstance() {
        reject("HERO_FASHION_NO_HERO", () -> service.activate(token, use(906203)));
        assertEquals(2, amount(906203));
        String first = hero(10105008, 5);
        String second = hero(10105008, 5);
        String other = hero(10105007, 5);
        var before = get(first).panelStats();
        var unchanged = get(other);
        var trial = use(906203);
        var receipt = service.activate(token, trial);
        assertEquals(clock.second + 604800, receipt.endTimeSeconds());
        assertEquals(1, amount(906203));
        assertEquals(receipt, service.activate(token, trial));
        assertEquals(receipt.assetRevision(), service.state(token).assetRevision());
        var boosted = get(first).panelStats();
        assertTrue(boosted.power() > before.power());
        assertEquals(boosted, get(second).panelStats());
        assertEquals(unchanged, get(other));
        assertNull(get(first).fashionId());
        var equip = wear(first, ID);
        assertEquals(service.equip(token, equip), service.equip(token, equip));
        assertEquals(ID, get(first).fashionId());
        assertNull(get(second).fashionId());
        service.equip(token, wear(second, ID));
        service.equip(token, wear(first, 0));
        assertEquals(boosted, get(first).panelStats());
        assertEquals(boosted, get(second).panelStats());
        assertNull(get(first).fashionId());
        assertEquals(ID, get(second).fashionId());
        reject("HERO_FASHION_TEMPLATE", () -> service.equip(token, wear(other, ID)));
        reject("HERO_FASHION_NO_HERO", () -> service.equip(token, wear(id(), 0)));
        reject("HERO_FASHION_TRIAL_ACTIVE", () -> service.activate(token, use(906203)));
        reject("HERO_FASHION_TRIAL_NO_UPGRADE", () -> service.upgrade(token, level(0)));
        assertEquals(1, amount(906203));
        var permanent = service.activate(token, use(906202));
        assertEquals(0, permanent.endTimeSeconds());
        assertEquals(0, permanent.level());
        reject("HERO_FASHION_ALREADY_PERMANENT", () -> service.activate(token, use(906202)));
        reject("HERO_FASHION_ALREADY_PERMANENT", () -> service.activate(token, use(906203)));
        clock.second = receipt.endTimeSeconds() + 1;
        assertEquals(0, service.state(token).fashions().getFirst().endTimeSeconds());
        assertEquals(ID, get(second).fashionId());
        assertEquals(1, amount(906202));
    }

    @Test
    void upgradeUsesOnlyCurrentRowAndChecksExpectedLevel() {
        String hero = hero(10105008, 5);
        var base = get(hero).panelStats().rawAttributes();
        service.activate(token, use(906202));
        reject("HERO_FASHION_ITEM_LACK", () -> service.upgrade(token, level(0)));
        give(906201, 190);
        for (int i = 0; i < 10; ++i) {
            var command = level(i);
            long revision = roles.revision(role);
            var result = service.upgrade(token, command);
            assertEquals(i + 1, result.level());
            assertEquals(10 + 2 * i, result.fragments());
            assertEquals(result, service.upgrade(token, command));
            assertEquals(revision + 1, roles.revision(role));
            if (i < 9) {
                reject("HERO_FASHION_CHANGED", () -> service.upgrade(token, level(command.expectedLevel())));
            }
        }
        assertEquals(0, amount(906201));
        reject("HERO_FASHION_MAX_LEVEL", () -> service.upgrade(token, level(10)));
        var finalStats = get(hero).panelStats().rawAttributes();
        for (int attr : List.of(201, 102, 208, 101)) {
            assertEquals(attr == 101 ? 12L : 500L, finalStats.get(attr) - base.getOrDefault(attr, 0L));
        }
        assertTrue(events.stream(com.funsgamex.mxzg.hero.HeroRosterChange.Acquired.class).findAny().isEmpty());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_hero_palace_rank WHERE role_id=?", Integer.class, role));
    }

    /** 用可控时钟证明同秒、次秒和再激活无穿戴残留，主队当前值与历史峰值分开保留。 */
    @Test
    void expiresExactlyOnceWithProfileAndRoster() {
        String hero = hero(10105008, 5);
        jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,1,?)", role, hero);
        var before = get(hero).panelStats();
        int basePower = powers.readCurrentForRole(role);
        reject("ROLE_HEAD_UNAVAILABLE", () -> profiles.changeHead(token, ID));
        reject("ROLE_IMAGE_UNAVAILABLE", () -> profiles.changeImage(token, ID));
        var first = service.activate(token, use(906203));
        service.equip(token, wear(hero, ID));
        profiles.changeHead(token, ID);
        profiles.changeImage(token, ID);
        long version = roles.revision(role);
        int peak = powers.readCurrentForRole(role);
        assertTrue(peak > basePower);
        clock.second = first.endTimeSeconds();
        assertEquals(version, service.state(token).assetRevision());
        assertTrue(profiles.images(token).contains(ID));
        assertTrue(profiles.decorations(token).headIds().contains(ID));
        assertEquals(ID, get(hero).fashionId());
        clock.second++;
        assertEquals(before, get(hero).panelStats());
        assertNull(get(hero).fashionId());
        var state = service.state(token);
        assertTrue(state.fashions().isEmpty());
        assertEquals(version + 1, state.assetRevision());
        assertEquals(state, service.state(token));
        assertFalse(profiles.images(token).contains(ID));
        assertFalse(profiles.decorations(token).headIds().contains(ID));
        var basics = roles.findById(role).orElseThrow().basics();
        assertEquals(defaults.imageId(), basics.imageId());
        assertEquals(1, basics.headId());
        assertEquals(0, jdbc.queryForObject("SELECT fashion_id FROM game_hero WHERE id=?", Integer.class, hero));
        assertEquals(basePower, jdbc.queryForObject("SELECT current_main_power FROM game_role WHERE id=?", Integer.class, role));
        assertEquals(peak, jdbc.queryForObject("SELECT max_main_power FROM game_role WHERE id=?", Integer.class, role));
        reject("HERO_FASHION_INACTIVE", () -> service.equip(token, wear(hero, ID)));
        assertEquals(clock.second + 604800, service.activate(token, use(906203)).endTimeSeconds());
        assertNull(get(hero).fashionId());
    }

    @Test
    void decomposeIsOnlyForUnusedTickets() {
        var batch = recycle(906202, 2);
        assertEquals(96, service.decompose(token, batch).fragments());
        assertEquals(96, service.decompose(token, batch).fragments());
        assertEquals(0, amount(906202));
        reject("HERO_FASHION_ITEM_LACK", () -> service.decompose(token, recycle(906202, 1)));
        reject("HERO_FASHION_INVALID", () -> service.decompose(token, recycle(906203, 0)));
        reject("HERO_FASHION_INVALID", () -> service.decompose(token, recycle(906203, -1)));
        reject("HERO_FASHION_INVALID", () -> service.decompose(token, recycle(906202, Integer.MAX_VALUE)));
        reject("HERO_FASHION_INVALID", () -> service.decompose(token, recycle(906204, 1)));
        reject("HERO_FASHION_INVALID", () -> service.activate(token, use(906204)));
        reject("HERO_FASHION_INVALID", () -> service.decompose(token, recycle(ID, 1)));
        assertEquals(10, service.decompose(token, recycle(906203, 1)).fragments());
        assertEquals(106, amount(906201));
        hero(10105008, 5);
        service.activate(token, use(906203));
        reject("HERO_FASHION_ITEM_LACK", () -> service.decompose(token, recycle(906203, 1)));
        assertEquals(1, service.state(token).fashions().size());
        assertEquals(106, amount(906201));
    }

    /** 时光降星只改等级和星级，置换只清实例外观，换模后原模板权益仍归角色。 */
    @Test
    void timeTempleRollbackKeepsWearAndSwitchClearsOnlyWear() {
        var rollbackHero = hero(10105008, 10);
        var swapHero = hero(10105008, 10);
        service.activate(token, use(906202));
        service.equip(token, wear(rollbackHero, ID));
        service.equip(token, wear(swapHero, ID));
        give(901807, 20);
        temple.rollback(token, new TimeTempleService.Command(id(), rollbackHero, 10105008, 10, 0, 1, 0, List.of(), 10));
        assertEquals(ID, get(rollbackHero).fashionId());
        var ids = IntStream.range(0, 5).mapToObj(i -> hero(10105007, 5)).toList();
        temple.switchHero(token, new TimeTempleService.Command(id(), swapHero, 10105008, 10, 0, 1, 10105007, ids, 10));
        assertEquals(10105007, get(swapHero).templateId());
        assertNull(get(swapHero).fashionId());
        assertEquals(ID, service.state(token).fashions().getFirst().fashionId());
    }

    @Test
    void prophetPendingGuardsWearAndAcceptClearsIt() {
        String hero = hero(10105008, 5);
        service.activate(token, use(906202));
        service.equip(token, wear(hero, ID));
        String begin = id();
        give(900602, 100);
        var swap = prophet.swapBegin(token, begin, hero, 10105008, 5);
        int target = swap.state().pending().targetTemplateId();
        assertNotEquals(10105008, target);
        reject("HERO_PROPHET_SWAP_PENDING", () -> service.equip(token, wear(hero, 0)));
        prophet.swapResolve(token, id(), begin, ProphetService.Decision.ACCEPT);
        assertEquals(target, get(hero).templateId());
        assertNull(get(hero).fashionId());
        assertEquals(ID, service.state(token).fashions().getFirst().fashionId());
    }

    @Test
    void concurrentReplayAndMismatchUseOneReceipt() throws Exception {
        var command = recycle(906203, 1);
        var go = new CountDownLatch(1);
        long version = roles.revision(role);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var orders = IntStream.range(0, 2).mapToObj(i -> pool.submit(() -> {
                go.await();
                return service.decompose(token, command);
            })).toList();
            go.countDown();
            assertEquals(orders.getFirst().get(20, TimeUnit.SECONDS), orders.getLast().get(20, TimeUnit.SECONDS));
        }
        reject("IDEMPOTENCY_CONFLICT", () -> service.decompose(token,
                new Command(command.requestId(), 906202, "", 0, 0, 1)));
        reject("IDEMPOTENCY_CONFLICT", () -> service.activate(token, command));
        assertEquals(version + 1, roles.revision(role));
        assertEquals(1, amount(906203));
        assertEquals(10, amount(906201));
    }

    /** 模拟指纹可存但回执版本超出协议精确整数范围，验证写到最后一步仍可整笔回滚。 */
    @Test
    void receiptFailureRollsBackDebitOwnershipAndRevision() {
        hero(10105008, 5);
        long max = 9_007_199_254_740_991L;
        jdbc.update("UPDATE game_role SET state_revision=? WHERE id=?", max, role);
        var order = use(906202);
        assertThrows(IllegalStateException.class, () -> service.activate(token, order));
        assertEquals(max, roles.revision(role));
        assertEquals(2, amount(906202));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_hero_fashion WHERE role_id=?", Integer.class, role));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_hero_fashion_request WHERE role_id=?", Integer.class, role));
    }

    /** 只查询历史消息不会改写头像。调度空窗期的新发言按发送秒过滤，离线角色也会自动清理。 */
    @Test
    void expiredAvatarDoesNotLeakIntoNewMessagesOrOfflineProfiles() {
        String hero = hero(10105008, 5);
        var trial = service.activate(token, use(906203));
        service.equip(token, wear(hero, ID));
        profiles.changeHead(token, ID);
        profiles.changeImage(token, ID);
        long version = roles.revision(role);
        clock.second = trial.endTimeSeconds();
        maintenance.maintain();
        assertEquals(version, roles.revision(role));
        assertEquals(ID, chat.send(role, id(), "一起冒险").avatarId());
        clock.second++;
        assertEquals(ID, heroes.list(role, trial.endTimeSeconds()).stream()
                .filter(h -> h.id().equals(hero)).findFirst().orElseThrow().fashionId());
        assertNull(get(hero).fashionId());
        comments.post(token, id(), 10105008, "非常喜欢这位英雄");
        assertEquals(1, jdbc.queryForObject("SELECT author_avatar FROM game_hero_comment_entry WHERE author_role_id=?",
                Integer.class, role));
        clock.second += 60;
        assertEquals(1, chat.send(role, id(), "新的冒险").avatarId());
        maintenance.maintain();
        maintenance.maintain();
        assertEquals(version + 1, roles.revision(role));
        assertEquals(1, roles.findById(role).orElseThrow().basics().headId());
        assertEquals(defaults.imageId(), roles.findById(role).orElseThrow().basics().imageId());
        assertEquals(0, jdbc.queryForObject("SELECT fashion_id FROM game_hero WHERE id=?", Integer.class, hero));
        assertTrue(service.state(token).fashions().isEmpty());
        assertTrue(chat.history(role, 0, 0).messages().stream().anyMatch(message -> message.avatarId() == ID));
    }

    private void give(int item, long n) {
        tx.executeWithoutResult(status -> inventory.credit(role, item, n));
    }

    private long amount(int item) {
        return inventory.find(role, item).map(InventoryService.Item::quantity).orElse(0L);
    }

    private String hero(int template, int star) {
        String hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,?,1,?)",
                hero, role, template, star);
        return hero;
    }

    private HeroProfile get(String id) {
        return heroes.find(role, id).orElseThrow();
    }

    private static Command use(int item) {
        return new Command(id(), item, "", 0, 0, 0);
    }

    private static Command wear(String hero, int skin) {
        return new Command(id(), 0, hero, skin, 0, 0);
    }

    private static Command level(int n) {
        return new Command(id(), 0, "", ID, n, 0);
    }

    private static Command recycle(int item, int n) {
        return new Command(id(), item, "", 0, 0, n);
    }

    private static void reject(String code, Executable body) {
        assertEquals(code, assertThrows(ResponseStatusException.class, body).getReason());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
