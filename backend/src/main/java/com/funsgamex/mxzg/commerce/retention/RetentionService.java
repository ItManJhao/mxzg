/** 福利权威入口。登录与实付使用各自事实，角色首锁保护领取、资产和冻结回执。 */
package com.funsgamex.mxzg.commerce.retention;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules;
import com.funsgamex.mxzg.commerce.retention.RetentionProgress.Track;
import com.funsgamex.mxzg.commerce.retention.RetentionRepository.Actor;
import com.funsgamex.mxzg.commerce.retention.RetentionRepository.Key;
import com.funsgamex.mxzg.commerce.retention.RetentionRepository.Right;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.network.GameSocketPresence;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@Service
public class RetentionService {
    public enum Kind { SEVEN_DAY_LOGIN, MONTHLY_SIGN_IN, RECHARGE_DAYS_LOW, RECHARGE_DAYS_HIGH }
    public enum Slot { PRIMARY, BONUS }

    public record Tier(int tierIndex, List<Reward> rewards, String state, String bonusState) {}
    public record ModuleState(int requiredLevel, String periodKey, int progress, boolean visible, boolean redDot,
                              boolean completed, List<Tier> tiers, Long thresholdMinor, int signedToday,
                              boolean openingMonth) {}
    public record State(String roleId, String serverDate, long revision, long nextResetAtSeconds, long paidMinor,
                        ModuleState sevenDayLogin, ModuleState monthlySignIn,
                        ModuleState rechargeDaysLow, ModuleState rechargeDaysHigh) {}
    public record ClaimReceipt(String requestId, String receiptId, String roleId, long assetRevision,
                               RewardGrantResult actual, State status) {}
    record Changed(State state) {}
    record Awards(List<Reward> items) {}
    private record Sync(State state, List<Right> pending) {}

    private static final Logger LOG = LoggerFactory.getLogger(RetentionService.class);
    private final RetentionRepository repository;
    private final RetentionRules rules;
    private final RetentionStates states;
    private final GameClock clock;
    private final RoleRepository roles;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final MailService mail;
    private final ApplicationEventPublisher events;
    private final TransactionTemplate transaction;

    RetentionService(RetentionRepository repository, RetentionRules rules, GameClock clock, RoleRepository roles,
                     RewardGrantService grants, RewardFeedbackService feedback, RewardReceiptPayloads payloads,
                     MailService mail, ApplicationEventPublisher events, PlatformTransactionManager manager) {
        this.repository = repository;
        this.rules = rules;
        this.states = new RetentionStates(rules, payloads);
        this.clock = clock;
        this.roles = roles;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.mail = mail;
        this.events = events;
        transaction = new TransactionTemplate(manager);
        transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    /** 显式登录、在线跨日首次活动使用同一自然日去重，低等级照常累计。 */
    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void onLogin(HeroPassFact fact) {
        if (fact.kind() == HeroPassRules.Kind.LOGIN) {
            var actor = repository.lock(fact.roleId());
            if (actor != null) {
                var p = repository.load(actor);
                var date = fact.occurredAtSeconds() > 0
                        ? Instant.ofEpochSecond(fact.occurredAtSeconds()).atZone(clock.zone()).toLocalDate()
                        : clock.localDate();
                // 开发服调钟回退不重开历史权利，也不能阻止重新登录。
                if ((p.date == null || !date.isBefore(p.date)) && advance(p, true, date)) {
                    saveAndNotify(p);
                }
            }
        }
    }

    /** 鉴权事务与连接锁释放后再处理旧日补信。 */
    @EventListener
    public void authenticated(GameSocketPresence.Authenticated login) {
        try {
            status(login.serverId(), login.roleId());
        } catch (RuntimeException failure) {
            LOG.warn("福利同步延后，角色 {}，原因 {}", login.roleId(), failure.getClass().getSimpleName());
        }
    }

    /** 跨日先提交待寄权利。每封独立投递，满箱或失败保留后续重试资格。 */
    public State status(String server, String role) {
        var result = transaction.execute(tx -> {
            var actor = requireActor(server, role);
            var p = repository.load(actor);
            var state = advance(p, true, clock.localDate()) ? saveAndNotify(p) : view(p);
            return new Sync(state, repository.pending(actor));
        });
        State current = result.state();
        for (var pending : result.pending()) {
            try {
                current = transaction.execute(tx -> deliver(server, role, pending));
            } catch (RuntimeException failure) {
                LOG.warn("积天补信将在下次同步重试，角色 {}，档位 {}，原因 {}", role, pending.key(),
                        failure.getClass().getSimpleName());
                if (failure instanceof ResponseStatusException error && "MAIL_FULL".equals(error.getReason())) {
                    break;
                }
            }
        }
        return current;
    }

    /** 仅由首次成功履约在原订单事务内调用，金额单位为分。此路径不发送邮件。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordPayment(String server, String role, String currency, long amountMinor, long fulfilledAtMillis) {
        if (amountMinor <= 0) {
            throw new IllegalArgumentException("实付金额必须为正");
        }
        var p = repository.load(requireActor(server, role));
        var paidDate = Instant.ofEpochMilli(fulfilledAtMillis).atZone(clock.zone()).toLocalDate();
        // GM 回拨不得重开已结算日，也不能卡住 PAID。仅在倒拨期间合入角色最近的福利日。
        if (p.date != null && paidDate.isBefore(p.date)) {
            LOG.warn("实付时钟倒拨，角色 {}，履约日 {}，保留福利日 {}", role, paidDate, p.date);
            paidDate = p.date;
        }
        advance(p, false, paidDate);
        p.paidToday = true;
        if ("CNY".equals(currency)) {
            accrue(p, p.low, Kind.RECHARGE_DAYS_LOW, amountMinor);
            accrue(p, p.high, Kind.RECHARGE_DAYS_HIGH, amountMinor);
        }
        saveAndNotify(p);
    }

    private void accrue(RetentionProgress p, Track track, Kind kind, long amount) {
        if (track.accrue(p.date, amount, rules.threshold(kind.name()))) {
            var key = new Key(kind, track.period(), track.days, Slot.PRIMARY);
            var rewards = rules.rewards(kind.name(), track.days, YearMonth.from(p.date), p.opening);
            repository.insert(p, key, payloads.freeze(new Awards(rewards)), true);
        }
    }

    /** 重放先于跨日、轮次和等级判断。成功手领的唯一键、资产、反馈和冻结回执同事务写入。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ClaimReceipt claim(String server, String role, Kind kind, String periodKey, int tierIndex,
                              Slot slot, String requestId) {
        if (!RewardReceiptPayloads.validId(requestId) || kind == null || slot == null || tierIndex < 1
                || periodKey == null || !periodKey.matches("[A-Za-z0-9-]{1,32}")) {
            throw rejected("INVALID_MESSAGE");
        }
        var actor = requireActor(server, role);
        String command = kind + ":" + periodKey + ":" + tierIndex + ":" + slot;
        var previous = repository.request(actor, requestId);
        if (previous != null) {
            if (!command.equals(previous.command())) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            return payloads.read(previous.receipt().json(), previous.receipt().hash(), ClaimReceipt.class);
        }
        if (actor.level() < rules.level(kind.name())) {
            throw rejected("RETENTION_LEVEL_REQUIRED");
        }
        var p = repository.load(actor);
        advance(p, true, clock.localDate());
        var key = new Key(kind, periodKey, tierIndex, slot);
        var module = states.module(p, kind, repository.rights(p));
        if (!module.periodKey().equals(periodKey)) {
            throw rejected("RETENTION_PERIOD_CHANGED");
        }
        if (tierIndex > module.tiers().size() || (slot == Slot.BONUS && kind != Kind.MONTHLY_SIGN_IN)) {
            throw rejected("INVALID_MESSAGE");
        }
        var tier = module.tiers().get(tierIndex - 1);
        String state = slot == Slot.PRIMARY ? tier.state() : tier.bonusState();
        if ("CLAIMED".equals(state) || "MAILED".equals(state)) {
            throw rejected("RETENTION_ALREADY_CLAIMED");
        }
        if (!"CLAIMABLE".equals(state)) {
            throw rejected("RETENTION_NOT_CLAIMABLE");
        }
        if (kind == Kind.RECHARGE_DAYS_LOW || kind == Kind.RECHARGE_DAYS_HIGH) {
            repository.settle(actor, key, null);
        } else {
            repository.insert(p, key, payloads.freeze(new Awards(tier.rewards())), false);
            if (kind == Kind.MONTHLY_SIGN_IN) {
                p.signedDays = tierIndex;
                p.signedToday++;
            }
        }
        var actual = grants.grant(role, tier.rewards(), new RewardGrantService.Context(clock.epochSeconds(), 0),
                ThreadLocalRandom.current());
        long revision = roles.revision(role);
        String receiptId = UUID.randomUUID().toString();
        feedback.publish(receiptId, role, revision, RewardFeedbackService.Mode.POPUP, actual, null);
        var receipt = new ClaimReceipt(requestId, receiptId, role, revision, actual, saveAndNotify(p));
        repository.remember(actor, requestId, command, payloads.freeze(receipt));
        return receipt;
    }

    /** 角色首锁内再次检查待办，邮件记录与权利状态原子提交。 */
    private State deliver(String server, String role, Right pending) {
        var actor = requireActor(server, role);
        var key = pending.key();
        var p = repository.load(actor);
        if (!repository.isPending(actor, key)) {
            return view(p);
        }
        boolean low = key.kind() == Kind.RECHARGE_DAYS_LOW;
        int title = low ? 990000901 : 990000911;
        String label = low ? "积天豪礼" : "积天累充";
        String round = key.period().substring(1);
        var awards = states.awards(pending);
        String mailId = mail.deliverTemplateMail(role, title, title + 1, List.of(round, String.valueOf(key.tier())),
                label, label + "第" + round + "轮第" + key.tier() + "天奖励未领取，请查收。", awards);
        repository.settle(actor, key, mailId);
        return saveAndNotify(p);
    }

    private Actor requireActor(String server, String role) {
        var actor = repository.lock(role);
        if (actor == null || !actor.server().equals(server)) {
            throw rejected("ROLE_UNAVAILABLE");
        }
        return actor;
    }

    /** 角色当天首次操作才推进日历。先把旧权利移出手领集合，再清本日付款和满轮计数。 */
    private boolean advance(RetentionProgress p, boolean online, LocalDate today) {
        var actor = p.actor;
        if (p.date != null && today.isBefore(p.date)) {
            throw rejected("RETENTION_PERIOD_CHANGED");
        }
        if (p.date != null && !today.equals(p.date)) {
            repository.enqueueExpired(actor, today);
        }
        Long openedAt = repository.openedAt(actor.server());
        boolean opening = openedAt != null && openedAt > 0 && YearMonth.from(today).equals(
                YearMonth.from(Instant.ofEpochSecond(openedAt).atZone(clock.zone())));
        return p.refresh(today, online, opening);
    }

    private State view(RetentionProgress p) {
        return states.build(p, repository.rights(p), p.date.plusDays(1).atStartOfDay(clock.zone()).toEpochSecond());
    }

    private State saveAndNotify(RetentionProgress p) {
        p.revision = Math.incrementExact(p.revision);
        repository.save(p);
        var state = view(p);
        events.publishEvent(new Changed(state));
        return state;
    }
}
