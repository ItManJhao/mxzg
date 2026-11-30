/**
 * 公会战结果提交之后，逐封投递已经冻结的胜负邮件。
 * 满信箱或临时失败只延迟对应收件人，不影响本轮参战结果、宝箱或其他公会成员。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.time.GameClock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
@ConditionalOnProperty(name = "mxzg.guild-war-maintenance.enabled", matchIfMissing = true)
class GuildWarRewardMaintenance {
    /** 记录正式投递异常，其实发事务会正常回滚。 */
    private static final Logger LOG = LoggerFactory.getLogger(GuildWarRewardMaintenance.class);
    /** 每轮处理的邮件上限，剩余消息由后续调度继续送达。 */
    private static final int BATCH_SIZE = 50;
    /** 满信箱或暂时性失败延后一整分钟再送达。 */
    private static final int RETRY_SECONDS = 60;
    /** 按角色和原期次处理单封系统邮件。 */
    private final GuildWarRewardService rewards;
    /** 统一活动时间，隔离测试可控制时间和停用定时器。 */
    private final GameClock clock;

    /** 注入与比赛维护共用的游戏时钟和独立领奖事务。 */
    GuildWarRewardMaintenance(GuildWarRewardService rewards, GameClock clock) {
        this.rewards = rewards;
        this.clock = clock;
    }

    /** 重启也会捞取未发邮件；每封同行锁内检查标记并投递一次。 */
    @Scheduled(fixedDelayString = "${mxzg.guild-war-maintenance.interval-millis:5000}",
            initialDelayString = "${mxzg.guild-war-maintenance.interval-millis:5000}")
    void run() {
        long now = clock.epochSeconds();
        for (var key : rewards.pending(now, BATCH_SIZE)) {
            try {
                rewards.deliver(key, now);
            } catch (RuntimeException failure) {
                rewards.delay(key, now + RETRY_SECONDS);
                if (!(failure instanceof ResponseStatusException http) || !"MAIL_FULL".equals(http.getReason())) {
                    LOG.error("公会战期次奖励邮件暂未投递，公会={}，活动日={}",
                        key.side().guildId(), key.side().round().startAt(), failure);
                }
            }
        }
    }
}
