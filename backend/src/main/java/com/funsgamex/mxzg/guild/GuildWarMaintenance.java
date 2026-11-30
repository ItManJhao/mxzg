/**
 * 游戏服公会战定时任务。备战期冻结配对，开战后从持久分钟位置推进三路。
 * 时间与成员资格由各领域事务决定，重启时继续已有对局。
 */
package com.funsgamex.mxzg.guild;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "mxzg.guild-war-maintenance.enabled", matchIfMissing = true)
class GuildWarMaintenance {
    /** 定时任务使用的公会战事务入口。 */
    private final GuildWarService wars;
    /** 开战后推进真实对抗与结算，不持有调度状态。 */
    private final GuildWarBattleService battles;

    /** 注入当前实例公会战匹配和对抗服务。 */
    GuildWarMaintenance(GuildWarService wars, GuildWarBattleService battles) {
        this.wars = wars;
        this.battles = battles;
    }

    /** 及时补跑未提交的匹配，再推进到期对抗分钟。 */
    @Scheduled(fixedDelayString = "${mxzg.guild-war-maintenance.interval-millis:5000}",
            initialDelayString = "${mxzg.guild-war-maintenance.interval-millis:5000}")
    void run() {
        wars.matchCurrentRound();
        battles.runDue();
    }
}
