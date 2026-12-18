/** 双月卡按到账累计、自然日领钻和到期补信。周期与回执以服务端持久数据为准。 */
package com.funsgamex.mxzg.commerce.monthcard;

import static com.funsgamex.mxzg.commerce.monthcard.MonthCardRules.DIAMOND_ID;
import static com.funsgamex.mxzg.commerce.monthcard.MonthCardRules.MAX_WIRE_INTEGER;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static java.nio.charset.StandardCharsets.UTF_8;
import static java.time.temporal.ChronoUnit.DAYS;

import com.funsgamex.mxzg.commerce.monthcard.MonthCardRepository.ClaimReceipt;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardRepository.Cycle;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardRepository.CycleKey;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardRules.Card;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.network.GameSocketPresence;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Notice;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@Service
public class MonthCardService {
    private static final Logger LOG = LoggerFactory.getLogger(MonthCardService.class);

    public record CardState(int cardType, long thresholdCredit, long cycleCredit, boolean active, String startsOn,
                            String endsOnExclusive, int durationDays, long dailyDiamonds, int claimedDays,
                            int claimableDays, boolean todayClaimed, long pendingSettlementDays) {}

    public record State(String serverId, String roleId, boolean open, List<CardState> cards,
                        long nextResetAtEpochMillis) {}

    public record Receipt(String requestId, String receiptId, String serverId, String roleId, int cardType,
                          int claimedDaysDelta, Notice rewards, long assetVersion) {}

    /** 仅在有进度或手动领取成功且事务提交后通知刷新。 */
    public record Changed(String roleId) {}

    /** 同笔履约即使同时激活两张卡，也只通知一次。 */
    public record Activated(String roleId) {}

    private final MonthCardRepository repository;
    private final MonthCardRules rules;
    private final RoleRepository roles;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final MailService mail;
    private final GameClock clock;
    private final ObjectMapper mapper;
    private final ApplicationEventPublisher events;
    private final TransactionTemplate settlementTransaction;

    /** 到期投递逐期独立提交，与余额、充值到账和其他期次互不回滚。 */
    public MonthCardService(MonthCardRepository repository, MonthCardRules rules, RoleRepository roles,
                            RewardGrantService grants, RewardFeedbackService feedback, RewardReceiptPayloads payloads,
                            MailService mail, GameClock clock, ObjectMapper mapper, ApplicationEventPublisher events,
                            PlatformTransactionManager manager) {
        this.repository = repository;
        this.rules = rules;
        this.roles = roles;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.mail = mail;
        this.clock = clock;
        this.mapper = mapper;
        this.events = events;
        settlementTransaction = new TransactionTemplate(manager);
        settlementTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        settlementTransaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    /** 发货调用方已持区服角色行锁，金额为 CNY×100；已激活的卡停止累计。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordFulfilledOrder(String serverId, String roleId, String orderId, long rechargeCredit) {
        if (rechargeCredit <= 0) {
            return;
        }
        LocalDate today = clock.localDate();
        long now = clock.millis();
        boolean changed = false;
        boolean activated = false;
        for (var card : rules.cards()) {
            var cycle = repository.lockLatest(serverId, roleId, card.cardType()).orElse(null);
            if (cycle != null && cycle.startsOn() != null && cycle.settledAt() == null && !expired(cycle, today)) {
                continue;
            }
            activated |= applyCredit(serverId, roleId, orderId, rechargeCredit, card, cycle, today, now);
            changed = true;
        }
        if (activated) {
            events.publishEvent(new Activated(roleId));
        }
        if (changed) {
            events.publishEvent(new Changed(roleId));
        }
    }

    /** Lv.1 开放。查询先尝试到期补信，满箱的未领天数继续列在状态中。 */
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public State getStatus(String serverId, String roleId) {
        requireRole(serverId, roleId, false);
        LocalDate today = clock.localDate();
        settleExpired(serverId, roleId, today);
        var cycles = repository.statusCycles(serverId, roleId);
        var cards = rules.cards().stream().map(card -> cardState(card, cycles, today)).toList();
        long nextReset = today.plusDays(1).atStartOfDay(clock.zone()).toInstant().toEpochMilli();
        return new State(serverId, roleId, true, cards, nextReset);
    }

    /** 登录或重连接管提交后重试补信，邮箱及其他补信故障留给下次查询处理。 */
    @EventListener
    public void settleAfterAuthentication(GameSocketPresence.Authenticated event) {
        try {
            settleExpired(event.serverId(), event.roleId(), clock.localDate());
        } catch (RuntimeException failure) {
            try {
                LOG.warn("会话恢复后月卡补信待重试，区服={}，角色={}，原因={}",
                        event.serverId(), event.roleId(), failure.getClass().getSimpleName());
            } catch (RuntimeException ignored) {
                // 日志异常不能中断已建立的会话。
            }
        }
    }

    /** 同角色请求先查冻结回执，再锁最新周期，真正发放及版本更新由通用发奖服务完成。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt claim(String serverId, String roleId, int cardType, String requestId) {
        if (rules.card(cardType) == null || !RewardReceiptPayloads.validId(requestId)) {
            throw rejected("MONTH_CARD_INVALID_REQUEST");
        }
        requireRole(serverId, roleId, true);
        String digest = requestDigest(cardType);
        var previous = repository.findReceipt(serverId, roleId, requestId);
        if (previous.isPresent()) {
            return replay(serverId, roleId, requestId, digest, previous.get());
        }
        var cycle = repository.lockLatest(serverId, roleId, cardType)
                .orElseThrow(() -> rejected("MONTH_CARD_NOT_ACTIVE"));
        LocalDate today = clock.localDate();
        if (!active(cycle, today)) {
            throw rejected("MONTH_CARD_NOT_ACTIVE");
        }
        int claimable = claimableDays(cycle, today);
        if (claimable == 0 || today.equals(cycle.lastClaimOn())) {
            throw rejected("MONTH_CARD_NOTHING_CLAIMABLE");
        }
        return grantClaim(serverId, roleId, requestId, digest, cycle, today, claimable);
    }

    /** 当前卡的只读权益，无补信和写入副作用。未知卡种返回未激活。 */
    public boolean isActive(String serverId, String roleId, int cardType) {
        return isActive(serverId, roleId, cardType, clock.localDate());
    }

    /** 联动玩法与领取记录共用一次读时确定的区服日期，避免跨午夜改变资格。 */
    public boolean isActive(String serverId, String roleId, int cardType, LocalDate serverDate) {
        return rules.card(cardType) != null && repository.hasActiveCard(serverId, roleId, cardType, serverDate);
    }

    /** 当前角色任一卡在区服自然日有效即有权益。 */
    public boolean isAnyActive(String serverId, String roleId) {
        return isAnyActive(serverId, roleId, clock.localDate());
    }

    /** 联动发奖以同一服务端时点计算在线秒数与区服自然日，避免查询跨午夜改变资格。 */
    public boolean isAnyActive(String serverId, String roleId, LocalDate serverDate) {
        return repository.hasActiveCard(serverId, roleId, null, serverDate);
    }

    /** 旧期到期后建立新期，半途改配置只影响新期门槛和之后激活时冻结的日奖。 */
    private boolean applyCredit(String serverId, String roleId, String orderId, long rechargeCredit, Card card,
                             Cycle cycle, LocalDate today, long now) {
        CycleKey key;
        long threshold;
        long currentCredit;
        if (cycle == null || cycle.startsOn() != null) {
            key = new CycleKey(card.cardType(), cycle == null ? 1 : Math.incrementExact(cycle.key().cycleNo()));
            threshold = card.thresholdCredit();
            currentCredit = 0;
            repository.insertCycle(serverId, roleId, key, threshold, now);
        } else {
            key = cycle.key();
            threshold = cycle.thresholdCredit();
            currentCredit = cycle.cycleCredit();
        }
        long credit = currentCredit + Math.min(rechargeCredit, threshold - currentCredit);
        if (credit == threshold) {
            repository.recordCredit(serverId, roleId, key, credit, today, today.plusDays(card.durationDays()),
                    card.durationDays(), card.dailyDiamonds(), orderId, now);
        } else {
            repository.recordCredit(serverId, roleId, key, credit, null, null, 0, 0, null, now);
        }
        return credit == threshold;
    }

    /** 领取奖励只有钻石，冒险点容量未参与发放，回执保存实际到账、原请求及版本。 */
    private Receipt grantClaim(String serverId, String roleId, String requestId, String digest,
                               Cycle cycle, LocalDate today, int days) {
        var now = clock.instant();
        var context = new RewardGrantService.Context(now.getEpochSecond(), 0);
        var actual = grants.grant(roleId, diamonds(cycle, days), context, ThreadLocalRandom.current());
        if (actual.wallet().diamondsAfter() > MAX_WIRE_INTEGER) {
            throw rejected("MONTH_CARD_ASSET_OVERFLOW");
        }
        long revision = roles.revision(roleId);
        String receiptId = UUID.randomUUID().toString();
        var notice = feedback.publish(receiptId, roleId, revision, RewardFeedbackService.Mode.POPUP, actual, requestId);
        long granted = creditedDiamonds(notice);
        String frozen = mapper.writeValueAsString(payloads.freeze(notice));
        var saved = new ClaimReceipt(digest, cycle.key(), today, days, granted, receiptId, revision, frozen,
                now.toEpochMilli());
        repository.recordClaim(serverId, roleId, cycle.key(), cycle.claimedDays() + days, today, now.toEpochMilli());
        repository.insertReceipt(serverId, roleId, requestId, saved);
        events.publishEvent(new Changed(roleId));
        return receipt(serverId, roleId, requestId, saved, notice);
    }

    /** 重放原始奖品反馈并核对冻结身份，重复请求没有发奖和推送副作用。 */
    private Receipt replay(String serverId, String roleId, String requestId, String digest, ClaimReceipt saved) {
        if (!digest.equals(saved.requestDigest())) {
            throw rejected("MONTH_CARD_REQUEST_CONFLICT");
        }
        var frozen = mapper.readValue(saved.rewardsJson(), RewardReceiptPayloads.Frozen.class);
        var notice = payloads.read(frozen.json(), frozen.hash(), Notice.class);
        if (!roleId.equals(notice.roleId()) || !requestId.equals(notice.requestId())
                || !saved.receiptId().equals(notice.receiptId()) || saved.assetVersion() != notice.assetRevision()
                || saved.diamondsGranted() != creditedDiamonds(notice)
                || !digest.equals(requestDigest(saved.key().cardType()))) {
            throw new IllegalStateException("月卡历史回执与索引不一致");
        }
        return receipt(serverId, roleId, requestId, saved, notice);
    }

    private static Receipt receipt(String serverId, String roleId, String requestId, ClaimReceipt saved, Notice notice) {
        return new Receipt(requestId, saved.receiptId(), serverId, roleId, saved.key().cardType(),
                saved.claimedDaysDelta(), notice, saved.assetVersion());
    }

    /** 每期独立处理；只将邮箱满识别为可重试的业务等待，其他故障保持可观测。 */
    private void settleExpired(String serverId, String roleId, LocalDate today) {
        for (var key : repository.expiredUnsettled(serverId, roleId, today)) {
            try {
                settlementTransaction.executeWithoutResult(status -> settleCycle(serverId, roleId, key));
            } catch (ResponseStatusException failure) {
                if (!"MAIL_FULL".equals(failure.getReason())) {
                    throw failure;
                }
                try {
                    LOG.warn("月卡到期补信待重试，区服={}，角色={}，卡种={}，期次={}，原因=MAIL_FULL",
                            serverId, roleId, key.cardType(), key.cycleNo());
                } catch (RuntimeException ignored) {
                    // 日志异常不影响满箱后的状态查询。
                }
            }
        }
    }

    /** 锁角色后复核原期是否仍待结算，邮件与结算记录同时生效。 */
    private void settleCycle(String serverId, String roleId, CycleKey key) {
        requireRole(serverId, roleId, true);
        var cycle = repository.lockCycle(serverId, roleId, key).orElse(null);
        if (cycle == null || cycle.settledAt() != null || !expired(cycle, clock.localDate())) {
            return;
        }
        int days = cycle.durationDays() - cycle.claimedDays();
        String mailId = null;
        if (days > 0) {
            var card = rules.card(key.cardType());
            mailId = mail.deliverTemplateMail(roleId, card.titleLangId(), card.contentLangId(), List.of(),
                    rules.mailText(card.titleLangId()), rules.mailText(card.contentLangId()), diamonds(cycle, days));
        }
        repository.recordSettlement(serverId, roleId, key, mailId, clock.millis());
    }

    /** 最新一期用于当前进度，所有已过期未结算期都计入待补信天数。 */
    private static CardState cardState(Card card, List<Cycle> cycles, LocalDate today) {
        var matching = cycles.stream().filter(cycle -> cycle.key().cardType() == card.cardType()).toList();
        long pending = matching.stream().filter(cycle -> cycle.settledAt() == null && expired(cycle, today))
                .mapToLong(cycle -> cycle.durationDays() - cycle.claimedDays()).sum();
        var latest = matching.isEmpty() ? null : matching.getFirst();
        if (latest == null || latest.settledAt() != null || expired(latest, today)) {
            return new CardState(card.cardType(), card.thresholdCredit(), 0, false, "", "", card.durationDays(),
                    card.dailyDiamonds(), 0, 0, false, pending);
        }
        if (latest.startsOn() == null) {
            return new CardState(card.cardType(), latest.thresholdCredit(), latest.cycleCredit(), false, "", "",
                    card.durationDays(), card.dailyDiamonds(), 0, 0, false, pending);
        }
        boolean active = active(latest, today);
        return new CardState(card.cardType(), latest.thresholdCredit(), latest.cycleCredit(), active,
                latest.startsOn().toString(), latest.endsOnExclusive().toString(), latest.durationDays(),
                latest.dailyDiamonds(), latest.claimedDays(), active ? claimableDays(latest, today) : 0,
                active && today.equals(latest.lastClaimOn()), pending);
    }

    private void requireRole(String serverId, String roleId, boolean lock) {
        if (!repository.roleExists(serverId, roleId, lock)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        }
    }

    private static boolean expired(Cycle cycle, LocalDate today) {
        return cycle.endsOnExclusive() != null && !today.isBefore(cycle.endsOnExclusive());
    }

    private static boolean active(Cycle cycle, LocalDate today) {
        return cycle.startsOn() != null && cycle.settledAt() == null && !today.isBefore(cycle.startsOn())
                && !expired(cycle, today);
    }

    private static int claimableDays(Cycle cycle, LocalDate today) {
        long unlocked = Math.min(cycle.durationDays(), 1 + DAYS.between(cycle.startsOn(), today));
        return Math.toIntExact(Math.max(0, unlocked - cycle.claimedDays()));
    }

    private static List<Reward> diamonds(Cycle cycle, int days) {
        return List.of(new Reward(DIAMOND_ID, Math.multiplyExact(cycle.dailyDiamonds(), days)));
    }

    private static long creditedDiamonds(Notice notice) {
        return notice.items().stream().filter(item -> item.itemId() == DIAMOND_ID)
                .mapToLong(RewardFeedbackService.Item::credited).sum();
    }

    /** 版本化的请求摘要覆盖领取指令的唯一业务参数，角色和请求 ID 由表主键绑定。 */
    private static String requestDigest(int cardType) {
        try {
            byte[] bytes = ("month-card/claim/v1/" + cardType).getBytes(UTF_8);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("缺少月卡领取请求摘要算法", error);
        }
    }
}
