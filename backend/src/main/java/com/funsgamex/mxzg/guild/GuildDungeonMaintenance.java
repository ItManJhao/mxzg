/**
 * 处理公会副本已结算的击杀及排名邮件。
 * 每个收件人使用独立事务，失败任务保留，避免拖住当天公会挑战。
 */
package com.funsgamex.mxzg.guild;

import java.util.LinkedHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
class GuildDungeonMaintenance {
    /** 记录后台投递失败，已提交的挑战结果由原回执查询。 */
    private static final Logger LOG = LoggerFactory.getLogger(GuildDungeonMaintenance.class);
    /** 每轮读取的最大待投递邮件数。 */
    private static final int PAGE_SIZE = 50;
    /** 只读取已提交的待投递记录。 */
    private final GuildDungeonRepository repository;
    /** 每封邮件经过独立事务代理投递并标记。 */
    private final GuildDungeonService dungeon;
    /** 后续查询从该已扫描编号继续，抵达末尾时清零。 */
    private String cursor = "";
    /** 待发邮件编号及最近异常，避免同一满箱失败每轮刷屏。 */
    private final LinkedHashMap<String, String> failures = new LinkedHashMap<>();

    /** 绑定挑战产生的待发记录及实际投递入口。 */
    GuildDungeonMaintenance(GuildDungeonRepository repository, GuildDungeonService dungeon) {
        this.repository = repository;
        this.dungeon = dungeon;
    }

    /** 分页消费奖励，单封失败只限制自己的这次投递。 */
    @Scheduled(fixedDelayString = "${mxzg.guild-dungeon-maintenance.interval-millis:2000}",
            initialDelayString = "${mxzg.guild-dungeon-maintenance.interval-millis:2000}")
    void deliver() {
        var ids = repository.pendingPrizeIds(cursor, PAGE_SIZE);
        cursor = ids.size() == PAGE_SIZE ? ids.getLast() : "";
        for (String id : ids) {
            try {
                dungeon.deliverPrize(id);
                failures.remove(id);
            } catch (RuntimeException failure) {
                String message = failure.getClass().getName() + failure.getMessage();
                if (!message.equals(failures.put(id, message))) {
                    LOG.warn("公会副本邮件未完成投递：{}", id, failure);
                }
                if (failures.size() > 200) {
                    failures.pollFirstEntry();
                }
            }
        }
    }
}
