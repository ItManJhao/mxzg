/**
 * 浮空岛的绝对日期创场、跨周补结和逐封投递。调度与玩家请求均走此事务代理。
 * 先在角色事务之外维护区服，挑战与结算在同一场次行上互斥，投递另起事务锁待办和角色。
 */
package com.funsgamex.mxzg.floating;

import static com.funsgamex.mxzg.floating.FloatingIslandsSchedule.SHANGHAI;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.floating.FloatingIslandsSettlementRepository.Award;
import com.funsgamex.mxzg.floating.FloatingIslandsSettlementRepository.ClosedSession;
import com.funsgamex.mxzg.floating.FloatingIslandsSettlementRepository.Kind;
import com.funsgamex.mxzg.floating.FloatingIslandsSettlementRepository.PrizeKey;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class FloatingIslandsSettlementService {
    private final FloatingIslandsSettlementRepository repository;
    private final FloatingIslandsRules rules;
    private final RewardReceiptPayloads payloads;
    private final MailService mail;
    private final GameClock clock;

    FloatingIslandsSettlementService(FloatingIslandsSettlementRepository repository, FloatingIslandsRules rules,
                                     RewardReceiptPayloads payloads, MailService mail, GameClock clock) {
        this.repository = repository;
        this.rules = rules;
        this.payloads = payloads;
        this.mail = mail;
        this.clock = clock;
    }

    /** 角色加锁前调用。无待办时不持区服锁，创场和结算前在锁内重读时间与记录。 */
    @Transactional(propagation = Propagation.REQUIRES_NEW, isolation = Isolation.READ_COMMITTED)
    public void settleDue(String serverId) {
        var now = clock.instant().atZone(SHANGHAI);
        if (!repository.hasDue(serverId, through(now))
                && (!open(now) || repository.exists(serverId, now.toLocalDate()))) {
            return;
        }
        repository.lockServer(serverId);
        now = clock.instant().atZone(SHANGHAI);
        for (var session : repository.lockDue(serverId, through(now))) {
            freeze(serverId, session);
            repository.finish(serverId, session.day(), now.toEpochSecond());
        }
        if (open(now) && !repository.exists(serverId, now.toLocalDate())) {
            repository.create(serverId, now.toLocalDate());
        }
    }

    /** 在玩家事务中锁场。单独预创场次，避免持有角色锁后因新区服外键反向请求区服锁。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void lockSession(String serverId, LocalDate day) {
        if (!repository.lockOpen(serverId, day)) {
            throw rejected("FLOATING_NOT_OPEN");
        }
    }

    private boolean open(ZonedDateTime now) {
        return FloatingIslandsSchedule.at(now, rules).stage() == FloatingIslandsSchedule.OPEN;
    }

    /** 22:00 整开始包含当日。只按绝对日期补结，星期、跨周和跨年均不重置。 */
    private LocalDate through(ZonedDateTime now) {
        return now.toLocalTime().isBefore(rules.endTime()) ? now.toLocalDate().minusDays(1) : now.toLocalDate();
    }

    /** 正伤害全员按本服最高达标档落奖。名次奖仅取前五百，501+ 展示档不发信。 */
    private void freeze(String serverId, ClosedSession session) {
        var roles = repository.participants(serverId, session.day());
        var awards = new ArrayList<Award>();
        long threshold = rules.damageThreshold(session.damage());
        var damage = threshold > 0 ? payloads.freeze(rules.damageRewards(session.damage())) : null;
        for (int i = 0; i < roles.size(); i++) {
            int rank = i + 1;
            if (rank <= 500) {
                awards.add(new Award(roles.get(i), Kind.RANK, rank, payloads.freeze(rules.rankRewards(rank))));
            }
            if (damage != null) {
                awards.add(new Award(roles.get(i), Kind.DAMAGE, threshold, damage));
            }
        }
        repository.insertPrizes(serverId, session.day(), awards);
    }

    /** 每轮仅取一批投递键，不在外层事务中持有多个角色或多封信。 */
    List<PrizeKey> pending(String server, int limit) {
        return repository.pending(server, clock.epochSeconds(), limit);
    }

    /** 先锁单封待办，再由邮件服务锁角色。满箱失败时回滚本封，由调度单独延期。 */
    @Transactional(propagation = Propagation.REQUIRES_NEW, isolation = Isolation.READ_COMMITTED)
    void deliver(PrizeKey key) {
        var prize = repository.lockPending(key, clock.epochSeconds());
        if (prize == null) {
            return;
        }
        var rewards = Arrays.asList(payloads.read(prize.json(), prize.hash(), Reward[].class));
        int titleKey = key.kind().titleKey;
        var mailId = mail.deliverTemplateMail(key.role(), titleKey, titleKey + 1, List.of(prize.parameter()),
                prize.title(), prize.body(), rewards);
        repository.delivered(key, mailId);
    }

    /** 上一封的事务已回滚，再按当前时间延后 60 秒。 */
    @Transactional(propagation = Propagation.REQUIRES_NEW, isolation = Isolation.READ_COMMITTED)
    void defer(PrizeKey key) {
        repository.defer(key, clock.epochSeconds());
    }
}
