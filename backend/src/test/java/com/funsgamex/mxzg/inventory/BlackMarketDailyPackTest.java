/** 从隔离沙盒订单验证 020 日礼包、1028 随机箱和黑市的真实资产交接，仅固定开箱抽取位置。 */
package com.funsgamex.mxzg.inventory;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.blackmarket.BlackMarketService;
import com.funsgamex.mxzg.commerce.CommerceOrders;
import com.funsgamex.mxzg.commerce.SandboxPaymentSocketHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Item;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.random.RandomGenerator;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:black_market_daily;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
    "spring.datasource.username=sa", "spring.datasource.password=",
    "mxzg.commerce.sandbox.enabled=true", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class BlackMarketDailyPackTest {
    private static final String SERVER = "local-1";
    private static final int HERO = 101000;

    @Autowired private DevelopmentLoginService login;
    @Autowired private CommerceOrders orders;
    @Autowired private SandboxPaymentSocketHandler sandbox;
    @Autowired private BagRandomBoxService boxes;
    @Autowired private BlackMarketService market;
    @Autowired private InventoryService inventory;
    @Autowired private PlatformTransactionManager transactions;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private GameClock clock;
    @Autowired private ObjectMapper mapper;

    /** 连续四个自然日各购一份 35 号礼包，24 箱按原表权重位置 94 开得 72 枚，兑换两种自选箱及碎片。 */
    @Test
    void paidDailyPacksFundActualHeroExchanges() {
        var opening = LocalDate.of(2026, 11, 25);
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?",
                opening.atStartOfDay(clock.zone()).toEpochSecond(), SERVER);
        var player = login.login("hero_pack_" + id().substring(0, 12), SERVER);
        String role = player.role().id();
        String token = "Bearer " + player.session().accessToken();
        try {
            for (int day = 0; day < 4; day++) {
                clock.setEpochSeconds(opening.plusDays(day).atTime(12, 0).atZone(clock.zone()).toEpochSecond());
                var version = orders.catalog(SERVER, role, true).catalogVersion();
                var order = orders.createOrder(SERVER, role, "limited_pack_35", version, id(), true);
                var context = new GameSocketContext(token, role, SERVER, "pack-test", id(), null);
                sandbox.handle(context, "commerce.sandbox.confirm", mapper.valueToTree(Map.of(
                        "orderId", order.orderId(), "sandboxToken", order.sandboxToken(), "outcome", "SUCCESS")));
                assertEquals(6 * (day + 1), quantity(role, 905211));
            }
            var random = mock(RandomGenerator.class);
            when(random.nextLong(100L)).thenReturn(94L);
            var request = new BagRandomBoxService.Request(905211, null, 24, id());
            var opened = new TransactionTemplate(transactions).execute(status -> boxes.use(token, request, random));
            assertEquals(List.of(new Item(901802, 72)), opened.notice().items());
            assertEquals(0, quantity(role, 905211));
            assertEquals(72, quantity(role, 901802));
            long version = market.list(token, HERO).shelfVersion();
            long revision = opened.notice().assetRevision();
            for (int product : List.of(1, 2, 9)) {
                var receipt = market.buy(token, id(), HERO, version, product, 1);
                assertEquals(++revision, receipt.assetRevision());
            }
            assertEquals(4, quantity(role, 901802));
            assertEquals(1, quantity(role, 905303));
            assertEquals(1, quantity(role, 905304));
            assertEquals(50, quantity(role, 20105008));
        } finally {
            clock.reset();
        }
    }

    private long quantity(String role, int itemId) {
        return inventory.find(role, itemId).map(InventoryService.Item::quantity).orElse(0L);
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
