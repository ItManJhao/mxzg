/**
 * 隔离 H2 的祈福 Protobuf 端到端验收。核对角色门槛、盘面、自然日、资产、VIP 和原回执。
 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.blessingpool.BlessingPoolService;
import com.funsgamex.mxzg.gm.GmService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.vip.VipService;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:blessing_socket;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=true"
})
@ActiveProfiles("local")
class BlessingPoolSocketTest {
    private static final long MIDNIGHT = LocalDate.of(2026, 12, 3)
            .atStartOfDay(ZoneId.of("Asia/Shanghai")).toEpochSecond();
    private static final int NORMAL_COIN = 900701;
    private static final int ADVANCED_COIN = 900702;
    private static final int CLOVER = 900703;

    private record Player(String role, String token) {
        String bearer() {
            return "Bearer " + token;
        }
    }

    @LocalServerPort private int port;
    @Autowired private DevelopmentLoginService login;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private GameClock clock;
    @Autowired private GmService gm;
    @Autowired private ObjectMapper mapper;
    @Autowired private RoleRepository roles;
    @Autowired private VipService vip;
    @Autowired private BlessingPoolService blessing;
    @Autowired private PlatformTransactionManager transactions;

    @AfterEach
    void resetGameClock() {
        clock.reset();
    }

    /** 四个角色门槛及两档 VIP 交界，核对真实 GM 券、扣费、固定产出和同盘命中次数。 */
    @Test
    void checksLevelVipDrawCostsAndRealGmGrants() throws Exception {
        var player = player(9, 2);
        grant(player, NORMAL_COIN, 9);
        grant(player, ADVANCED_COIN, 11);
        grant(player, CLOVER, 1);
        try (var peer = new Peer(player)) {
            assertTrue(peer.success("blessing.state", Map.of()).path("pools").isEmpty());
            peer.expect("BLESSING_LOCKED", "blessing.shop.list", Map.of());
            peer.expect("BLESSING_LOCKED", "blessing.draw", draw(1, 1, 1));

            setRole(player, 10, 2);
            var state = peer.success("blessing.state", Map.of());
            assertEquals(List.of(1), values(state.path("pools"), "poolType"));
            var normal = pool(state, 1);
            peer.expect("BLESSING_VIP_REQUIRED", "blessing.draw", draw(1, version(normal), 10));
            peer.expect("BLESSING_INVALID_DRAW_COUNT", "blessing.draw", draw(1, version(normal), 2));
            peer.expect("BLESSING_INVALID_POOL", "blessing.refresh", refresh(3, 1));
            assertEquals(9, quantity(player, NORMAL_COIN));

            var first = peer.success("blessing.draw", draw(1, version(normal), 1));
            assertDraw(first, normal, 1, 10);
            assertEquals(8, quantity(player, NORMAL_COIN));
            peer.expect("BLESSING_STALE_POOL", "blessing.refresh", refresh(1, version(normal)));
            setRole(player, 29, 3);
            assertEquals(List.of(1), values(peer.success("blessing.state", Map.of()).path("pools"), "poolType"));
            peer.expect("BLESSING_LOCKED", "blessing.draw", draw(2, 1, 10));
            peer.expect("BLESSING_LOCKED", "blessing.lucky.claim", claim(6));
            var ten = peer.success("blessing.draw", draw(1, version(first.path("pool")), 10));
            assertDraw(ten, first.path("pool"), 10, 100);
            assertEquals(0, quantity(player, NORMAL_COIN));
            peer.expect("BLESSING_INSUFFICIENT_CURRENCY", "blessing.draw", draw(1, version(ten.path("pool")), 1));
            assertEquals(111, quantity(player, CLOVER));
            assertEquals(110, ten.at("/pool/luckyValue").asLong());

            setRole(player, 30, 2);
            state = peer.success("blessing.state", Map.of());
            assertEquals(List.of(1, 2), values(state.path("pools"), "poolType"));
            var advanced = pool(state, 2);
            assertEquals(25, advanced.at("/slots/0/rowIdx").asInt());
            var oneAdvanced = peer.success("blessing.draw", draw(2, version(advanced), 1));
            assertDraw(oneAdvanced, advanced, 1, 10);
            assertEquals(10, quantity(player, ADVANCED_COIN));
            var tenAdvanced = peer.success("blessing.draw", draw(2, version(oneAdvanced.path("pool")), 10));
            assertDraw(tenAdvanced, oneAdvanced.path("pool"), 10, 100);
            assertEquals(0, quantity(player, ADVANCED_COIN));
            assertEquals(221, quantity(player, CLOVER));
            assertEquals(110, tenAdvanced.at("/pool/luckyValue").asLong());
            assertEquals(11, wishCount(player, 1));
            assertEquals(11, wishCount(player, 2));
        }
    }

    /** 免费与付费刷新同盘独立冷却，跨上海午夜换盘时保留幸运值、领取和免费时点。 */
    @Test
    void keepsFreeCooldownAndLuckThroughPaidRefreshAndMidnight() throws Exception {
        clock.setEpochSeconds(MIDNIGHT - 90);
        var player = player(30, 3);
        grant(player, NORMAL_COIN, 8);
        grant(player, 900002, 100);
        try (var peer = new Peer(player)) {
            var opened = peer.success("blessing.state", Map.of());
            var normal = pool(opened, 1);
            assertEquals(0, normal.path("nextFreeAt").asLong());
            assertEquals(0, pool(opened, 2).path("nextFreeAt").asLong());
            peer.expect("BLESSING_LUCKY_NOT_REACHED", "blessing.lucky.claim", claim(1));
            peer.success("blessing.draw", draw(1, version(normal), 10));
            var picked = peer.success("blessing.lucky.claim", claim(1)).path("pool");
            long revision = roles.revision(player.role());
            long balance = diamonds(player);
            long before = clock.epochSeconds();
            var free = peer.success("blessing.refresh", refresh(1, version(picked)));
            long due = free.at("/pool/nextFreeAt").asLong();
            assertTrue(due >= before + 10_800 && due <= clock.epochSeconds() + 10_800);
            assertEquals(revision + 1, free.path("assetRevision").asLong());
            assertEquals(balance, diamonds(player));
            var paid = peer.success("blessing.refresh", refresh(1, version(free.path("pool"))));
            assertEquals(due, paid.at("/pool/nextFreeAt").asLong());
            assertEquals(balance - 30, diamonds(player));
            assertEquals(revision + 2, paid.path("assetRevision").asLong());
            assertEquals(List.of(1), paid.at("/pool/claimedLuckyIds").valueStream().map(JsonNode::asInt).toList());
            assertEquals(100, paid.at("/pool/luckyValue").asLong());
            jdbc.update("UPDATE game_role SET diamonds=29 WHERE id=?", player.role());
            peer.expect("BLESSING_INSUFFICIENT_CURRENCY", "blessing.refresh", refresh(1, version(paid.path("pool"))));

            clock.setEpochSeconds(MIDNIGHT);
            var nextDay = peer.success("blessing.state", Map.of());
            var daily = pool(nextDay, 1);
            assertEquals(version(paid.path("pool")) + 1, version(daily));
            assertEquals(due, daily.path("nextFreeAt").asLong());
            assertEquals(100, daily.path("luckyValue").asLong());
            assertEquals(paid.at("/pool/claimedLuckyIds"), daily.path("claimedLuckyIds"));
            assertEquals(0, totalDrawn(daily));
            var advanced = pool(nextDay, 2);
            assertEquals(0, advanced.path("nextFreeAt").asLong());
            var otherFree = peer.success("blessing.refresh", refresh(2, version(advanced)));
            assertTrue(otherFree.at("/pool/nextFreeAt").asLong() > due);
            assertEquals(revision + 3, roles.revision(player.role()));
            clock.setEpochSeconds(due - 12);
            assertEquals(due, pool(peer.success("blessing.state", Map.of()), 1).path("nextFreeAt").asLong());

            clock.setEpochSeconds(due);
            var cooled = peer.success("blessing.state", Map.of());
            assertEquals(0, pool(cooled, 1).path("nextFreeAt").asLong());
            assertTrue(pool(cooled, 2).path("nextFreeAt").asLong() > due);
            var nextFree = peer.success("blessing.refresh", refresh(1, version(daily)));
            assertTrue(nextFree.at("/pool/nextFreeAt").asLong() >= due + 10_800);
            assertEquals(29, diamonds(player));
        }
    }

    /** 五档可乱序领取，全部领取后一次结转并保留溢出，旧请求重放原幸运账。 */
    @Test
    void cyclesFiveLuckyRewardsIndependentlyAndReplaysAnEarlierCycle() throws Exception {
        var player = player(30, 3);
        grant(player, NORMAL_COIN, 88);
        grant(player, ADVANCED_COIN, 10);
        try (var peer = new Peer(player)) {
            var opened = peer.success("blessing.state", Map.of());
            var normal = pool(opened, 1);
            var advanced = pool(opened, 2);
            for (int index = 0; index < 11; index++) {
                normal = peer.success("blessing.draw", draw(1, version(normal), 10)).path("pool");
            }
            assertEquals(1100, normal.path("luckyValue").asLong());
            var other = peer.success("blessing.draw", draw(2, version(advanced), 10)).path("pool");
            assertEquals(100, other.path("luckyValue").asLong());
            assertEquals(900501, normal.at("/luckyRewards/0/items/0/itemId").asInt());
            assertEquals(1000, normal.at("/luckyRewards/4/threshold").asInt());

            var earlyCommand = claim(5);
            var earlyReceipt = peer.success("blessing.lucky.claim", earlyCommand);
            assertEquals(1, granted(earlyReceipt, 905212));
            assertEquals(earlyCommand.get("requestId"), earlyReceipt.at("/rewardNotice/requestId").asString());
            peer.expect("BLESSING_LUCKY_CLAIMED", "blessing.lucky.claim", claim(5));
            peer.expect("BLESSING_LUCKY_UNAVAILABLE", "blessing.lucky.claim", claim(11));
            for (int id : List.of(4, 2, 1, 3)) {
                normal = peer.success("blessing.lucky.claim", claim(id)).path("pool");
            }
            assertEquals(100, normal.path("luckyValue").asLong());
            assertTrue(normal.path("claimedLuckyIds").isEmpty());
            assertEquals(other, pool(peer.success("blessing.state", Map.of()), 2));
            var next = peer.success("blessing.lucky.claim", claim(1));
            assertEquals(100, next.at("/pool/luckyValue").asLong());
            assertEquals(1, next.at("/pool/claimedLuckyIds/0").asInt());
            assertEquals(earlyReceipt, peer.success("blessing.lucky.claim", earlyCommand));
            assertEquals(next.path("pool"), pool(peer.success("blessing.state", Map.of()), 1));
        }
    }

    /** 23 选 8、限购、换架旧报价拒绝及已购清零均通过真实商品协议核对。 */
    @Test
    void buysOneOfferAndRefreshesShelfManuallyAndAtMidnight() throws Exception {
        clock.setEpochSeconds(MIDNIGHT - 90);
        var player = player(10, 0);
        grant(player, CLOVER, 9_999);
        grant(player, CLOVER, 9_999);
        grant(player, CLOVER, 9_999);
        var initialQuantity = quantity(player, CLOVER);
        try (var peer = new Peer(player)) {
            var shelf = peer.success("blessing.shop.list", Map.of());
            assertEquals(CLOVER, shelf.path("currencyItemId").asInt());
            assertEquals(50, shelf.path("refreshCost").asInt());
            assertEquals(MIDNIGHT, shelf.path("nextRefreshAt").asLong());
            assertShelf(shelf);
            long version = shelf.path("shelfVersion").asLong();
            var product = shelf.at("/products/0");
            int productId = product.path("productId").asInt();
            long price = product.path("price").asLong();
            int missing = IntStream.rangeClosed(1, 23)
                    .filter(id -> !values(shelf.path("products"), "productId").contains(id)).findFirst().orElseThrow();
            peer.expect("BLESSING_PRODUCT_UNAVAILABLE", "blessing.shop.buy", buy(version, missing, 1));
            peer.expect("BLESSING_PURCHASE_LIMIT", "blessing.shop.buy", buy(version, productId, 2));
            var command = buy(version, productId, 1);
            var purchase = peer.success("blessing.shop.buy", command);
            assertEquals(1, purchase.at("/state/products/0/bought").asInt());
            assertEquals(price, initialQuantity - quantity(player, CLOVER));
            assertEquals(product.path("quantity").asLong(), granted(purchase, product.path("itemId").asInt()));
            peer.expect("BLESSING_PURCHASE_LIMIT", "blessing.shop.buy", buy(version, productId, 1));
            var refreshCommand = Map.of("requestId", uuid(), "shelfVersion", version);
            var refreshed = peer.success("blessing.shop.refresh", refreshCommand);
            assertShelf(refreshed.path("state"));
            assertEquals(version + 1, refreshed.at("/state/shelfVersion").asLong());
            assertEquals(price + 50, initialQuantity - quantity(player, CLOVER));
            peer.expect("BLESSING_STALE_SHELF", "blessing.shop.buy", buy(version, productId, 1));
            assertEquals(purchase, peer.success("blessing.shop.buy", command));

            clock.setEpochSeconds(MIDNIGHT);
            peer.expect("BLESSING_STALE_SHELF", "blessing.shop.refresh",
                    Map.of("requestId", uuid(), "shelfVersion", version + 1));
            var daily = peer.success("blessing.shop.list", Map.of());
            assertShelf(daily);
            assertEquals(version + 2, daily.path("shelfVersion").asLong());
            assertEquals(MIDNIGHT + 86_400, daily.path("nextRefreshAt").asLong());
            assertEquals(refreshed, peer.success("blessing.shop.refresh", refreshCommand));
            assertEquals(price + 50, initialQuantity - quantity(player, CLOVER));
        }
    }

    /** 高级第4格实物发奖后，同一UUID从数据库、资产推送和重连快照恢复。 */
    @Test
    void grantsPurpleSpiritFromAdvancedSlotAsAnIndependentInstance() throws Exception {
        var player = player(30, 0);
        grant(player, ADVANCED_COIN, 1);
        String instanceId;
        try (var peer = new Peer(player)) {
            var advanced = pool(peer.success("blessing.state", Map.of()), 2);
            assertEquals(2000003, advanced.at("/slots/3/itemId").asInt());
            String stored = jdbc.queryForObject("SELECT board_json FROM game_blessing_pool WHERE role_id=? AND pool_type=2",
                    String.class, player.role());
            var board = mapper.readTree(stored);
            // 隔离夹具保留实际第4格并令其他格权重为0，避免概率型测试。
            for (var row : board) {
                if (row.path("slotIndex").asInt() != 4) {
                    ((ObjectNode) row).put("weight", 0);
                }
            }
            jdbc.update("UPDATE game_blessing_pool SET board_json=? WHERE role_id=? AND pool_type=2",
                    mapper.writeValueAsString(board), player.role());
            var command = draw(2, version(advanced), 1);
            var receipt = peer.success("blessing.draw", command);
            assertEquals(4, receipt.path("firstHitSlot").asInt());
            assertEquals(1, granted(receipt, 2000003));
            assertEquals(0, quantity(player, 2000003));
            instanceId = jdbc.queryForObject("SELECT instance_id FROM game_spirit WHERE role_id=? AND item_id=2000003",
                    String.class, player.role());
            assertEquals(instanceId, UUID.fromString(instanceId).toString());
            var changed = peer.event("state.changed");
            assertEquals(receipt.path("assetRevision").asLong(), changed.path("revision").asLong());
            assertEquals(instanceId, changed.at("/spiritInventory/items/0/instanceId").asString());
            var notice = peer.event("reward.granted");
            assertEquals(command.get("requestId"), notice.path("requestId").asString());
            assertEquals(receipt.path("rewardNotice"), notice);
        }
        try (var restored = new Peer(player)) {
            var item = restored.initial.at("/spiritInventory/items/0");
            assertEquals(instanceId, item.path("instanceId").asString());
            assertEquals(2000003, item.path("itemId").asInt());
            assertEquals(1, item.path("skills").size());
        }
    }

    /** VIP7/12 共读普通池实际抽数，高级池计入独立条件且不满足女神契约。 */
    @Test
    void claimsBothVipContractsUsingOnlyActualNormalDrawCounts() throws Exception {
        var player = player(30, 7);
        grant(player, NORMAL_COIN, 32);
        grant(player, ADVANCED_COIN, 10);
        try (var peer = new Peer(player)) {
            var opened = peer.success("blessing.state", Map.of());
            var normal = pool(opened, 1);
            var advanced = pool(opened, 2);
            peer.success("blessing.draw", draw(2, version(advanced), 10));
            assertEquals(0, task(player, 103000).progress().intValue());
            assertEquals(10, wishCount(player, 2));
            assertEquals("VIP_TASK_NOT_REACHED", assertThrows(ResponseStatusException.class,
                    () -> vip.claim(player.bearer(), uuid(), 103000)).getReason());
            normal = peer.success("blessing.draw", draw(1, version(normal), 10)).path("pool");
            assertEquals(10, task(player, 103000).progress().intValue());
            long diamonds = diamonds(player);
            vip.claim(player.bearer(), uuid(), 103000);
            assertEquals(diamonds + 50, diamonds(player));
            assertTrue(task(player, 103000).claimed());

            setRole(player, 30, 12);
            assertEquals(10, task(player, 105000).progress().intValue());
            for (int index = 0; index < 3; index++) {
                normal = peer.success("blessing.draw", draw(1, version(normal), 10)).path("pool");
            }
            assertEquals(40, task(player, 105000).progress().intValue());
            vip.claim(player.bearer(), uuid(), 105000);
            assertEquals(diamonds + 100, diamonds(player));
            assertTrue(task(player, 105000).claimed());
        }
    }

    /** 外层撤销时盘面、扣券、四叶草、进度、资产修订和原回执全部撤销。 */
    @Test
    void rollsBackOuterTransactionThenReplaysExactlyOnceAfterDisconnect() throws Exception {
        var player = player(10, 3);
        grant(player, NORMAL_COIN, 1);
        String requestId = uuid();
        Map<String, Object> command;
        JsonNode receipt;
        try (var peer = new Peer(player)) {
            var initial = pool(peer.success("blessing.state", Map.of()), 1);
            long version = version(initial);
            long revision = roles.revision(player.role());
            new TransactionTemplate(transactions).executeWithoutResult(status -> {
                var rolledBack = blessing.draw(player.bearer(), requestId, 1, version, 1);
                assertEquals(revision + 1, rolledBack.assetRevision());
                assertEquals(0, quantity(player, NORMAL_COIN));
                assertEquals(10, quantity(player, CLOVER));
                assertEquals(1, wishCount(player, 1));
                status.setRollbackOnly();
            });
            assertEquals(revision, roles.revision(player.role()));
            assertEquals(1, quantity(player, NORMAL_COIN));
            assertEquals(0, quantity(player, CLOVER));
            assertEquals(0, wishCount(player, 1));
            assertEquals(0, receiptCount(player));
            assertEquals(initial, pool(peer.success("blessing.state", Map.of()), 1));
            command = Map.of("requestId", requestId, "poolType", 1, "poolVersion", version, "count", 1);
            receipt = peer.success("blessing.draw", command);
            assertEquals(revision + 1, receipt.path("assetRevision").asLong());
            assertEquals(revision + 1, receipt.at("/rewardNotice/assetRevision").asLong());
        }
        try (var restored = new Peer(player)) {
            var pool = pool(restored.success("blessing.state", Map.of()), 1);
            restored.success("blessing.refresh", refresh(1, version(pool)));
            assertEquals(receipt, restored.success("blessing.draw", command));
            restored.expect("BLESSING_REQUEST_CONFLICT", "blessing.refresh",
                    Map.of("requestId", requestId, "poolType", 1, "poolVersion", version(pool)));
            assertEquals(0, quantity(player, NORMAL_COIN));
            assertEquals(10, quantity(player, CLOVER));
            assertEquals(1, wishCount(player, 1));
            assertEquals(2, receiptCount(player));
        }
    }

    private Player player(int level, int vipLevel) {
        var account = login.login("blessing_" + uuid().substring(0, 12));
        var player = new Player(account.role().id(), account.session().accessToken());
        setRole(player, level, vipLevel);
        return player;
    }

    private void setRole(Player player, int level, int vipLevel) {
        jdbc.update("UPDATE game_role SET role_level=?,goddess_vip=? WHERE id=?", level, vipLevel, player.role());
    }

    private void grant(Player player, int item, int count) {
        assertEquals(count, gm.grant(player.bearer(), uuid(), "item", item, count).quantity());
    }

    private long quantity(Player player, int item) {
        return jdbc.queryForObject("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=?",
                Long.class, player.role(), item);
    }

    private long diamonds(Player player) {
        return jdbc.queryForObject("SELECT diamonds FROM game_role WHERE id=?", Long.class, player.role());
    }

    private long wishCount(Player player, int poolType) {
        return jdbc.queryForObject("""
                SELECT COALESCE(SUM(amount),0) FROM game_quest_counter
                WHERE role_id=? AND metric='WISH' AND condition_value=? AND period_end_seconds=0
                """, Long.class, player.role(), poolType);
    }

    private long receiptCount(Player player) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_blessing_receipt WHERE role_id=?", Long.class, player.role());
    }

    private VipService.Task task(Player player, int id) {
        return vip.current(player.role()).tasks().stream().filter(task -> task.id() == id).findFirst().orElseThrow();
    }

    private static JsonNode pool(JsonNode state, int poolType) {
        return state.path("pools").valueStream().filter(pool -> pool.path("poolType").asInt() == poolType)
                .findFirst().orElseThrow();
    }

    private static long version(JsonNode pool) {
        return pool.path("poolVersion").asLong();
    }

    private static List<Integer> values(JsonNode rows, String field) {
        return rows.valueStream().map(row -> row.path(field).asInt()).toList();
    }

    private static int totalDrawn(JsonNode pool) {
        return values(pool.path("slots"), "drawnCount").stream().mapToInt(Integer::intValue).sum();
    }

    private static long granted(JsonNode receipt, int item) {
        return receipt.at("/rewardNotice/items").valueStream().filter(row -> row.path("itemId").asInt() == item)
                .mapToLong(row -> row.path("credited").asLong()).sum();
    }

    /** 回包始终返回实际停格、次数和奖励；原盘奖品不因抽奖重抽。 */
    private static void assertDraw(JsonNode receipt, JsonNode original, int count, int clover) {
        var current = receipt.path("pool");
        int first = receipt.path("firstHitSlot").asInt();
        assertTrue(first >= 1 && first <= 8);
        assertEquals(count, receipt.path("drawCount").asInt());
        assertEquals(count, totalDrawn(current) - totalDrawn(original));
        assertEquals(values(original.path("slots"), "itemId"), values(current.path("slots"), "itemId"));
        assertEquals(clover, granted(receipt, CLOVER));
        for (var slot : current.path("slots")) {
            if (slot.path("gainLimit").asInt() == 1) {
                assertTrue(slot.path("drawnCount").asInt() <= 1);
            }
        }
    }

    private static void assertShelf(JsonNode shelf) {
        var ids = values(shelf.path("products"), "productId");
        assertEquals(8, ids.size());
        assertEquals(8, ids.stream().distinct().count());
        assertTrue(ids.stream().allMatch(id -> id >= 1 && id <= 23));
        assertTrue(values(shelf.path("products"), "bought").stream().allMatch(count -> count == 0));
        assertTrue(values(shelf.path("products"), "limit").stream().allMatch(limit -> limit == 1));
    }

    private static Map<String, Object> buy(long version, int productId, int count) {
        return Map.of("requestId", uuid(), "shelfVersion", version, "productId", productId, "count", count);
    }

    private static Map<String, Object> draw(int poolType, long version, int count) {
        return Map.of("requestId", uuid(), "poolType", poolType, "poolVersion", version, "count", count);
    }

    private static Map<String, Object> refresh(int poolType, long version) {
        return Map.of("requestId", uuid(), "poolType", poolType, "poolVersion", version);
    }

    private static Map<String, Object> claim(int rewardId) {
        return Map.of("requestId", uuid(), "rewardId", rewardId);
    }

    private static String uuid() {
        return UUID.randomUUID().toString();
    }

    /** 真实双向二进制连接跳过资产广播，按信封 ID 读取命令回包。 */
    private final class Peer implements WebSocket.Listener, AutoCloseable {
        private final HttpClient client = HttpClient.newHttpClient();
        private final BlockingQueue<byte[]> frames = new LinkedBlockingQueue<>();
        private final ByteArrayOutputStream fragment = new ByteArrayOutputStream();
        private final List<JsonNode> events = new ArrayList<>();
        private final WebSocket socket;
        private final String connectionId;
        private final JsonNode initial;

        private Peer(Player player) throws Exception {
            socket = client.newWebSocketBuilder().subprotocols(GameProtocolCodec.SUBPROTOCOL)
                    .connectTimeout(Duration.ofSeconds(8))
                    .buildAsync(URI.create("ws://127.0.0.1:" + port + "/api/v1/game/socket"), this).join();
            var accepted = success("session.authenticate", Map.of("accessToken", player.token(), "clientInstanceId", uuid()));
            connectionId = accepted.path("connectionId").asString();
            initial = accepted.path("initial");
            assertEquals(player.role(), accepted.path("roleId").asString());
        }

        @Override
        public void onOpen(WebSocket opened) {
            opened.request(1);
        }

        @Override
        public CompletionStage<?> onBinary(WebSocket opened, ByteBuffer data, boolean last) {
            byte[] bytes = new byte[data.remaining()];
            data.get(bytes);
            fragment.writeBytes(bytes);
            if (last) {
                frames.add(fragment.toByteArray());
                fragment.reset();
            }
            opened.request(1);
            return null;
        }

        private JsonNode success(String name, Map<String, ?> payload) throws Exception {
            var reply = request(name, payload);
            assertTrue(reply.path("ok").asBoolean(), () -> name + " " + reply.path("error"));
            return reply.path("body");
        }

        private void expect(String code, String name, Map<String, ?> payload) throws Exception {
            var reply = request(name, payload);
            assertFalse(reply.path("ok").asBoolean(), () -> name + " " + reply);
            assertEquals(code, reply.at("/error/code").asString());
        }

        private JsonNode request(String name, Map<String, ?> payload) throws Exception {
            String id = uuid();
            var request = new LinkedHashMap<String, Object>(
                    Map.of("version", 1, "kind", "request", "name", name, "id", id, "body", payload));
            if (connectionId != null) {
                request.put("connectionId", connectionId);
            }
            socket.sendBinary(ByteBuffer.wrap(GameProtocolCodec.encode(request)), true).get(8, TimeUnit.SECONDS);
            JsonNode frame;
            do {
                frame = receive(name);
                if (frame.path("kind").asString().equals("event")) {
                    events.add(frame);
                }
            } while (frame.path("kind").asString().equals("event"));
            assertEquals("response", frame.path("kind").asString());
            assertEquals(id, frame.path("id").asString());
            return frame;
        }

        /** 已在回包前到达的推送也可按协议名读取。 */
        private JsonNode event(String name) throws Exception {
            for (var frame : events) {
                if (frame.path("name").asString().equals(name)) {
                    return frame.path("body");
                }
            }
            for (int index = 0; index < 10; index++) {
                var frame = receive(name);
                events.add(frame);
                if (frame.path("name").asString().equals(name)) {
                    return frame.path("body");
                }
            }
            throw new AssertionError("祈福 WS 未收到推送 " + name);
        }

        private JsonNode receive(String name) throws Exception {
            byte[] wire = frames.poll(8, TimeUnit.SECONDS);
            assertNotNull(wire, "祈福 WS 未收到消息 " + name);
            return GameProtocolCodec.decode(wire);
        }

        @Override
        public void close() {
            socket.abort();
            client.close();
        }
    }
}
