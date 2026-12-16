/** 领奖只写待办。提交后独立投递，满箱或重启时下次鉴权重试，不重算月卡资格。 */
package com.funsgamex.mxzg.onlinereward;

import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.network.GameSocketPresence;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

@Component
final class OnlineRewardMail {
    private static final Logger LOG = LoggerFactory.getLogger(OnlineRewardMail.class);
    private record Queued(String role) {}
    private final JdbcTemplate jdbc;
    private final RoleRepository roles;
    private final MailService mail;
    private final ApplicationEventPublisher events;
    private final TransactionTemplate delivery;

    OnlineRewardMail(JdbcTemplate jdbc, RoleRepository roles, MailService mail, ApplicationEventPublisher events,
                     PlatformTransactionManager manager) {
        this.jdbc = jdbc;
        this.roles = roles;
        this.mail = mail;
        this.events = events;
        delivery = new TransactionTemplate(manager);
        delivery.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        delivery.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    void enqueue(String role, int diamonds, long now) {
        jdbc.update("INSERT INTO game_online_reward_mail_outbox(role_id,diamonds,created_at) VALUES (?,?,?)",
                role, diamonds, now);
        events.publishEvent(new Queued(role));
    }

    @TransactionalEventListener
    public void committed(Queued event) {
        retry(event.role());
    }

    @EventListener
    public void authenticated(GameSocketPresence.Authenticated event) {
        retry(event.roleId());
    }

    private List<Integer> pending(String role) {
        return jdbc.queryForList("SELECT diamonds FROM game_online_reward_mail_outbox WHERE role_id=? AND mail_id IS NULL",
                Integer.class, role);
    }

    /** 角色锁后复核待办，投递和登记邮件编号原子提交。 */
    void retry(String role) {
        try {
            if (pending(role).isEmpty()) {
                return;
            }
            delivery.executeWithoutResult(tx -> {
                roles.lock(role);
                var amounts = pending(role);
                if (amounts.isEmpty()) {
                    return;
                }
                var id = mail.deliverTemplateMail(role, 990000921, 990000922, List.of(), "在线奖励补发",
                        "您还有未领取的月卡双倍在线奖励，已随信补发，请查收。", List.of(new Reward(900002, amounts.getFirst())));
                jdbc.update("UPDATE game_online_reward_mail_outbox SET mail_id=? WHERE role_id=?", id, role);
            });
        } catch (RuntimeException failure) {
            LOG.warn("在线奖励补信待重试，角色 {}，原因 {}", role, failure.getClass().getSimpleName());
        }
    }
}
