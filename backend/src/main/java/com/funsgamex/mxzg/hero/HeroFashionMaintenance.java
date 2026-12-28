/** 按到期索引分批刷新离线角色及长连接的形象和战力。在线读写仍严格按业务秒判定。 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.time.GameClock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public final class HeroFashionMaintenance {
    private static final Logger LOG = LoggerFactory.getLogger(HeroFashionMaintenance.class);
    private final HeroFashionRepository repository;
    private final HeroFashionExpiry expiry;
    private final GameClock clock;

    HeroFashionMaintenance(HeroFashionRepository repository, HeroFashionExpiry expiry, GameClock clock) {
        this.repository = repository;
        this.expiry = expiry;
        this.clock = clock;
    }

    /** 其他角色不受单笔失败影响。下一轮会重新从到期索引取回未提交的记录。 */
    @Scheduled(fixedDelayString = "${mxzg.hero-fashion.maintenance-ms:5000}",
            initialDelayString = "${mxzg.hero-fashion.maintenance-ms:5000}")
    public void maintain() {
        for (String role : repository.due(clock.epochSeconds())) {
            try {
                expiry.settleDue(role);
            } catch (RuntimeException failure) {
                LOG.warn("角色 {} 皮肤到期清理失败，将在下一轮重试", role, failure);
            }
        }
    }
}
