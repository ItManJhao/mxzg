/** 七日目标 H2 与独占 MySQL 共用真实登录、付款和领奖入口，仅准备本次新建角色。 */
package com.funsgamex.mxzg.commerce.seventarget;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.CommerceOrders;
import com.funsgamex.mxzg.commerce.CommerceOrders.OrderData;
import com.funsgamex.mxzg.commerce.PaymentVerifier;
import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetService.ClaimReceipt;
import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetService.Kind;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

final class SevenDayTargetFixture {
    static final String SERVER = "local-1";
    static final LocalDate START = LocalDate.of(2031, 2, 12);

    private record Proof() implements PaymentVerifier.PaymentProof {}

    final GameClock clock;
    final JdbcTemplate jdbc;
    final SevenDayTargetService service;
    final SevenDayTargetRules rules;
    private final CommerceOrders orders;
    private final DevelopmentLoginService login;

    SevenDayTargetFixture(ApplicationContext app) {
        clock = app.getBean(GameClock.class);
        jdbc = app.getBean(JdbcTemplate.class);
        service = app.getBean(SevenDayTargetService.class);
        rules = app.getBean(SevenDayTargetRules.class);
        orders = app.getBean(CommerceOrders.class);
        login = app.getBean(DevelopmentLoginService.class);
    }

    static String id() {
        return UUID.randomUUID().toString();
    }

    void open() {
        day(1);
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", start(1), SERVER);
    }

    long start(int day) {
        return START.plusDays(day - 1L).atStartOfDay(clock.zone()).toEpochSecond();
    }

    void day(int day) {
        clock.setEpochSeconds(start(day) + 3600);
    }

    String player(int level) {
        var role = login.login("st_" + id().substring(0, 14), SERVER).role().id();
        jdbc.update("UPDATE game_role SET role_level=?, diamonds=20000 WHERE id=?", level, role);
        return role;
    }

    OrderData order(String role, int product) {
        String version = orders.catalog(SERVER, role, false).catalogVersion();
        return orders.createOrder(SERVER, role, "recharge_gem_" + product, version, id(), false);
    }

    OrderData pay(String role, OrderData order) {
        var result = orders.applyVerifiedPayment(SERVER, role, order.orderId(), (quote, proof) ->
                new PaymentVerifier.VerifiedPayment(quote.orderId(), quote.channelScope(), quote.channelSku(),
                        quote.currency(), quote.priceMinor(), PaymentVerifier.PaymentOutcome.PAID,
                        "st:" + quote.orderId(), order.createdAt()), new Proof());
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, result.status());
        return result;
    }

    SevenDayTargetService.State status(String role) {
        return service.status(SERVER, role);
    }

    ClaimReceipt task(String role, int task, long cost, String request) {
        return service.claim(SERVER, role, (task - 1) / 119 + 1, Kind.TASK, task, cost, rules.version(), request);
    }

    ClaimReceipt box(String role, int box, String request) {
        return service.claim(SERVER, role, 1, Kind.BOX, box, 0, rules.version(), request);
    }

    /** 只为并发/阈值测试预置已领取项，分数仍由服务实时统计。 */
    void received(String role, int first, int last) {
        for (int i = first; i <= last; i++) {
            jdbc.update("""
                    INSERT INTO game_seven_target_task(server_id,role_id,round_id,task_id,progress,claimed)
                    VALUES (?,?,1,?,?,TRUE) ON DUPLICATE KEY UPDATE claimed=TRUE,progress=VALUES(progress)
                    """, SERVER, role, i, rules.task(1, i).target());
        }
    }

    long number(String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }

    long revision(String role) {
        return number("SELECT state_revision FROM game_role WHERE id=?", role);
    }

    long diamonds(String role) {
        return number("SELECT diamonds FROM game_role WHERE id=?", role);
    }

    long inventory(String role, int item) {
        return number("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=?", role, item);
    }
}
