/**
 * 非生产区服的挂机输入自举。Spring 启动时读取已登记区服，持久写入交给活动维护服务。
 * 显式活动维护配置有优先权，已存在的外部配置即使只配置部分区服也关闭自动补齐。
 */
package com.funsgamex.mxzg.campaign;

import com.funsgamex.mxzg.server.ServerCatalog;
import com.funsgamex.mxzg.time.GameClock;
import java.io.IOException;
import java.util.List;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.origin.OriginLookup;
import org.springframework.boot.origin.TextResourceOrigin;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.EnumerablePropertySource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.stereotype.Component;

@Component
@Profile("!production")
@ConditionalOnProperty(name = "mxzg.idle-activity-bootstrap.enabled", havingValue = "true", matchIfMissing = true)
public class IdleActivityBootstrap implements ApplicationRunner {
    private final ServerCatalog servers;
    private final IdleActivityMaintenanceService maintenance;
    private final IdleActivityMaintenanceProperties explicitMaintenance;
    private final GameClock clock;
    private final ConfigurableEnvironment environment;
    private final ResourceLoader resources;

    /** 区服目录构造时已完成个人服登记，启动自举只处理当前实例承载的区服。 */
    public IdleActivityBootstrap(ServerCatalog servers, IdleActivityMaintenanceService maintenance,
                                 IdleActivityMaintenanceProperties explicitMaintenance, GameClock clock,
                                 ConfigurableEnvironment environment, ResourceLoader resources) {
        this.servers = servers;
        this.maintenance = maintenance;
        this.explicitMaintenance = explicitMaintenance;
        this.clock = clock;
        this.environment = environment;
        this.resources = resources;
    }

    /** 启动时一次性补缺。实际使用持久开服秒还是当前自然日零点，由区服锁内决定。 */
    @Override
    public void run(ApplicationArguments arguments) {
        if (explicitMaintenance.enabled() || !explicitMaintenance.servers().isEmpty() || hasExternalOverride()) {
            return;
        }
        long todayStart = clock.localDate().atStartOfDay(clock.zone()).toEpochSecond();
        for (var server : servers.list()) {
            if (server.enabled()) {
                maintenance.bootstrap(server.id(), todayStart);
            }
        }
    }

    /** Spring 会丢弃空 YAML 的属性源，因此也检测启动器直接引用的实际文件。 */
    private boolean hasExternalOverride() {
        for (String key : List.of("spring.config.location", "spring.config.additional-location")) {
            if (containsExternalFile(environment.getProperty(key), null)) {
                return true;
            }
        }
        for (var source : environment.getPropertySources()) {
            if (source instanceof EnumerablePropertySource<?> properties) {
                for (String name : properties.getPropertyNames()) {
                    if (name.equals("spring.config.import") || name.startsWith("spring.config.import[")) {
                        var origin = OriginLookup.getOrigin(source, name);
                        Resource relativeTo = origin instanceof TextResourceOrigin text ? text.getResource() : null;
                        if (containsExternalFile(source.getProperty(name), relativeTo)) {
                            return true;
                        }
                    }
                }
            }
        }
        return false;
    }

    /** 仅识别文件系统的活动覆盖；optional 文件不存在时仍可自举。 */
    private boolean containsExternalFile(Object configured, Resource relativeTo) {
        if (configured == null) {
            return false;
        }
        String locations = environment.resolvePlaceholders(configured.toString());
        for (String entry : locations.split("[,;]")) {
            String location = entry.strip();
            if (location.startsWith("optional:")) {
                location = location.substring("optional:".length());
            }
            if (!location.endsWith("/idle-activity.yml")
                    && !location.equals("file:idle-activity.yml") && !location.equals("idle-activity.yml")) {
                continue;
            }
            var resource = externalResource(location, relativeTo);
            if (resource.isFile() && resource.exists()) {
                return true;
            }
        }
        return false;
    }

    /** 直接文件位置沿用 Spring 解析，YAML 内的相对导入以声明文件为基准。 */
    private Resource externalResource(String location, Resource relativeTo) {
        if (location.contains(":")) {
            return resources.getResource(location);
        }
        if (relativeTo == null) {
            return new FileSystemResource(location);
        }
        try {
            return relativeTo.createRelative(location);
        } catch (IOException error) {
            throw new IllegalStateException("无法识别外部挂机活动配置位置", error);
        }
    }
}
