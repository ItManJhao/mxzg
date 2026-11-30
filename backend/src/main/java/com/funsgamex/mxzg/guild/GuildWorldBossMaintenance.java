/**
 * 世界首领后台结算。定期查找已经越过掠夺截止点的真实轮次，
 * 在各自事务内冻结邮件资格并补发，停机不丢弃未处理的轮次。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.time.GameClock;
import java.util.LinkedHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "mxzg.guild-world-boss-maintenance.enabled", matchIfMissing = true)
class GuildWorldBossMaintenance {
    /** 单独记录结算或投递失败，已经提交的原战斗回执不受影响。 */
    private static final Logger LOG = LoggerFactory.getLogger(GuildWorldBossMaintenance.class);
    /** 每轮最多处理的待结算轮次及待发邮件条数。 */
    private static final int LIMIT = 40;
    /** 只查询业已提交的轮次及邮件资格。 */
    private final GuildWorldBossRepository repository;
    /** 所有实际结算和投递均经其独立事务代理。 */
    private final GuildWorldBossService worldBoss;
    /** 同挑战服务的权威活动时钟。 */
    private final GameClock clock;
    /** 最近扫描的编号，跳过满箱收件人后可继续处理其他邮件。 */
    private String prizeCursor = "";
    /** 每种失败只保留最近一次消息，避免单个待发记录反复刷屏。 */
    private final LinkedHashMap<String, String> failures = new LinkedHashMap<>();

    /** 注入同一活动数据库、结算代理和统一业务时钟。 */
    GuildWorldBossMaintenance(GuildWorldBossRepository repository, GuildWorldBossService worldBoss, GameClock clock) {
        this.repository = repository;
        this.worldBoss = worldBoss;
        this.clock = clock;
    }

    /** 结算关闭掠夺的历史轮次，再为待发角色补齐邮件。 */
    @Scheduled(fixedDelayString = "${mxzg.guild-world-boss-maintenance.interval-millis:2500}",
            initialDelayString = "${mxzg.guild-world-boss-maintenance.interval-millis:2500}")
    void run() {
        for (var key : repository.dueRounds(clock.epochSeconds(), LIMIT)) {
            String scope = key.groupId() + "/" + key.startAt();
            try {
                worldBoss.settleRound(key);
                failures.remove(scope);
            } catch (RuntimeException failure) {
                warnOnce(scope, failure);
            }
        }
        var ids = repository.pendingPrizes(prizeCursor, LIMIT);
        prizeCursor = ids.size() == LIMIT ? ids.getLast() : "";
        for (String id : ids) {
            try {
                worldBoss.deliverPrize(id);
                failures.remove(id);
            } catch (RuntimeException failure) {
                warnOnce(id, failure);
            }
        }
    }

    /** 同编号同原因只记录一次，异常恢复后可独立记录新的问题。 */
    private void warnOnce(String scope, RuntimeException failure) {
        String message = failure.getClass().getName() + failure.getMessage();
        if (!message.equals(failures.put(scope, message))) {
            LOG.warn("世界首领奖励处理尚未完成，记录 {}", scope, failure);
        }
        if (failures.size() > 200) {
            failures.pollFirstEntry();
        }
    }
}
