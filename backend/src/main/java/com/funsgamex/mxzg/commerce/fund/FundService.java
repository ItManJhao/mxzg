/** 成长基金与月度基金用例。现金预留、领档和补信都以区服角色及持久权益为准。 */
package com.funsgamex.mxzg.commerce.fund;

import static com.funsgamex.mxzg.commerce.fund.FundRules.COOLDOWN_MS;
import static com.funsgamex.mxzg.commerce.fund.FundRules.GROWTH;
import static com.funsgamex.mxzg.commerce.fund.FundRules.GROWTH_LEVEL;
import static com.funsgamex.mxzg.commerce.fund.FundRules.MONTH_DAYS;
import static com.funsgamex.mxzg.commerce.fund.FundRules.MONTH_LEVEL;
import static com.funsgamex.mxzg.commerce.fund.FundRules.WINDOW_MS;
import static java.time.temporal.ChronoUnit.DAYS;

import com.funsgamex.mxzg.commerce.CommerceCatalog;
import com.funsgamex.mxzg.commerce.fund.FundRepository.Claim;
import com.funsgamex.mxzg.commerce.fund.FundRepository.Cycle;
import com.funsgamex.mxzg.commerce.fund.FundRepository.MonthPurchase;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardService;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.network.GameSocketPresence;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Notice;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.time.LocalDate;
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
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@Service
public class FundService {
    private static final int SUPREME_MONTH_CARD = 2;
    private static final long MAX_WIRE_INTEGER = 9_007_199_254_740_991L;
    private static final Logger LOG = LoggerFactory.getLogger(FundService.class);

    public record State(String serverId, String roleId, long serverTimeMs, long nextTransitionAtMs,
                        GrowthState growth, MonthState month) {}

    public record GrowthState(boolean open, String productId, long priceMinor, boolean purchased,
                              boolean purchasePending, boolean redDot, List<GrowthTier> tiers) {}

    public record GrowthTier(int tierId, int level, List<Reward> rewards, boolean claimed, boolean claimable) {}

    public record MonthState(boolean open, long cycleId, long windowStartsAtMs, long windowEndsAtMs,
                             long settlesAtMs, long cooldownEndsAtMs, boolean purchaseOpen, boolean passActive,
                             boolean redDot, List<MonthProduct> products) {}

    public record MonthProduct(String productId, long priceMinor, boolean purchased, boolean purchasePending,
                               String purchasedOn, long expiresAtMs, int claimedDays, int claimableDays,
                               int pendingSettlementDays, boolean redDot, List<MonthDay> days) {}

    public record MonthDay(int day, List<Reward> rewards) {}

    public record Receipt(String requestId, String receiptId, String serverId, String roleId, String productId,
                          long cycleId, int tierId, int claimedDaysDelta, Notice rewards, long assetVersion,
                          State state) {}

    /** 基金状态变更由监听端在事务提交后推送到当前角色。 */
    public record Changed(String roleId) {}

    private record ClaimPlan(String purchaseOrderId, List<Reward> rewards, int claimedDays, int daysThrough) {}

    private final FundRepository repository;
    private final FundRules rules;
    private final CommerceCatalog catalog;
    private final MonthCardService monthCards;
    private final RoleRepository roles;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final MailService mail;
    private final GameClock clock;
    private final ApplicationEventPublisher events;
    private final TransactionTemplate transaction;

    /** 查询、领取和每档补信独立提交，角色写事务采用一致的行锁和隔离级别。 */
    FundService(FundRepository repository, FundRules rules, CommerceCatalog catalog, MonthCardService monthCards,
                RoleRepository roles, RewardGrantService grants, RewardFeedbackService feedback,
                RewardReceiptPayloads payloads, MailService mail, GameClock clock,
                ApplicationEventPublisher events, PlatformTransactionManager manager) {
        this.repository = repository;
        this.rules = rules;
        this.catalog = catalog;
        this.monthCards = monthCards;
        this.roles = roles;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.mail = mail;
        this.clock = clock;
        this.events = events;
        transaction = new TransactionTemplate(manager);
        transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    /** 现金下单方已锁角色并写入冻结订单。同档同轮或成长终身只能占用一个订单槽。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void reserveCash(String serverId, String roleId, String productId, String orderId) {
        int level = requireRole(serverId, roleId, false);
        if (GROWTH.equals(productId)) {
            requireLevel(level, GROWTH_LEVEL);
            var growth = repository.growth(serverId, roleId);
            if (growth != null) {
                throw rejected(growth.pendingOrderId() != null ? "FUND_ORDER_PENDING" : "FUND_ALREADY_OWNED");
            }
            repository.reserveGrowth(serverId, roleId, orderId);
        } else {
            requireMonthProduct(productId);
            requireLevel(level, MONTH_LEVEL);
            if (!monthCards.isActive(serverId, roleId, SUPREME_MONTH_CARD)) {
                throw rejected("FUND_PASS_REQUIRED");
            }
            long now = clock.millis();
            var cycle = updateCycle(serverId, roleId, now, false);
            if (cycle == null || !cycle.purchaseOpen(now)) {
                throw rejected("FUND_OUTSIDE_WINDOW");
            }
            var purchase = monthPurchase(repository.months(serverId, roleId, cycle.cycleId()), productId);
            if (purchase != null) {
                throw rejected(purchase.pendingOrderId() != null ? "FUND_ORDER_PENDING" : "FUND_ALREADY_OWNED");
            }
            repository.reserveMonth(serverId, roleId, cycle.cycleId(), productId, orderId);
        }
        events.publishEvent(new Changed(roleId));
    }

    /** 仅交易方确认失败或取消后释放对应订单持有的槽，其他终态不得清掉权益。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void releaseCash(String serverId, String roleId, String productId, String orderId) {
        if (GROWTH.equals(productId)) {
            repository.releaseGrowth(serverId, roleId, orderId);
        } else {
            requireMonthProduct(productId);
            repository.releaseMonth(serverId, roleId, productId, orderId);
        }
        events.publishEvent(new Changed(roleId));
    }

    /**
     * 按已付款订单冻结槽发货，不重判窗口或当前至尊月卡。月度 D0 仅在本事务统一发奖。
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public RewardFeedbackService.Notice fulfillCash(String serverId, String roleId, String productId,
                                                    String orderId, String receiptId) {
        var now = clock.instant();
        RewardFeedbackService.Notice notice = null;
        if (GROWTH.equals(productId)) {
            repository.activateGrowth(serverId, roleId, orderId, now.toEpochMilli());
        } else {
            var product = requireMonthProduct(productId);
            var cycle = repository.latestCycle(serverId, roleId);
            if (cycle == null) {
                throw new IllegalStateException("月度基金已付款订单缺少冻结轮次");
            }
            LocalDate today = date(now);
            repository.activateMonth(serverId, roleId, cycle.cycleId(), productId, orderId, today);
            long expiresAt = midnight(today.plusDays(MONTH_DAYS));
            if (cycle.settlesAt() == null || expiresAt > cycle.settlesAt()) {
                repository.extendSettlement(serverId, roleId, cycle.cycleId(), expiresAt);
            }
            var actual = grant(roleId, product.days().getFirst().rewards(), now);
            notice = feedback.publish(receiptId, roleId, roles.revision(roleId), RewardFeedbackService.Mode.POPUP, actual);
        }
        events.publishEvent(new Changed(roleId));
        return notice;
    }

    /** 基金查询首次开启已达 Lv.10 角色的购窗。协议在角色锁释放后另行重试补信。 */
    public State getStatus(String serverId, String roleId) {
        return transaction.execute(status -> {
            int level = requireRole(serverId, roleId, true);
            var now = clock.instant();
            var cycle = level >= MONTH_LEVEL ? updateCycle(serverId, roleId, now.toEpochMilli(), true) : null;
            return state(serverId, roleId, level, now, cycle, 0);
        });
    }

    /** 成长选择一档，月度领取指定轮次解锁的全部日档。同请求重放完整原回执。 */
    public Receipt claim(String serverId, String roleId, String productId, long cycleId, int tierId, String requestId) {
        validateClaim(productId, cycleId, tierId, requestId);
        return transaction.execute(status -> {
            int level = requireRole(serverId, roleId, true);
            var prior = repository.claim(serverId, roleId, requestId);
            if (prior != null) {
                return replay(serverId, roleId, productId, cycleId, tierId, requestId, prior);
            }
            var now = clock.instant();
            var cycle = level >= MONTH_LEVEL ? updateCycle(serverId, roleId, now.toEpochMilli(), false) : null;
            var plan = GROWTH.equals(productId)
                    ? planGrowthClaim(serverId, roleId, level, tierId)
                    : planMonthClaim(serverId, roleId, level, now, cycle, productId, cycleId);
            var actual = grant(roleId, plan.rewards(), now);
            long revision = roles.revision(roleId);
            String receiptId = UUID.randomUUID().toString();
            var notice = feedback.publish(receiptId, roleId, revision, RewardFeedbackService.Mode.POPUP,
                    actual, requestId);
            var result = new Receipt(requestId, receiptId, serverId, roleId, productId, cycleId, tierId,
                    plan.claimedDays(), notice, revision, state(serverId, roleId, level, now, cycle, tierId));
            var persisted = new Claim(productId, cycleId, tierId, receiptId, revision, payloads.freeze(result));
            repository.insertClaim(serverId, roleId, requestId, plan.purchaseOrderId(), persisted,
                    cycleId == 0 ? null : plan.daysThrough());
            events.publishEvent(new Changed(roleId));
            return result;
        });
    }

    /** 鉴权成功后，在请求未持有角色锁时恢复到期补信。失败留给下一次查询或开邮箱。 */
    @EventListener
    public void retryAfterAuthentication(GameSocketPresence.Authenticated event) {
        try {
            retrySettlement(event.serverId(), event.roleId());
        } catch (RuntimeException failure) {
            logSettlement("鉴权后基金补信入口异常", event.serverId(), event.roleId(), failure.getClass().getSimpleName());
        }
    }

    /** 邮箱和基金的入口在角色锁外调用。两档独立投递，满箱后另行提交重试标志。 */
    public void retrySettlement(String serverId, String roleId) {
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("基金补信入口必须在角色事务外调用");
        }
        try {
            settleExpired(serverId, roleId);
        } catch (RuntimeException failure) {
            logSettlement("月度基金到期补信待重试", serverId, roleId, failure.getClass().getSimpleName());
        }
    }

    /** 读取到期候选后分别取得角色数据库锁，邮箱释放容量时可逐档提交。 */
    private void settleExpired(String serverId, String roleId) {
        var cycle = repository.latestCycle(serverId, roleId);
        if (cycle == null || cycle.settlesAt() == null || clock.millis() < cycle.settlesAt()) {
            return;
        }
        var purchases = repository.months(serverId, roleId, cycle.cycleId());
        for (var purchase : purchases) {
            if (purchase.pendingOrderId() != null || purchase.settledAt() != null) {
                continue;
            }
            try {
                transaction.executeWithoutResult(status -> settleMonth(serverId, roleId, cycle.cycleId(),
                        purchase.productId()));
            } catch (ResponseStatusException failure) {
                if (!"MAIL_FULL".equals(failure.getReason())) {
                    throw failure;
                }
                transaction.executeWithoutResult(status -> markPending(serverId, roleId, cycle.cycleId(),
                        purchase.productId()));
            }
        }
    }

    private ClaimPlan planGrowthClaim(String serverId, String roleId, int level, int tierId) {
        requireLevel(level, GROWTH_LEVEL);
        var tier = rules.growthTier(tierId);
        var purchase = repository.growth(serverId, roleId);
        if (purchase == null || purchase.purchaseOrderId() == null) {
            throw rejected("FUND_NOT_ACTIVE");
        }
        if (level < tier.level() || repository.growthClaims(serverId, roleId).contains(tierId)) {
            throw rejected("FUND_NOT_CLAIMABLE");
        }
        return new ClaimPlan(purchase.purchaseOrderId(), tier.rewards(), 0, 0);
    }

    /** 日档推进和实际发奖在同一事务，领取上限是当期 D30，至尊月卡不参与领取校验。 */
    private ClaimPlan planMonthClaim(String serverId, String roleId, int level, Instant now, Cycle cycle,
                                     String productId, long cycleId) {
        requireLevel(level, MONTH_LEVEL);
        if (cycle == null || cycle.cycleId() != cycleId || now.toEpochMilli() >= cycle.endsAt()) {
            throw rejected("FUND_NOT_ACTIVE");
        }
        var purchase = monthPurchase(repository.months(serverId, roleId, cycleId), productId);
        if (purchase == null || purchase.purchasedOn() == null || purchase.settledAt() != null) {
            throw rejected("FUND_NOT_ACTIVE");
        }
        int throughDay = unlockedDays(purchase, date(now));
        if (throughDay <= purchase.claimedDays()) {
            throw rejected("FUND_NOT_CLAIMABLE");
        }
        var rewards = FundRules.monthRewards(rules.monthProduct(productId), purchase.claimedDays() + 1, throughDay);
        repository.claimMonthDays(serverId, roleId, cycleId, productId, throughDay);
        return new ClaimPlan(purchase.purchaseOrderId(), rewards, throughDay - purchase.claimedDays(), throughDay);
    }

    /** 核对请求意图及完整回执归属，缺失或损坏的历史不能再次发奖。 */
    private Receipt replay(String serverId, String roleId, String productId, long cycleId, int tierId,
                           String requestId, Claim prior) {
        if (!productId.equals(prior.productId()) || cycleId != prior.cycleId() || tierId != prior.tierId()) {
            throw rejected("FUND_REQUEST_CONFLICT");
        }
        var result = payloads.read(prior.payload().json(), prior.payload().hash(), Receipt.class);
        if (!serverId.equals(result.serverId()) || !roleId.equals(result.roleId())
                || !requestId.equals(result.requestId()) || !prior.receiptId().equals(result.receiptId())
                || prior.assetVersion() != result.assetVersion() || !productId.equals(result.productId())
                || cycleId != result.cycleId() || tierId != result.tierId()
                || !serverId.equals(result.state().serverId()) || !roleId.equals(result.state().roleId())
                || !roleId.equals(result.rewards().roleId()) || !result.receiptId().equals(result.rewards().receiptId())
                || !requestId.equals(result.rewards().requestId())
                || result.assetVersion() != result.rewards().assetRevision()) {
            throw new IllegalStateException("基金历史回执与持久索引不一致");
        }
        return result;
    }

    /** 截止后旧轮必须完成补信并解除冻结订单后才能起下一轮。长离线按查询日零点重开。 */
    private Cycle updateCycle(String serverId, String roleId, long now, boolean initialize) {
        var cycle = repository.latestCycle(serverId, roleId);
        if (cycle == null) {
            return initialize ? startCycle(serverId, roleId, 1, now) : null;
        }
        if (now < cycle.endsAt()) {
            return cycle;
        }
        var purchases = repository.months(serverId, roleId, cycle.cycleId());
        if (purchases.stream().anyMatch(purchase -> purchase.settledAt() == null)) {
            return cycle;
        }
        // 旧服以原始结束时间加冷却秒数区分长离线，短离线以结束日零点起算冷却。
        long previousEnd = cycle.endsAt();
        long startsAt = now >= previousEnd + COOLDOWN_MS
                ? midnight(date(Instant.ofEpochMilli(now))) : cooldownEnds(cycle);
        return startCycle(serverId, roleId, Math.incrementExact(cycle.cycleId()), startsAt);
    }

    private Cycle startCycle(String serverId, String roleId, long id, long startsAt) {
        var cycle = new Cycle(id, startsAt, startsAt + WINDOW_MS, null);
        repository.insertCycle(serverId, roleId, cycle);
        return cycle;
    }

    /** 重读持锁时的共享截止时间，已到账档的补信不等待另一档的未决付款。 */
    private MonthPurchase settlementTarget(String serverId, String roleId, long cycleId, String productId) {
        requireRole(serverId, roleId, true);
        var latest = repository.latestCycle(serverId, roleId);
        if (latest == null || latest.cycleId() != cycleId || latest.settlesAt() == null
                || clock.millis() < latest.settlesAt()) {
            return null;
        }
        var purchase = monthPurchase(repository.months(serverId, roleId, cycleId), productId);
        return purchase == null || purchase.pendingOrderId() != null || purchase.settledAt() != null ? null : purchase;
    }

    /** 邮件和结算游标同事务提交，发奖附件仅包含尚未领取的日档。 */
    private void settleMonth(String serverId, String roleId, long cycleId, String productId) {
        var purchase = settlementTarget(serverId, roleId, cycleId, productId);
        if (purchase == null) {
            return;
        }
        String mailId = null;
        if (purchase.claimedDays() < MONTH_DAYS) {
            var product = rules.monthProduct(productId);
            int title = product.titleLangId();
            int body = product.contentLangId();
            mailId = mail.deliverTemplateMail(roleId, title, body, List.of(), rules.mailText(title),
                    rules.mailText(body), FundRules.monthRewards(product, purchase.claimedDays() + 1, MONTH_DAYS));
        }
        repository.settleMonth(serverId, roleId, cycleId, productId, clock.millis(), mailId);
        events.publishEvent(new Changed(roleId));
    }

    /** 原补信事务已回滚，另开事务标记待补；重复读满箱不重复发变更推送。 */
    private void markPending(String serverId, String roleId, long cycleId, String productId) {
        var purchase = settlementTarget(serverId, roleId, cycleId, productId);
        if (purchase != null && !purchase.pendingSettlement()) {
            repository.markPendingSettlement(serverId, roleId, cycleId, productId);
            events.publishEvent(new Changed(roleId));
            logSettlement("月度基金到期补信待重试", serverId, roleId, "MAIL_FULL");
        }
    }

    private State state(String serverId, String roleId, int level, Instant now, Cycle cycle, int claimedTier) {
        var growth = repository.growth(serverId, roleId);
        boolean purchased = growth != null && growth.purchaseOrderId() != null;
        var claimed = repository.growthClaims(serverId, roleId);
        var tiers = rules.growthTiers().stream().map(tier -> {
            boolean taken = claimed.contains(tier.tierId()) || tier.tierId() == claimedTier;
            return new GrowthTier(tier.tierId(), tier.level(), tier.rewards(), taken,
                    purchased && level >= tier.level() && !taken);
        }).toList();
        var growthState = new GrowthState(level >= GROWTH_LEVEL, GROWTH, catalog.priceMinor(GROWTH), purchased,
                growth != null && growth.pendingOrderId() != null, tiers.stream().anyMatch(GrowthTier::claimable), tiers);
        var month = monthState(serverId, roleId, level, now, cycle);
        return new State(serverId, roleId, now.toEpochMilli(), nextTransition(month, now), growthState, month);
    }

    private MonthState monthState(String serverId, String roleId, int level, Instant now, Cycle cycle) {
        boolean open = level >= MONTH_LEVEL;
        boolean pass = open && monthCards.isActive(serverId, roleId, SUPREME_MONTH_CARD);
        var purchases = cycle == null ? List.<MonthPurchase>of() : repository.months(serverId, roleId, cycle.cycleId());
        boolean expired = cycle != null && now.toEpochMilli() >= cycle.endsAt();
        var products = rules.monthProducts().stream()
                .map(product -> monthState(product, monthPurchase(purchases, product.productId()), date(now), expired))
                .toList();
        if (cycle == null) {
            return new MonthState(open, 0, 0, 0, 0, 0, false, pass, false, products);
        }
        long cooldown = now.toEpochMilli() < cycle.windowStartsAt() ? cycle.windowStartsAt()
                : expired ? cooldownEnds(cycle) : 0;
        return new MonthState(open, cycle.cycleId(), cycle.windowStartsAt(), cycle.windowEndsAt(),
                cycle.settlesAt() == null ? 0 : cycle.settlesAt(), cooldown, cycle.purchaseOpen(now.toEpochMilli()), pass,
                products.stream().anyMatch(MonthProduct::redDot), products);
    }

    private MonthProduct monthState(FundRules.MonthProduct product, MonthPurchase purchase, LocalDate today,
                                    boolean expired) {
        var days = product.days().stream().map(day -> new MonthDay(day.day(), day.rewards())).toList();
        long price = catalog.priceMinor(product.productId());
        if (purchase == null || purchase.purchasedOn() == null) {
            return new MonthProduct(product.productId(), price, false, purchase != null, "", 0, 0, 0, 0, false, days);
        }
        int claimed = purchase.claimedDays();
        int claimable = expired || purchase.settledAt() != null ? 0
                : Math.max(0, unlockedDays(purchase, today) - claimed);
        int pending = expired && purchase.settledAt() == null ? MONTH_DAYS - claimed : 0;
        return new MonthProduct(product.productId(), price, true, false, purchase.purchasedOn().toString(),
                midnight(purchase.purchasedOn().plusDays(MONTH_DAYS)), claimed, claimable, pending, claimable > 0, days);
    }

    /** 回包提示下一次购窗、结算或日档状态变化的区服时间，0 表示当前无已知转换点。 */
    private long nextTransition(MonthState month, Instant now) {
        long time = now.toEpochMilli();
        long next = 0;
        for (long candidate : new long[] {month.windowStartsAtMs(), month.windowEndsAtMs(), month.settlesAtMs(),
                month.cooldownEndsAtMs()}) {
            if (candidate > time && (next == 0 || candidate < next)) {
                next = candidate;
            }
        }
        long midnight = midnight(date(now).plusDays(1));
        boolean unsettledDaily = month.products().stream().anyMatch(product -> product.expiresAtMs() > midnight);
        return (month.passActive() || unsettledDaily) && (next == 0 || midnight < next) ? midnight : next;
    }

    private RewardGrantResult grant(String roleId, List<Reward> rewards, Instant now) {
        var actual = grants.grant(roleId, rewards, new RewardGrantService.Context(now.getEpochSecond(), 0),
                ThreadLocalRandom.current());
        if (actual.wallet().diamondsAfter() > MAX_WIRE_INTEGER) {
            throw rejected("FUND_ASSET_OVERFLOW");
        }
        return actual;
    }

    private FundRules.MonthProduct requireMonthProduct(String productId) {
        var product = rules.monthProduct(productId);
        if (product == null) {
            throw rejected("FUND_INVALID_REQUEST");
        }
        return product;
    }

    private int requireRole(String serverId, String roleId, boolean lock) {
        Integer level = repository.roleLevel(serverId, roleId, lock);
        if (level == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        }
        return level;
    }

    private static void requireLevel(int actual, int required) {
        if (actual < required) {
            throw rejected("FUND_LOCKED");
        }
    }

    private void validateClaim(String productId, long cycleId, int tierId, String requestId) {
        if (!RewardReceiptPayloads.validId(requestId)
                || GROWTH.equals(productId) && (cycleId != 0 || rules.growthTier(tierId) == null)
                || !GROWTH.equals(productId) && (rules.monthProduct(productId) == null
                        || cycleId < 1 || cycleId > MAX_WIRE_INTEGER || tierId != 0)) {
            throw rejected("FUND_INVALID_REQUEST");
        }
    }

    private static MonthPurchase monthPurchase(List<MonthPurchase> purchases, String productId) {
        return purchases.stream().filter(purchase -> purchase.productId().equals(productId)).findFirst().orElse(null);
    }

    private static int unlockedDays(MonthPurchase purchase, LocalDate today) {
        return (int) Math.clamp(1 + DAYS.between(purchase.purchasedOn(), today), 0, MONTH_DAYS);
    }

    private LocalDate date(Instant instant) {
        return instant.atZone(clock.zone()).toLocalDate();
    }

    private long midnight(LocalDate date) {
        return date.atStartOfDay(clock.zone()).toInstant().toEpochMilli();
    }

    private long cooldownEnds(Cycle cycle) {
        return midnight(date(Instant.ofEpochMilli(cycle.endsAt()))) + COOLDOWN_MS;
    }

    private static SocketRejectedException rejected(String code) {
        String message = switch (code) {
            case "FUND_LOCKED" -> "当前角色等级未解锁基金";
            case "FUND_PASS_REQUIRED" -> "购买月度基金需要已激活的至尊月卡";
            case "FUND_OUTSIDE_WINDOW" -> "当前月度基金购窗未开放";
            case "FUND_ORDER_PENDING" -> "本档基金已有待处理订单";
            case "FUND_ALREADY_OWNED" -> "本档基金已经购买";
            case "FUND_REQUEST_CONFLICT" -> "该请求标识已绑定其他基金领取操作";
            case "FUND_NOT_ACTIVE" -> "当前基金未激活或已结束";
            case "FUND_NOT_CLAIMABLE" -> "当前没有可领取的基金奖励";
            case "FUND_ASSET_OVERFLOW" -> "基金发奖超出可保存的资产范围";
            default -> "基金请求参数无效";
        };
        return new SocketRejectedException(code, message, false);
    }

    private static void logSettlement(String message, String serverId, String roleId, String reason) {
        try {
            LOG.warn("{}，区服={}，角色={}，原因={}", message, serverId, roleId, reason);
        } catch (RuntimeException ignored) {
            // 日志故障不影响补信状态或角色鉴权。
        }
    }
}
