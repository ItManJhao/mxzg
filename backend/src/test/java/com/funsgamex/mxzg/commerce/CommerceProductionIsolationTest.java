/** 用真实 Spring 配置验证生产环境禁装沙盒验付器与确认协议，包括本机配置被同时激活的情况。 */
package com.funsgamex.mxzg.commerce;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:commerce_production;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
    "spring.datasource.username=sa", "spring.datasource.password=",
    "mxzg.commerce.skin-shop-sandbox-enabled=true",
    "mxzg.commerce.sandbox.enabled=true", "mxzg.websocket.enabled=true", "mxzg.gm.enabled=true",
    "mxzg.main-chapter.challenge-limit=9"
})
@ActiveProfiles({"local", "production"})
class CommerceProductionIsolationTest {
    @Autowired private ApplicationContext context;

    /** 显式误开配置与 GM 都不能注册生产沙盒验付器或确认路由。 */
    @Test
    void productionIgnoresExplicitSandboxEnablement() {
        assertEquals(Boolean.TRUE, context.getEnvironment().getProperty("mxzg.commerce.sandbox.enabled", Boolean.class));
        assertTrue(context.getBeansOfType(SandboxPaymentVerifier.class).isEmpty());
        assertTrue(context.getBeansOfType(SandboxPaymentSocketHandler.class).isEmpty());
        var registered = context.getBeansOfType(GameMessageHandler.class).values().stream()
                .flatMap(handler -> handler.protocols().stream()).toList();
        assertTrue(registered.contains("commerce.order.create"));
        assertFalse(registered.contains("commerce.sandbox.confirm"));
    }

    /** 生产态即使误开两个开关并直接传入沙盒参数，仍不允许创建皮肤订单。 */
    @Test
    void productionCannotCreatePermanentFashionOrders() {
        var orders = context.getBean(CommerceOrders.class);
        var role = context.getBean(RoleRepository.class).create("production_skin");
        var jdbc = context.getBean(JdbcTemplate.class);
        jdbc.update("UPDATE game_role SET role_level=24 WHERE id=?", role.id());
        jdbc.update("UPDATE game_server SET opened_at_seconds=1000000000 WHERE id=?", role.serverId());
        var state = context.getBean(FashionShopService.class).status(role.id());
        assertTrue(state.open());
        assertFalse(state.sandboxEnabled());
        String version = orders.catalog(role.serverId(), role.id(), false).catalogVersion();
        for (boolean sandbox : new boolean[] {true, false}) {
            var error = assertThrows(CommerceOrders.Rejected.class, () -> orders.createOrder(role.serverId(),
                    role.id(), "3303", version, UUID.randomUUID().toString(), sandbox));
            assertEquals(sandbox ? "HERO_FASHION_SHOP_DISABLED" : "COMMERCE_PRODUCT_UNAVAILABLE", error.code());
        }
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM payment_order WHERE role_id=?", Integer.class, role.id()));
    }

    /** 本机 profile 单独存在时，功能配置缺省仍不会装配沙盒。 */
    @Test
    void profileAloneDoesNotEnableSandbox() {
        new ApplicationContextRunner().withInitializer(context -> context.getEnvironment().setActiveProfiles("local"))
                .withUserConfiguration(SandboxPaymentVerifier.class, SandboxPaymentSocketHandler.class)
                .run(local -> {
                    assertNull(local.getStartupFailure());
                    assertTrue(local.getBeansOfType(SandboxPaymentVerifier.class).isEmpty());
                    assertTrue(local.getBeansOfType(SandboxPaymentSocketHandler.class).isEmpty());
                });
    }
}
