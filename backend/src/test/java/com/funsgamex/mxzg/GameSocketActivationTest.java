/** 长连接与 GM 启用边界：核对通用默认值、环境变量关闭以及生产装配限制。 */
package com.funsgamex.mxzg;

import com.funsgamex.mxzg.gm.GmService;
import com.funsgamex.mxzg.gm.GmSocketHandler;
import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketConfiguration;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.GameSocketHandler;
import java.io.IOException;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.runner.WebApplicationContextRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.JsonNode;
import static org.junit.jupiter.api.Assertions.*;

class GameSocketActivationTest {
    /** 读取真实通用资源，在没有启用 local 的环境中核对项目默认开关。 */
    @Test void nonProductionFeaturesEnabledByDefault() throws IOException {
        var environment = configuredEnvironment();
        assertEquals(Boolean.TRUE, environment.getProperty("mxzg.gm.enabled", Boolean.class));
        assertEquals(Boolean.TRUE, environment.getProperty("mxzg.main-chapter.idle-claim-enabled", Boolean.class));
        assertEquals(Boolean.TRUE, environment.getProperty("mxzg.idle-activity-bootstrap.enabled", Boolean.class));
    }

    /** 配置默认开启后，三个开关仍可分别用运维环境变量关闭。 */
    @Test void featuresCanBeExplicitlyDisabled() throws IOException {
        var environment = configuredEnvironment();
        environment.setProperty("MXZG_GM_ENABLED", "false");
        environment.setProperty("MXZG_MAIN_CHAPTER_IDLE_CLAIM_ENABLED", "false");
        environment.setProperty("MXZG_IDLE_ACTIVITY_BOOTSTRAP_ENABLED", "false");
        assertEquals(Boolean.FALSE, environment.getProperty("mxzg.gm.enabled", Boolean.class));
        assertEquals(Boolean.FALSE, environment.getProperty("mxzg.main-chapter.idle-claim-enabled", Boolean.class));
        assertEquals(Boolean.FALSE, environment.getProperty("mxzg.idle-activity-bootstrap.enabled", Boolean.class));
    }

    /** 显式关闭时不创建配置和处理器，也不要求额外业务依赖。 */
    @Test void explicitlyDisabled() {
        new WebApplicationContextRunner().withInitializer(context -> context.getEnvironment().setActiveProfiles("local"))
            .withPropertyValues("mxzg.websocket.enabled=false")
            .withUserConfiguration(GameSocketConfiguration.class, GameSocketHandler.class)
            .run(context -> {
                assertNull(context.getStartupFailure());
                assertTrue(context.getBeansOfType(GameSocketHandler.class).isEmpty());
                assertTrue(context.getBeansOfType(GameSocketConfiguration.class).isEmpty());
            });
    }

    /** production与local同时激活且误设开启时，仍不装配本机处理器或GM，不能只依赖隐藏前端入口。 */
    @Test void productionCannotEnableLocalPilot() {
        new WebApplicationContextRunner().withInitializer(context -> context.getEnvironment().setActiveProfiles("local", "production"))
            .withPropertyValues("mxzg.websocket.enabled=true", "mxzg.gm.enabled=true")
            .withUserConfiguration(GameSocketConfiguration.class, GameSocketHandler.class, GmService.class, GmSocketHandler.class)
            .run(context -> {
                assertNull(context.getStartupFailure());
                assertTrue(context.getBeansOfType(GameSocketHandler.class).isEmpty());
                assertTrue(context.getBeansOfType(GameSocketConfiguration.class).isEmpty());
                assertTrue(context.getBeansOfType(GmService.class).isEmpty());
                assertTrue(context.getBeansOfType(GmSocketHandler.class).isEmpty());
            });
    }

    /** 两个处理器登记同一协议时，构造阶段即拒绝启动。 */
    @Test void duplicateProtocolRegistrationFailsFast() {
        String protocol = "example.read";
        var error = assertThrows(IllegalStateException.class,
                () -> new GameSocketHandler(null, null, null, null, null,
                        List.of(handlerFor(protocol), handlerFor(protocol))));
        assertTrue(error.getMessage().contains(protocol));
    }

    /** 业务处理器不能覆盖会话内核已登记的请求。 */
    @Test void registeredHandlerCannotShadowSessionProtocol() {
        for (String protocol : List.of("servers.list", "session.login", "session.authenticate", "session.heartbeat")) {
            var error = assertThrows(IllegalStateException.class,
                    () -> new GameSocketHandler(null, null, null, null, null, List.of(handlerFor(protocol))));
            assertTrue(error.getMessage().contains(protocol));
        }
    }

    private static GameMessageHandler handlerFor(String protocol) {
        return new GameMessageHandler() {
            @Override
            public Set<String> protocols() {
                return Set.of(protocol);
            }

            @Override
            public Object handle(GameSocketContext context, String name, JsonNode body) {
                throw new AssertionError("构造路由表时不应调用处理器");
            }
        };
    }

    /** 加载真实通用 YAML 并隔离本机环境；测试只解析配置。 */
    private static MockEnvironment configuredEnvironment() throws IOException {
        var environment = new MockEnvironment();
        var application = new YamlPropertySourceLoader().load("application", new ClassPathResource("application.yml"));
        for (var source : application) {
            environment.getPropertySources().addLast(source);
        }
        return environment;
    }
}
