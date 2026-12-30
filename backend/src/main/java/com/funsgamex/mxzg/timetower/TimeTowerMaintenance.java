/** 时空魔塔后台按服补结、逐封投递。失败只影响当前区服或当前邮件，重启沿用数据库待办。 */
package com.funsgamex.mxzg.timetower;

import com.funsgamex.mxzg.server.ServerCatalog;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
final class TimeTowerMaintenance {
    private static final Logger LOG = LoggerFactory.getLogger(TimeTowerMaintenance.class);
    private final TimeTowerSettlementService settlement;
    private final ServerCatalog servers;
    private final boolean enabled;

    TimeTowerMaintenance(TimeTowerSettlementService settlement, ServerCatalog servers,
                         @Value("${mxzg.time-tower-maintenance.enabled:true}") boolean enabled) {
        this.settlement = settlement;
        this.servers = servers;
        this.enabled = enabled;
    }

    /** 不在此处开启事务。后台与懒结共用同一结算代理，满箱不吞掉其余投递。 */
    @Scheduled(fixedDelayString = "${mxzg.time-tower-maintenance.interval-millis:5000}",
            initialDelayString = "${mxzg.time-tower-maintenance.interval-millis:5000}")
    void maintain() {
        if (!enabled) {
            return;
        }
        for (var server : servers.list()) {
            if (server.enabled()) {
                try {
                    settlement.settleDue(server.id());
                } catch (RuntimeException failure) {
                    LOG.error("时空魔塔区服结算未提交，区服={}", server.id(), failure);
                }
                try {
                    deliverPending(server.id());
                } catch (RuntimeException failure) {
                    LOG.error("时空魔塔待办读取失败，区服={}", server.id(), failure);
                }
            }
        }
    }

    /** 每个已启用的本机区服独立扫描，避免一个区服积压或异常导致其他区服漏发。 */
    private void deliverPending(String server) {
        for (var key : settlement.pending(server, 50)) {
            try {
                settlement.deliver(key);
            } catch (RuntimeException failure) {
                if (!(failure instanceof ResponseStatusException http) || !"MAIL_FULL".equals(http.getReason())) {
                    LOG.error("时空魔塔邮件未投递，区服={}，赛季={}，角色={}", key.server(), key.week(), key.role(), failure);
                }
                try {
                    settlement.defer(key);
                } catch (RuntimeException deferred) {
                    LOG.error("时空魔塔邮件延期失败，区服={}，赛季={}，角色={}", key.server(), key.week(), key.role(), deferred);
                }
            }
        }
    }
}
