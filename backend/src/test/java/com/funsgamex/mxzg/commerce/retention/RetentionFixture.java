/** H2 和独占 MySQL 福利专项共用真实登录、订单验单和资产读数，所有数据只归当前测试上下文。 */
package com.funsgamex.mxzg.commerce.retention;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.CommerceOrders;
import com.funsgamex.mxzg.commerce.CommerceOrders.OrderData;
import com.funsgamex.mxzg.commerce.PaymentVerifier;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

final class RetentionFixture {
    static final String SERVER = "local-1";
    static final String SIX_YUAN = "recharge_gem_1";
    static final String EIGHTEEN_YUAN = "recharge_gem_2";

    final GameClock clock;
    final JdbcTemplate jdbc;
    final RetentionService retention;
    final CommerceOrders orders;
    final DevelopmentLoginService login;

    private record Proof() implements PaymentVerifier.PaymentProof {}

    RetentionFixture(ApplicationContext app) {
        clock = app.getBean(GameClock.class);
        jdbc = app.getBean(JdbcTemplate.class);
        retention = app.getBean(RetentionService.class);
        orders = app.getBean(CommerceOrders.class);
        login = app.getBean(DevelopmentLoginService.class);
    }

    static String id() {
        return UUID.randomUUID().toString();
    }

    void at(LocalDate date) {
        clock.setEpochSeconds(date.atStartOfDay(clock.zone()).toEpochSecond());
    }

    String player(int level) {
        String role = login.login("retention_" + id().substring(0, 12), SERVER).role().id();
        level(role, level);
        return role;
    }

    void level(String role, int level) {
        assertEquals(1, jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, role));
    }

    RetentionService.State status(String role) {
        return retention.status(SERVER, role);
    }

    OrderData create(String role, String product) {
        String version = orders.catalog(SERVER, role, false).catalogVersion();
        return orders.createOrder(SERVER, role, product, version, id(), false);
    }

    /** 同一订单固定渠道引用和付款时间，允许跨日重放完全相同的验单结果。 */
    OrderData pay(String role, OrderData order) {
        var paid = orders.applyVerifiedPayment(SERVER, role, order.orderId(), (quote, proof) ->
                new PaymentVerifier.VerifiedPayment(quote.orderId(), quote.channelScope(), quote.channelSku(),
                        quote.currency(), quote.priceMinor(), PaymentVerifier.PaymentOutcome.PAID,
                        "retention:" + quote.orderId(), order.createdAt()), new Proof());
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, paid.status());
        return paid;
    }

    long revision(String role) {
        return number("SELECT state_revision FROM game_role WHERE id=?", role);
    }

    long inventory(String role, int itemId) {
        return number("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=?", role, itemId);
    }

    long number(String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }
}
