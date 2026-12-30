/**
 * 时空魔塔单服周榜。请求在角色事务外预建赛季，后台和请求共用封榜逻辑。
 * 区服锁保护周次推进，赛季锁隔离压秒挑战，邮件一封一事务且不反向争用区服锁。
 */
package com.funsgamex.mxzg.timetower;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.timetower.TimeTowerSchedule.SHANGHAI;

import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.timetower.TimeTowerSettlementRepository.Award;
import com.funsgamex.mxzg.timetower.TimeTowerSettlementRepository.Participant;
import com.funsgamex.mxzg.timetower.TimeTowerSettlementRepository.PrizeKey;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TimeTowerSettlementService {
    private final TimeTowerSettlementRepository repository;
    private final TimeTowerRules rules;
    private final RewardReceiptPayloads payloads;
    private final MailService mail;
    private final GameClock clock;

    TimeTowerSettlementService(TimeTowerSettlementRepository repository, TimeTowerRules rules,
                               RewardReceiptPayloads payloads, MailService mail, GameClock clock) {
        this.repository = repository;
        this.rules = rules;
        this.payloads = payloads;
        this.mail = mail;
        this.clock = clock;
    }

    /** 由调度器驱动，无人登录也按永久榜发放当周排名奖。 */
    @Transactional(propagation = Propagation.REQUIRES_NEW, isolation = Isolation.READ_COMMITTED)
    public void settleDue(String server) {
        prepare(server, TimeTowerSchedule.at(clock.instant().atZone(SHANGHAI), rules));
    }

    /** 角色锁外预检，区服锁内重读周历。先冻结漏结周再允许新周参与，防止新进度倒灌。 */
    @Transactional(propagation = Propagation.REQUIRES_NEW, isolation = Isolation.READ_COMMITTED)
    public void prepare(String server, TimeTowerSchedule phase) {
        if (repository.ready(server, phase.week(), through(phase))) {
            return;
        }
        repository.lockServer(server);
        var now = clock.instant().atZone(SHANGHAI);
        var current = TimeTowerSchedule.at(now, rules);
        var through = through(current);
        for (var week : repository.lockDue(server, through)) {
            freeze(server, week, now.toEpochSecond());
        }
        var last = repository.latestWeek(server);
        var next = last == null ? current.week() : last.plusWeeks(1);
        while (!next.isAfter(current.week())) {
            repository.create(server, next);
            if (!next.isAfter(through)) {
                freeze(server, next, now.toEpochSecond());
            }
            next = next.plusWeeks(1);
        }
    }

    /** 取得赛季锁后重读时钟，拒绝排队期间跨过截止秒的旧挑战。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void lockSeason(String server, LocalDate week) {
        if (!repository.lockOpen(server, week)) {
            throw rejected("TIME_TOWER_NOT_OPEN");
        }
        var current = TimeTowerSchedule.at(clock.instant().atZone(SHANGHAI), rules);
        if (current.stage() != TimeTowerSchedule.OPEN || !current.week().equals(week)) {
            throw rejected("TIME_TOWER_NOT_OPEN");
        }
    }

    private static LocalDate through(TimeTowerSchedule phase) {
        return phase.stage() == TimeTowerSchedule.DISPLAY ? phase.week() : phase.week().minusWeeks(1);
    }

    /** 先排永久榜，再过滤千名以外的参与资格。相同档位的附件在本次封榜中只序列化一次。 */
    private void freeze(String server, LocalDate week, long now) {
        long deadline = week.plusDays(6).atTime(rules.closingTime()).atZone(SHANGHAI).toEpochSecond();
        var participants = repository.participants(server, deadline);
        var awards = new ArrayList<Award>();
        var tiers = new HashMap<List<Reward>, RewardReceiptPayloads.Frozen>();
        for (int i = 0; i < participants.size(); i++) {
            var member = participants.get(i);
            int rank = i + 1;
            if (rank > 1000 && !active(member, week, deadline)) {
                continue;
            }
            var frozen = tiers.computeIfAbsent(rules.rankRewards(rank), payloads::freeze);
            awards.add(new Award(member.role(), rank <= 1000 ? "RANK" : "JOIN", rank, frozen));
        }
        repository.insertPrizes(server, week, awards);
        repository.finish(server, week, now);
    }

    /** 补结时按原周截止秒判断活跃。截止后的登录不算，沿用本周最后胜利时的真实登录记录。 */
    private static boolean active(Participant member, LocalDate week, long deadline) {
        if (!week.equals(member.week()) || member.passed() <= 0) {
            return false;
        }
        return recent(member.login(), deadline) || recent(member.winLogin(), deadline);
    }

    private static boolean recent(long login, long deadline) {
        return login > 0 && login >= deadline - 14 * 86400L && login < deadline;
    }

    /** 只取到期键，避免持有跨角色长事务。 */
    List<PrizeKey> pending(String server, int limit) {
        return repository.pending(server, clock.epochSeconds(), limit);
    }

    /** 同一奖单先锁再验摘要，邮件和投递标记原子提交。 */
    @Transactional(propagation = Propagation.REQUIRES_NEW, isolation = Isolation.READ_COMMITTED)
    void deliver(PrizeKey key) {
        var prize = repository.lockPending(key, clock.epochSeconds());
        if (prize == null) {
            return;
        }
        var rewards = Arrays.asList(payloads.read(prize.json(), prize.hash(), Reward[].class));
        var id = mail.deliverTemplateMail(key.role(), rules.titleLangId(), rules.contentLangId(), List.of(),
                prize.title(), prize.body(), rewards);
        repository.delivered(key, id);
    }

    /** 单封失败回滚之后，独立事务延期一分钟。 */
    @Transactional(propagation = Propagation.REQUIRES_NEW, isolation = Isolation.READ_COMMITTED)
    void defer(PrizeKey key) {
        repository.defer(key, clock.epochSeconds());
    }
}
