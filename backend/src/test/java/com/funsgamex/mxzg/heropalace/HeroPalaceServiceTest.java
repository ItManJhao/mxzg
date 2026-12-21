/** 独立 H2 验证升星同事务、原区名额、日界线和全部十八张永久框券的真实使用。 */
package com.funsgamex.mxzg.heropalace;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.doReturn;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroStarService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.role.RoleProfileService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:hero_palace;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.server.timezone=Asia/Shanghai"
})
@ActiveProfiles("local")
@RecordApplicationEvents
class HeroPalaceServiceTest {
    private static final String HOME = "local-1";
    private static final List<Integer> TEMPLATES = List.of(10105008, 10205020, 10305010, 10405015, 10505010);
    private record Player(String role, String token) {}

    @Autowired private DevelopmentLoginService login;
    @Autowired private HeroPalaceService palace;
    @Autowired private HeroStarService stars;
    @Autowired private RoleProfileService profiles;
    @Autowired private RoleRepository roles;
    @Autowired private InventoryService inventory;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;
    @Autowired private ApplicationEvents events;
    @MockitoSpyBean private GameClock clock;
    @MockitoSpyBean private HeroPalaceBoards boards;

    @BeforeEach
    void clearBoards() {
        jdbc.update("DELETE FROM game_hero_palace_claim");
        jdbc.update("DELETE FROM game_hero_palace_rank");
    }

    /** 六榜前三分别经真实服务发券、扣券、激活和佩戴，第四人不能占位。 */
    @Test
    void allEighteenVouchersActivateAndEquip() {
        for (int rank = 1; rank <= 4; rank++) {
            var player = player(HOME, 20);
            for (int i = 0; i < 5; i++) {
                hero(player, TEMPLATES.get(i), 10);
                reached(player, TEMPLATES.get(i), 10);
            }
            assertTrue(palace.status(player.token()).servers().getFirst().boards().getLast().seats()
                    .stream().noneMatch(s -> s.roleId().equals(player.role())));
            hero(player, TEMPLATES.getFirst(), 11);
            reached(player, TEMPLATES.getFirst(), 10);
            var state = palace.status(player.token());
            assertEquals(rank <= 3, state.canClaim());
            assertTrue(state.canWorship());
            for (var board : state.servers().getFirst().boards()) {
                int type = board.palaceType();
                assertEquals(Math.min(rank, 3), board.seats().size());
                if (rank == 4) {
                    reject("HERO_PALACE_NOT_RANKED", () -> palace.claim(player.token(), id(), type));
                    continue;
                }
                assertEquals(player.role(), board.seats().getLast().roleId());
                int border = 14 + 3 * (type - 1) + rank - 1;
                int voucher = 1005000 + border;
                long before = roles.revision(player.role());
                String request = id();
                events.clear();
                var received = palace.claim(player.token(), request, type);
                assertEquals(rank, received.rankNo());
                assertEquals(before + 1, received.assetRevision());
                assertEquals(voucher, received.actual().items().getFirst().itemId());
                assertEquals(1, quantity(player, voucher));
                assertEquals(1, events.stream(RewardFeedbackService.Committed.class).count());
                assertEquals(1, events.stream(AssetSyncService.Changed.class).count());
                profiles.activateBorder(player.token(), border);
                assertEquals(0, quantity(player, voucher));
                profiles.changeBorder(player.token(), border);
                assertEquals(border, roles.findById(player.role()).orElseThrow().basics().borderId());
                events.clear();
                assertEquals(received, palace.claim(player.token(), request, type));
                reject("HERO_PALACE_ALREADY_CLAIMED", () -> palace.claim(player.token(), id(), type));
                assertNoDelivery();
            }
            assertFalse(palace.status(player.token()).canClaim());
        }
    }

    /** 在第六名十星的真实事务中同时进两榜。外层回滚不占位、不广播，重发及降星不改变名次。 */
    @Test
    void upgradeCommitsBothSeatsAndParameterizedNoticesOnlyOnce() {
        var player = player(HOME, 100);
        for (int i = 0; i < 5; i++) {
            hero(player, 10105008, 10);
        }
        String target = hero(player, 10105008, 9);
        var request = new HeroStarService.Request(id(), target, 9, List.of(
                new HeroStarService.Materials(0, List.of(hero(player, 10105008, 5), hero(player, 10105008, 5)), false),
                new HeroStarService.Materials(1, List.of(hero(player, 10105010, 6)), false),
                new HeroStarService.Materials(2, List.of(hero(player, 10105010, 9)), false)));
        jdbc.update("INSERT INTO game_inventory(role_id,item_id,quantity,instance_id) VALUES (?,900102,10000,?)",
                player.role(), id());
        // 系统频道滚动保留十条，按消息 ID 只统计本次升星之后的新公告。
        long before = jdbc.queryForObject("SELECT COALESCE(MAX(id),0) FROM game_chat_message", Long.class);
        tx.executeWithoutResult(status -> {
            assertEquals(10, stars.upgrade(player.token(), request).toStar());
            assertEquals(2, seatCount());
            assertTrue(noticesAfter(before).isEmpty());
            status.setRollbackOnly();
        });
        assertEquals(0, seatCount());
        assertTrue(noticesAfter(before).isEmpty());
        assertEquals(10, stars.upgrade(player.token(), request).toStar());
        assertEquals(10, stars.upgrade(player.token(), request).toStar());
        assertEquals(2, seatCount());
        assertEquals(List.of(181, 186), noticesAfter(before));
        String name = roles.findById(player.role()).orElseThrow().nickname();
        for (int notice : List.of(181, 186)) {
            var args = jdbc.queryForList("""
                    SELECT arg_value FROM game_chat_notice_arg
                    WHERE message_id=(SELECT MAX(id) FROM game_chat_message WHERE notice_id=?) ORDER BY arg_index
                    """, String.class, notice);
            assertEquals(List.of(name, "1"), args);
        }
        jdbc.update("UPDATE game_hero SET star=9 WHERE id=?", target);
        reached(player, 10205020, 11);
        assertEquals(2, seatCount());
        assertTrue(palace.status(player.token()).canClaim());
    }

    /** 低等级轻读不亮红点，分区只从服务端授权，膜拜按原区非空与角色同榜日限分别判断。 */
    @Test
    void dailyLimitIsSharedAcrossOriginsAndExpiresAtShanghaiMidnight() {
        var player = player(HOME, 19);
        var away = player("local-2", 20);
        reached(away, 10105008, 10);
        reached(player, 10105008, 10);
        var locked = palace.status(player.token());
        assertEquals(20, locked.requiredLevel());
        assertEquals(1, locked.servers().size());
        assertFalse(locked.canClaim());
        assertFalse(locked.canWorship());
        reject("HERO_PALACE_LEVEL_REQUIRED", () -> palace.claim(player.token(), id(), 1));
        reject("HERO_PALACE_LEVEL_REQUIRED", () -> palace.worship(player.token(), id(), HOME, 1));
        jdbc.update("UPDATE game_role SET role_level=20 WHERE id=?", player.role());
        reject("HERO_PALACE_EMPTY_BOARD", () -> palace.worship(player.token(), id(), HOME, 2));
        reject("HERO_PALACE_SERVER_INVALID", () -> palace.worship(player.token(), id(), "local-2", 1));
        reject("HERO_PALACE_REQUEST_INVALID", () -> palace.worship(player.token(), id(), HOME, 7));
        doReturn(List.of(HOME, "local-2")).when(boards).origins(HOME);
        var instant = Instant.parse("2026-12-18T15:59:59Z");
        doReturn(instant).when(clock).instant();
        long before = roles.findById(player.role()).orElseThrow().gold();
        long revision = roles.revision(player.role());
        String key = id();
        var paid = palace.worship(player.token(), key, "local-2", 1);
        assertEquals(revision + 1, paid.assetRevision());
        assertEquals(2, paid.state().servers().size());
        assertEquals(List.of(1), paid.state().worshippedTypes());
        assertFalse(paid.state().canWorship());
        assertEquals(before + 30000, roles.findById(player.role()).orElseThrow().gold());
        reject("HERO_PALACE_ALREADY_WORSHIPPED", () -> palace.worship(player.token(), id(), HOME, 1));
        events.clear();
        doReturn(instant.plusSeconds(1)).when(clock).instant();
        assertTrue(palace.status(player.token()).canWorship());
        assertEquals(paid, palace.worship(player.token(), key, "local-2", 1));
        reject("HERO_PALACE_REQUEST_CONFLICT", () -> palace.worship(player.token(), key, HOME, 1));
        reject("HERO_PALACE_REQUEST_CONFLICT", () -> palace.worship(player.token(), key, "local-2", 2));
        reject("HERO_PALACE_REQUEST_CONFLICT", () -> palace.worship(player.token(), key, "local-2", 7));
        reject("HERO_PALACE_REQUEST_CONFLICT", () -> palace.claim(player.token(), key, 1));
        assertNoDelivery();
        palace.worship(player.token(), id(), HOME, 1);
        assertEquals(before + 60000, roles.findById(player.role()).orElseThrow().gold());
        assertEquals(revision + 2, roles.revision(player.role()));
    }

    /** 奖励与资格一起回滚，损坏的冻结回执不得当作新请求再次发奖。 */
    @Test
    void rollbackAndDigestCorruptionDoNotLoseOrDuplicateRewards() {
        var player = player(HOME, 20);
        reached(player, 10105008, 10);
        long revision = roles.revision(player.role());
        String key = id();
        events.clear();
        tx.executeWithoutResult(status -> {
            palace.claim(player.token(), key, 1);
            palace.worship(player.token(), id(), HOME, 1);
            status.setRollbackOnly();
        });
        assertNoDelivery();
        assertEquals(revision, roles.revision(player.role()));
        assertEquals(0, quantity(player, 1005014));
        assertTrue(palace.status(player.token()).canWorship());
        palace.claim(player.token(), key, 1);
        jdbc.update("UPDATE game_hero_palace_receipt SET payload_hash=? WHERE request_id=?", "0".repeat(64), key);
        events.clear();
        assertThrows(IllegalStateException.class, () -> palace.claim(player.token(), key, 1));
        assertEquals(revision + 1, roles.revision(player.role()));
        assertEquals(1, quantity(player, 1005014));
        assertNoDelivery();
    }

    private Player player(String serverId, int level) {
        var result = login.login("pal_" + id().substring(0, 16), serverId);
        jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, result.role().id());
        return new Player(result.role().id(), "Bearer " + result.session().accessToken());
    }

    private String hero(Player player, int template, int star) {
        String instance = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,1,?,0)",
                instance, player.role(), template, star);
        return instance;
    }

    private void reached(Player player, int template, int star) {
        tx.executeWithoutResult(status -> {
            roles.lock(player.role());
            palace.onHeroStarUp(player.role(), template, star);
        });
    }

    private List<Integer> noticesAfter(long id) {
        return jdbc.queryForList("SELECT notice_id FROM game_chat_message WHERE id>? AND notice_id BETWEEN 181 AND 186 ORDER BY id",
                Integer.class, id);
    }

    private int seatCount() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_hero_palace_rank", Integer.class);
    }

    private long quantity(Player player, int item) {
        return inventory.find(player.role(), item).map(InventoryService.Item::quantity).orElse(0L);
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private static void reject(String code, Executable action) {
        assertEquals(code, assertThrows(ResponseStatusException.class, action).getReason());
    }

    private void assertNoDelivery() {
        assertEquals(0, events.stream(RewardFeedbackService.Committed.class).count());
        assertEquals(0, events.stream(AssetSyncService.Changed.class).count());
    }
}
