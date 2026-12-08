/** 挂机启动自举的装配回归，核对生产和显式开关、外部文件优先权及本实例区服范围。 */
package com.funsgamex.mxzg.campaign;

import com.funsgamex.mxzg.server.ServerCatalog;
import com.funsgamex.mxzg.time.GameClock;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.mock.env.MockEnvironment;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class IdleActivityBootstrapTest {
    @TempDir
    private Path temporary;

    /** 显式关闭和 production 两种方式均阻止自举装配。 */
    @Test
    void bootstrapIsAbsentWhenDisabledOrProduction() {
        var runner = new ApplicationContextRunner().withUserConfiguration(IdleActivityBootstrap.class);
        runner.withPropertyValues("mxzg.idle-activity-bootstrap.enabled=false").run(context -> {
            assertNull(context.getStartupFailure());
            assertTrue(context.getBeansOfType(IdleActivityBootstrap.class).isEmpty());
        });
        runner.withInitializer(context -> context.getEnvironment().setActiveProfiles("local", "production"))
                .withPropertyValues("mxzg.idle-activity-bootstrap.enabled=true").run(context -> {
                    assertNull(context.getStartupFailure());
                    assertTrue(context.getBeansOfType(IdleActivityBootstrap.class).isEmpty());
                });
    }

    /** 已选择的外部 YAML 即使文件为空，也可明确保留未配置状态。 */
    @Test
    void existingEmptyExternalOverridePreventsBootstrap() throws Exception {
        var external = Files.createFile(temporary.resolve("idle-activity.yml"));
        var environment = new MockEnvironment().withProperty(
                "spring.config.additional-location", "optional:" + external.toUri());
        var maintenance = mock(IdleActivityMaintenanceService.class);
        var servers = mock(ServerCatalog.class);

        runner(servers, maintenance, environment).run(new DefaultApplicationArguments());

        verifyNoInteractions(maintenance, servers);
    }

    /** 可选文件缺失时，新登记且启用的区服使用上海当日零点，未启用的区服保持原样。 */
    @Test
    void missingOptionalFileAllowsHostedNewServerToBootstrap() {
        var environment = new MockEnvironment().withProperty(
                "spring.config.additional-location", "optional:" + temporary.resolve("idle-activity.yml").toUri());
        var maintenance = mock(IdleActivityMaintenanceService.class);
        var servers = mock(ServerCatalog.class);
        when(servers.list()).thenReturn(List.of(
                new ServerCatalog.Server("dev-new", "lan-personal", "个人开发服", "开发服", true, null),
                new ServerCatalog.Server("disabled", "local", "本机开发区", "停用服", false, null)));

        runner(servers, maintenance, environment).run(new DefaultApplicationArguments());

        verify(maintenance).bootstrap("dev-new", Instant.parse("2026-12-07T16:00:00Z").getEpochSecond());
        verifyNoMoreInteractions(maintenance);
    }

    /** 测试时钟固定在上海与 UTC 日期不同的时段，确认自然日来源。 */
    private static IdleActivityBootstrap runner(ServerCatalog servers, IdleActivityMaintenanceService maintenance,
                                                MockEnvironment environment) {
        var clock = new GameClock("Asia/Shanghai");
        clock.setEpochSeconds(Instant.parse("2026-12-07T18:00:00Z").getEpochSecond());
        return new IdleActivityBootstrap(servers, maintenance,
                new IdleActivityMaintenanceProperties(false, 2000, List.of()), clock, environment,
                new DefaultResourceLoader());
    }
}
