/**
 * 日周月礼包与每日首充。角色行锁串行查询及领取；现金入口在交易事务内冻结本期奖励并记录验真付款。
 * 开服日期取挂机维护使用的同一持久字段，周期以 GameClock 区服时区内的自然日计算。
 */
package com.funsgamex.mxzg.commerce.packs;

import static java.time.temporal.ChronoUnit.DAYS;

import com.funsgamex.mxzg.commerce.CommercePackRules;
import com.funsgamex.mxzg.commerce.CommercePackRules.Offer;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Notice;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class CommercePacksService {
    private static final String DAILY = "DAILY";
    private static final List<String> PERIOD_TYPES = List.of(DAILY, "WEEKLY", "MONTHLY");
    private static final int FREE_GIFT_TIER = 0;
    private static final long MAX_WIRE_INTEGER = 9_007_199_254_740_991L;

    public record DailyStatus(String roleId, boolean unlocked, int unlockLevel, String periodKey, int turnIndex,
                              long periodEndsAtMs, String currency, long accruedMinor, boolean completed,
                              boolean hasClaimable, List<DailyTier> tiers) {}

    public record DailyTier(int tierId, long requiredMinor, List<Reward> rewards, boolean claimable, boolean claimed) {}

    public record PacksStatus(String roleId, List<PackPeriod> periods) {}

    public record PackPeriod(String periodType, String periodKey, int turnIndex, long periodEndsAtMs,
                             List<PackOffer> offers, FreeGift freeGift) {}

    public record PackOffer(String productId, int skuId, int sortOrder, int appearLevel, boolean unlocked,
                            long priceMinor, String currency, int limit, int remaining, String discountTag,
                            String bonusMultiplierText, List<Reward> rewards) {}

    public record FreeGift(boolean available, boolean claimed, List<Reward> rewards) {}

    public record DailyReceipt(String receiptId, String roleId, Notice notice, DailyStatus status) {}

    public record FreeReceipt(String receiptId, String roleId, Notice notice, PacksStatus status) {}

    /** 监听者仅在原角色事务提交后发送已冻结的玩法状态。 */
    public record DailyChanged(String serverId, String roleId, DailyStatus status) {}

    public record PacksChanged(String serverId, String roleId, PacksStatus status) {}

    private record Period(String type, LocalDate key, int turnIndex, long startsAtMs, long endsAtMs) {}

    private record ResolvedOffer(Period period, Offer offer) {}

    private record FrozenRewards(List<Reward> rewards) {}

    private final CommercePacksRepository repository;
    private final CommercePackRules rules;
    private final RoleRepository roles;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final GameClock clock;
    private final ApplicationEventPublisher events;
    private final TransactionTemplate transaction;

    CommercePacksService(CommercePacksRepository repository, CommercePackRules rules, RoleRepository roles,
                         RewardGrantService grants, RewardFeedbackService feedback, RewardReceiptPayloads payloads,
                         GameClock clock, ApplicationEventPublisher events, PlatformTransactionManager manager) {
        this.repository = repository;
        this.rules = rules;
        this.roles = roles;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.clock = clock;
        this.events = events;
        transaction = new TransactionTemplate(manager);
        transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    /** 首充档位和账本使用同一个区服自然日；低等级可看到锁定状态。 */
    public DailyStatus dailyStatus(String serverId, String roleId) {
        return transaction.execute(status -> {
            int level = requireRole(serverId, roleId, true);
            LocalDate today = clock.localDate();
            LocalDate opening = requireOpening(serverId, today);
            return dailyStatus(serverId, roleId, level, dailyPeriod(opening, today),
                    repository.claimedTiers(serverId, roleId, today));
        });
    }

    /** 按区服自然日只读判定 020 日礼包是否在售，供黑市使用，不占用或释放角色的购买额度。 */
    @Transactional(readOnly = true)
    public boolean dailyPacksOpen(String serverId, long nowSeconds) {
        LocalDate today = date(Instant.ofEpochSecond(nowSeconds));
        LocalDate opening = openingDate(serverId);
        if (opening == null || today.isBefore(opening)) {
            return false;
        }
        Period period = packPeriod(DAILY, opening, today);
        return !rules.offers(DAILY, period.turnIndex()).isEmpty();
    }

    /** 认证角色可一次读取全部礼包周期，单周期查询仍使用同一份数据。 */
    public PacksStatus packsStatus(String serverId, String roleId, String periodType) {
        List<String> types = requestedTypes(periodType);
        return transaction.execute(status -> {
            int level = requireRole(serverId, roleId, true);
            Instant now = clock.instant();
            LocalDate today = date(now);
            LocalDate opening = requireOpening(serverId, today);
            repository.expire(serverId, roleId, now.toEpochMilli());
            return packsStatus(serverId, roleId, level, opening, today, types,
                    repository.claimedTiers(serverId, roleId, today));
        });
    }

    /** 达标后领取当天档位。历史同请求按原日期和档位重放，跨日新请求不可补领。 */
    public DailyReceipt claimDaily(String serverId, String roleId, int tierId, String periodKey, String requestId) {
        LocalDate requestedDate = requireClaimRequest(periodKey, requestId);
        if (tierId < 1 || tierId > 3) {
            throw rejected("COMMERCE_DAILY_REQUEST_INVALID", "每日首充档位无效");
        }
        return transaction.execute(status -> {
            int level = requireRole(serverId, roleId, true);
            var prior = repository.claim(serverId, roleId, requestId);
            if (prior != null) {
                requireOriginalRequest(prior, requestedDate, tierId);
                var receipt = payloads.read(prior.payload().json(), prior.payload().hash(), DailyReceipt.class);
                requireOriginalReceipt(prior, roleId, receipt.receiptId(), receipt.roleId());
                return receipt;
            }
            Instant now = clock.instant();
            LocalDate today = date(now);
            LocalDate opening = requireOpening(serverId, today);
            requireCurrentDate(requestedDate, today);
            if (level < rules.dailyPurchaseUnlockLevel()) {
                throw rejected("COMMERCE_DAILY_LOCKED", "角色等级尚未达到每日首充开放条件");
            }
            Period period = dailyPeriod(opening, today);
            var claimed = repository.claimedTiers(serverId, roleId, today);
            if (claimed.contains(tierId)) {
                throw rejected("COMMERCE_DAILY_ALREADY_CLAIMED", "该档奖励已经领取");
            }
            var tier = rules.tiers(period.turnIndex()).get(tierId - 1);
            if (repository.accruedMinor(serverId, roleId, today) < tier.requiredMinor()) {
                throw rejected("COMMERCE_DAILY_NOT_QUALIFIED", "当日已核实充值尚未达到该档门槛");
            }
            String receiptId = UUID.randomUUID().toString();
            Notice notice = grant(roleId, receiptId, tier.rewards(), now, requestId);
            var updated = dailyStatus(serverId, roleId, requireRole(serverId, roleId, false), period,
                    withClaimed(claimed, tierId));
            var receipt = new DailyReceipt(receiptId, roleId, notice, updated);
            repository.insertClaim(serverId, roleId, requestId, today, tierId, receiptId, payloads.freeze(receipt));
            events.publishEvent(new DailyChanged(serverId, roleId, updated));
            return receipt;
        });
    }

    /** 每区服自然日每角色只领取一次，独立回执和资产版本不走支付交易。 */
    public FreeReceipt claimFree(String serverId, String roleId, String periodKey, String requestId) {
        LocalDate requestedDate = requireClaimRequest(periodKey, requestId);
        return transaction.execute(status -> {
            requireRole(serverId, roleId, true);
            var prior = repository.claim(serverId, roleId, requestId);
            if (prior != null) {
                requireOriginalRequest(prior, requestedDate, FREE_GIFT_TIER);
                var receipt = payloads.read(prior.payload().json(), prior.payload().hash(), FreeReceipt.class);
                requireOriginalReceipt(prior, roleId, receipt.receiptId(), receipt.roleId());
                return receipt;
            }
            Instant now = clock.instant();
            LocalDate today = date(now);
            LocalDate opening = requireOpening(serverId, today);
            requireCurrentDate(requestedDate, today);
            var claimed = repository.claimedTiers(serverId, roleId, today);
            if (claimed.contains(FREE_GIFT_TIER)) {
                throw rejected("COMMERCE_PACK_FREE_ALREADY_CLAIMED", "每日免费礼盒已经领取");
            }
            String receiptId = UUID.randomUUID().toString();
            Notice notice = grant(roleId, receiptId, rules.freeGiftRewards(), now, requestId);
            var updated = packsStatus(serverId, roleId, requireRole(serverId, roleId, false), opening, today,
                    PERIOD_TYPES, withClaimed(claimed, FREE_GIFT_TIER));
            var receipt = new FreeReceipt(receiptId, roleId, notice, updated);
            repository.insertClaim(serverId, roleId, requestId, today, FREE_GIFT_TIER, receiptId,
                    payloads.freeze(receipt));
            events.publishEvent(new PacksChanged(serverId, roleId, updated));
            return receipt;
        });
    }

    /** 交易已锁角色并插入订单；根据服务器下单时间匹配在售配置和等级，冻结奖励后占用一个额度。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void reserveCash(String serverId, String roleId, String productId, String orderId, long createdAtMs) {
        int level = requireRole(serverId, roleId, false);
        LocalDate today = date(Instant.ofEpochMilli(createdAtMs));
        LocalDate opening = requireOpening(serverId, today);
        var resolved = resolveOffer(productId, opening, today);
        var offer = resolved.offer();
        if (level < offer.appearLevel()) {
            throw rejected("COMMERCE_PACK_LOCKED", "角色等级尚未达到该礼包开放条件");
        }
        var period = resolved.period();
        repository.expire(serverId, roleId, createdAtMs);
        var purchase = repository.purchases(serverId, roleId, period.type(), period.key()).get(productId);
        if (purchase != null) {
            if (purchase.inFlight()) {
                throw rejected("COMMERCE_PACK_ORDER_PENDING", "本期已有该礼包的待付款订单");
            }
            if (purchase.occupied() >= offer.limit()) {
                throw rejected("COMMERCE_PACK_LIMIT_REACHED", "该礼包已达本期限购次数");
            }
        }
        repository.reserve(serverId, roleId, productId, orderId, period.type(), period.key(), period.startsAtMs(),
                period.endsAtMs(), period.turnIndex(), rules.version(),
                payloads.freeze(new FrozenRewards(offer.rewards())));
        publishPacksStatus(serverId, roleId, level);
    }

    /** 验真付款仅允许发生于冻结半开区间内。当前已过期仍可接收原周期内已付款的迟到凭证。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void validatePaymentTime(String serverId, String roleId, String productId, String orderId, long paidAtMs) {
        var reservation = requireReservation(serverId, roleId, productId, orderId);
        if (paidAtMs < reservation.startsAtMs() || paidAtMs >= reservation.endsAtMs()) {
            throw rejected("COMMERCE_PACK_PAYMENT_OUTSIDE_PERIOD", "验真付款时间超出该订单的购买周期");
        }
    }

    /** 已经支付的礼包使用创建订单时的持久冻结奖励，不读取当期货架或改动新周期。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public Notice fulfillCash(String serverId, String roleId, String productId, String orderId, String receiptId) {
        var reservation = requireReservation(serverId, roleId, productId, orderId);
        var frozen = payloads.read(reservation.rewards().json(), reservation.rewards().hash(), FrozenRewards.class);
        Instant now = clock.instant();
        repository.fulfill(serverId, roleId, productId, orderId, now.toEpochMilli());
        return grant(roleId, receiptId, frozen.rewards(), now, null);
    }

    /** 渠道终态失败或取消后对应在途订单释放。历史槽释放也只会刷新当前货架。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void releaseCash(String serverId, String roleId, String productId, String orderId) {
        repository.release(serverId, roleId, productId, orderId);
        publishPacksStatus(serverId, roleId, requireRole(serverId, roleId, false));
    }

    /** 交易发货事务最后记录实际验真付款日。跨日回调只写原历史日，等级不影响记账。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordVerifiedPayment(String serverId, String roleId, long paidAtMs, long paidMinor) {
        if (paidAtMs <= 0 || paidMinor <= 0) {
            throw new IllegalArgumentException("每日首充仅记录有验真到账时间的正现金订单");
        }
        LocalDate paidOn = date(Instant.ofEpochMilli(paidAtMs));
        long previous = repository.accruedMinor(serverId, roleId, paidOn);
        long next = Math.addExact(previous, paidMinor);
        if (next > MAX_WIRE_INTEGER) {
            throw rejected("COMMERCE_ASSET_OVERFLOW", "每日首充累计金额超出可保存范围");
        }
        repository.saveAccrued(serverId, roleId, paidOn, previous, next);

        LocalDate today = clock.localDate();
        LocalDate opening = openingDate(serverId);
        if (opening == null || today.isBefore(opening)) {
            return;
        }
        int level = requireRole(serverId, roleId, false);
        var claimed = repository.claimedTiers(serverId, roleId, today);
        events.publishEvent(new DailyChanged(serverId, roleId,
                dailyStatus(serverId, roleId, level, dailyPeriod(opening, today), claimed)));
        events.publishEvent(new PacksChanged(serverId, roleId,
                packsStatus(serverId, roleId, level, opening, today, PERIOD_TYPES, claimed)));
    }

    private DailyStatus dailyStatus(String serverId, String roleId, int level, Period period, Set<Integer> claimed) {
        int unlockLevel = rules.dailyPurchaseUnlockLevel();
        boolean unlocked = level >= unlockLevel;
        long accruedMinor = repository.accruedMinor(serverId, roleId, period.key());
        var tiers = rules.tiers(period.turnIndex()).stream().map(tier -> {
            boolean alreadyClaimed = claimed.contains(tier.tierId());
            boolean claimable = unlocked && !alreadyClaimed && accruedMinor >= tier.requiredMinor();
            return new DailyTier(tier.tierId(), tier.requiredMinor(), tier.rewards(), claimable, alreadyClaimed);
        }).toList();
        return new DailyStatus(roleId, unlocked, unlockLevel, period.key().toString(), period.turnIndex(),
                period.endsAtMs(), rules.currency(), accruedMinor, tiers.stream().allMatch(DailyTier::claimed),
                tiers.stream().anyMatch(DailyTier::claimable), tiers);
    }

    private PacksStatus packsStatus(String serverId, String roleId, int level, LocalDate opening, LocalDate today,
                                    List<String> types, Set<Integer> claimed) {
        var periods = types.stream().map(type -> {
            Period period = packPeriod(type, opening, today);
            var purchases = repository.purchases(serverId, roleId, type, period.key());
            var offers = rules.offers(type, period.turnIndex()).stream().map(offer -> {
                boolean unlocked = level >= offer.appearLevel();
                var purchase = purchases.get(offer.productId());
                int occupied = purchase == null ? 0 : purchase.occupied();
                int remaining = unlocked ? Math.max(0, offer.limit() - occupied) : 0;
                return new PackOffer(offer.productId(), offer.skuId(), offer.sortOrder(), offer.appearLevel(), unlocked,
                        offer.priceMinor(), offer.currency(), offer.limit(), remaining, offer.discountTag(),
                        offer.bonusMultiplierText(), offer.rewards());
            }).toList();
            boolean freeClaimed = claimed.contains(FREE_GIFT_TIER);
            FreeGift freeGift = DAILY.equals(type) ? new FreeGift(!freeClaimed, freeClaimed, rules.freeGiftRewards())
                    : null;
            return new PackPeriod(type, period.key().toString(), period.turnIndex(), period.endsAtMs(), offers, freeGift);
        }).toList();
        return new PacksStatus(roleId, periods);
    }

    private ResolvedOffer resolveOffer(String productId, LocalDate opening, LocalDate today) {
        for (String type : PERIOD_TYPES) {
            Period period = packPeriod(type, opening, today);
            for (var offer : rules.offers(type, period.turnIndex())) {
                if (offer.productId().equals(productId)) {
                    return new ResolvedOffer(period, offer);
                }
            }
        }
        throw rejected("COMMERCE_PACK_UNAVAILABLE", "该礼包在当前周期未上架");
    }

    private void publishPacksStatus(String serverId, String roleId, int level) {
        LocalDate today = clock.localDate();
        LocalDate opening = openingDate(serverId);
        if (opening != null && !today.isBefore(opening)) {
            var claimed = repository.claimedTiers(serverId, roleId, today);
            events.publishEvent(new PacksChanged(serverId, roleId,
                    packsStatus(serverId, roleId, level, opening, today, PERIOD_TYPES, claimed)));
        }
    }

    private CommercePacksRepository.Reservation requireReservation(String serverId, String roleId, String productId,
                                                                   String orderId) {
        var reservation = repository.lockReservation(serverId, roleId, productId, orderId);
        if (reservation == null) {
            throw new IllegalStateException("现金礼包订单缺少冻结限购及奖励快照");
        }
        return reservation;
    }

    /** 使用同一发奖事务的持久资产版本和实际到账明细，发奖反馈会在提交后派发。 */
    private Notice grant(String roleId, String receiptId, List<Reward> rewards, Instant now, String requestId) {
        var actual = grants.grant(roleId, rewards, new RewardGrantService.Context(now.getEpochSecond(), 0),
                ThreadLocalRandom.current());
        if (actual.wallet().diamondsAfter() > MAX_WIRE_INTEGER) {
            throw rejected("COMMERCE_ASSET_OVERFLOW", "该奖励到账后超出可保存的资产范围");
        }
        return feedback.publish(receiptId, roleId, roles.revision(roleId), RewardFeedbackService.Mode.POPUP,
                actual, requestId);
    }

    private Period dailyPeriod(LocalDate opening, LocalDate today) {
        return period(DAILY, opening, today, 1, rules.dailyPurchaseTurnCount());
    }

    private Period packPeriod(String type, LocalDate opening, LocalDate today) {
        return period(type, opening, today, rules.periodDays(type), rules.turnCount(type));
    }

    /** 自然日编号与奖励轮分开，封顶后仍按开服日推进周期键和截止时间。 */
    private Period period(String type, LocalDate opening, LocalDate today, int days, int maxTurns) {
        long index = DAYS.between(opening, today) / days;
        int turnIndex = (int) Math.min(maxTurns, index + 1);
        LocalDate key = opening.plusDays(index * days);
        return new Period(type, key, turnIndex, startOfDay(key), startOfDay(key.plusDays(days)));
    }

    private long startOfDay(LocalDate value) {
        return value.atStartOfDay(clock.zone()).toInstant().toEpochMilli();
    }

    private LocalDate date(Instant instant) {
        return instant.atZone(clock.zone()).toLocalDate();
    }

    private LocalDate openingDate(String serverId) {
        Long openedAt = repository.openingSeconds(serverId);
        if (openedAt == null) {
            return null;
        }
        if (openedAt < 0) {
            throw new IllegalStateException("区服权威开服秒无效");
        }
        return date(Instant.ofEpochSecond(openedAt));
    }

    private LocalDate requireOpening(String serverId, LocalDate onDate) {
        LocalDate opening = openingDate(serverId);
        if (opening == null || onDate.isBefore(opening)) {
            throw rejected("COMMERCE_PERIOD_NOT_OPEN", "区服周期尚未开放或缺少可信开服时间");
        }
        return opening;
    }

    private int requireRole(String serverId, String roleId, boolean lock) {
        Integer level = repository.roleLevel(serverId, roleId, lock);
        if (level == null || level < 1) {
            throw rejected("COMMERCE_ROLE_UNAVAILABLE", "当前区服角色不可用");
        }
        return level;
    }

    private static List<String> requestedTypes(String periodType) {
        if (periodType == null || periodType.isEmpty()) {
            return PERIOD_TYPES;
        }
        if (!PERIOD_TYPES.contains(periodType)) {
            throw rejected("COMMERCE_PACK_REQUEST_INVALID", "礼包周期类型无效");
        }
        return List.of(periodType);
    }

    private static LocalDate requireClaimRequest(String periodKey, String requestId) {
        if (!RewardReceiptPayloads.validId(requestId) || periodKey == null || periodKey.length() != 10) {
            throw rejected("COMMERCE_CLAIM_REQUEST_INVALID", "领取周期或请求标识无效");
        }
        try {
            return LocalDate.parse(periodKey);
        } catch (DateTimeParseException failure) {
            throw rejected("COMMERCE_CLAIM_REQUEST_INVALID", "领取周期或请求标识无效");
        }
    }

    private static void requireCurrentDate(LocalDate requestedDate, LocalDate today) {
        if (!requestedDate.equals(today)) {
            throw rejected("COMMERCE_CLAIM_PERIOD_STALE", "领取周期已变更，请刷新状态");
        }
    }

    private static void requireOriginalRequest(CommercePacksRepository.Claim prior, LocalDate periodKey, int tierId) {
        if (!prior.periodKey().equals(periodKey) || prior.tierId() != tierId) {
            throw rejected("COMMERCE_CLAIM_REQUEST_CONFLICT", "请求标识已用于其他周期或领取档位");
        }
    }

    private static void requireOriginalReceipt(CommercePacksRepository.Claim prior, String expectedRoleId,
                                               String receiptId, String roleId) {
        if (!prior.receiptId().equals(receiptId) || !expectedRoleId.equals(roleId)) {
            throw new IllegalStateException("每日首充或免费礼盒的历史回执与角色记录不符");
        }
    }

    private static Set<Integer> withClaimed(Set<Integer> claimed, int tierId) {
        var updated = new HashSet<>(claimed);
        updated.add(tierId);
        return updated;
    }

    private static SocketRejectedException rejected(String code, String message) {
        return new SocketRejectedException(code, message, false);
    }
}
