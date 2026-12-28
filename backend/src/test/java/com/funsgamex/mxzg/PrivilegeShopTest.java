/** 隔离 H2 中核对特权白名单、真实扣钻发货、并发重放与既有挂机持有记录。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.privilege.PrivilegeGiftService.Gift;
import com.funsgamex.mxzg.privilege.PrivilegeShopService;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:privilege_shop;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=5000",
    "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
class PrivilegeShopTest {
    private static final String SERVER = "local-1";
    @Autowired private DevelopmentLoginService login;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PrivilegeShopService shop;

    /** 六项货架按策划排序，现金商品受真实门槛限制。 */
    @Test
    void catalogIsRankedAndShowsLevelAndPaymentKind() {
        String role = player(0);
        var status = shop.status(SERVER, role);
        assertTrue(status.open());
        assertEquals(List.of(100200, 100900, 100210, 100610, 100700, 100800),
                status.items().stream().map(PrivilegeShopService.Item::giftId).toList());
        assertEquals(List.of(false, false, false, true, true, true),
                status.items().stream().map(PrivilegeShopService.Item::canBuy).toList());
        assertEquals(6800L, status.items().getFirst().priceMinor());
        var dragon = status.items().get(1);
        assertEquals(80, dragon.minLevel());
        assertEquals("privilege_gift_100900", dragon.productId());
        assertEquals(3000L, dragon.priceMinor());
        assertFalse(dragon.permanent());
        assertEquals(980L, status.items().get(4).diamondCost());
        assertFalse(status.hasClaimableReward());
        for (int unavailable : List.of(100100, 100200, 100210, 100610, 100620, 100900, 101000)) {
            assertEquals("PRIVILEGE_UNAVAILABLE", assertThrows(SocketRejectedException.class,
                    () -> shop.buy(SERVER, role, unavailable, id(), status.catalogVersion())).code());
        }
        assertEquals("PRIVILEGE_CATALOG_STALE", assertThrows(SocketRejectedException.class,
                () -> shop.buy(SERVER, role, 100700, id(), "old-price")).code());
    }

    /** 并行投递同一请求只扣一次，另一个请求不能购买同档永久特权。 */
    @Test
    void parallelDiamondRequestsReplayAndKeepCashAndGoddessFields() throws Exception {
        String role = player(5000);
        var state = shop.status(SERVER, role);
        var start = new CyclicBarrier(2);
        String request = id();
        PrivilegeShopService.Receipt receipt;
        try (var pool = Executors.newFixedThreadPool(2)) {
            var one = pool.submit(() -> {
                start.await(5, TimeUnit.SECONDS);
                return shop.buy(SERVER, role, 100700, request, state.catalogVersion());
            });
            var two = pool.submit(() -> {
                start.await(5, TimeUnit.SECONDS);
                return shop.buy(SERVER, role, 100700, request, state.catalogVersion());
            });
            receipt = one.get(10, TimeUnit.SECONDS);
            assertEquals(receipt, two.get(10, TimeUnit.SECONDS));
        }
        assertEquals(980L, receipt.diamondCost());
        assertEquals(4020L, number(role, "diamonds"));
        assertEquals(0L, number(role, "total_recharge"));
        assertEquals(0L, number(role, "goddess_vip"));
        assertEquals(2, receipt.rewards().items().size());
        assertEquals("PRIVILEGE_REQUEST_CONFLICT", assertThrows(SocketRejectedException.class,
                () -> shop.buy(SERVER, role, 100800, request, state.catalogVersion())).code());
        assertEquals("PRIVILEGE_ALREADY_OWNED", assertThrows(SocketRejectedException.class,
                () -> shop.buy(SERVER, role, 100700, id(), state.catalogVersion())).code());
        var luxury = shop.buy(SERVER, role, 100800, id(), state.catalogVersion());
        assertEquals(1980L, luxury.diamondCost());
        assertEquals(2040L, number(role, "diamonds"));
        assertEquals(0L, number(role, "total_recharge"));
        assertEquals(2L, jdbc.queryForObject("SELECT COUNT(*) FROM game_privilege_gift WHERE role_id=?", Long.class, role));
        assertEquals(0L, jdbc.queryForObject("""
            SELECT COUNT(*) FROM game_inventory WHERE role_id=? AND item_id IN (906102,906103)
            """, Long.class, role));
    }

    /** 角色货币不足或已有旧 V20 永久记录时不会产生交易记录。 */
    @Test
    void failedOrLegacyOwnedCannotBeDoubleGranted() {
        String role = player(100);
        var version = shop.status(SERVER, role).catalogVersion();
        assertEquals("PRIVILEGE_INSUFFICIENT_DIAMONDS", assertThrows(SocketRejectedException.class,
                () -> shop.buy(SERVER, role, 100700, id(), version)).code());
        assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM game_privilege_shop_slot WHERE role_id=?", Long.class, role));
        assertEquals(100L, number(role, "diamonds"));
        jdbc.update("""
            INSERT INTO game_privilege_gift(id,role_id,gift_id,purchased_at_seconds,ends_at_seconds,purchase_count,active)
            VALUES (?,?,100610,1,0,1,1)
            """, id(), role);
        var experience = shop.status(SERVER, role).items().get(3);
        assertTrue(experience.active());
        assertFalse(experience.canBuy());
    }

    /** V20 权限左闭右开，未关联支付槽位的老记录也必须阻止重复下单。 */
    @Test
    void dragonUsesActiveV20RecordEvenWithoutOrderSlot() {
        var gift = new Gift(id(), 100900, 1000, 605800, 1, 1);
        assertFalse(gift.activeAt(999));
        assertTrue(gift.activeAt(1000));
        assertTrue(gift.activeAt(605799));
        assertFalse(gift.activeAt(605800));
        assertFalse(new Gift(id(), 100900, 1, 0, 1, 0).activeAt(605800));
        assertTrue(new Gift(id(), 100900, 1, 0, 1, 1).activeAt(605800));
        String role = player(0);
        jdbc.update("UPDATE game_role SET role_level=80 WHERE id=?", role);
        jdbc.update("""
            INSERT INTO game_privilege_gift(id,role_id,gift_id,purchased_at_seconds,ends_at_seconds,purchase_count,active)
            VALUES (?,?,100900,1,0,1,1)
            """, id(), role);
        var live = shop.status(SERVER, role).items().get(1);
        assertTrue(live.active());
        assertFalse(live.canBuy());
        jdbc.update("UPDATE game_privilege_gift SET active=0 WHERE role_id=?", role);
        var inactive = shop.status(SERVER, role).items().get(1);
        assertFalse(inactive.active());
        assertTrue(inactive.canBuy());
    }

    private String player(long diamonds) {
        var role = login.login("privilege_" + id().substring(0, 8), SERVER).role();
        jdbc.update("UPDATE game_role SET diamonds=? WHERE id=?", diamonds, role.id());
        return role.id();
    }

    private long number(String role, String key) {
        return jdbc.queryForObject("SELECT " + key + " FROM game_role WHERE id=?", Long.class, role);
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
