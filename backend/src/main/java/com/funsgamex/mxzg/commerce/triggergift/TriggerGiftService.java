/** 限时触发礼包按权威业务事实生成报价，由既有现金订单冻结、验真及发货。 */
package com.funsgamex.mxzg.commerce.triggergift;

import com.funsgamex.mxzg.commerce.CommerceOrders.Rejected;
import com.funsgamex.mxzg.commerce.triggergift.TriggerGiftRepository.Actor;
import com.funsgamex.mxzg.commerce.triggergift.TriggerGiftRepository.Reservation;
import com.funsgamex.mxzg.commerce.triggergift.TriggerGiftRepository.Shelf;
import com.funsgamex.mxzg.commerce.triggergift.TriggerGiftRules.Rule;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Notice;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardPlanValidator;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.GameplayTriggerFact;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TriggerGiftService {
    private static final long MAX_WIRE_INTEGER = 9_007_199_254_740_991L;

    public record Offer(String offerId, String productId, int skuId, int kind, int tabGroup, int sortOrder,
                        long priceMinor, String currency, int remaining, long triggeredAtMs, long expiresAtMs,
                        List<Reward> rewards) {}

    public record Status(String roleId, boolean unlocked, int unlockLevel, List<Offer> offers) {}

    public record Changed(String roleId, List<String> newlyTriggeredOfferIds, Status status) {}

    private record FrozenRewards(List<Reward> rewards) {}

    private final TriggerGiftRepository repository;
    private final TriggerGiftRules rules;
    private final RoleRepository roles;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final ApplicationEventPublisher events;
    private final GameClock clock;

    TriggerGiftService(TriggerGiftRepository repository, TriggerGiftRules rules, RoleRepository roles,
                       RewardGrantService grants, RewardFeedbackService feedback, RewardReceiptPayloads payloads,
                       RewardPlanValidator validator, ApplicationEventPublisher events, GameClock clock) {
        this.repository = repository;
        this.rules = rules;
        this.roles = roles;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.events = events;
        this.clock = clock;
        rules.rules().forEach(rule -> validator.requireSupported(rule.rewards()));
    }

    /** 同一角色锁下读取当前货架，过期与无余量的报价不再回给客户端。 */
    @Transactional
    public Status status(String serverId, String roleId) {
        var actor = requireActor(serverId, roleId);
        return status(actor, roleId, clock.millis());
    }

    /** 事实与玩法一并提交。重复回执、非触发星级和十档之外的首胜不改货架。 */
    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void onGameplayFact(GameplayTriggerFact fact) {
        var matched = rules.rules().stream().filter(rule -> matches(rule, fact))
                .sorted(Comparator.comparingInt(Rule::threshold)).toList();
        if (matched.isEmpty()) {
            return;
        }
        var actor = repository.lockActor(fact.roleId());
        if (actor == null || actor.level() < rules.unlockLevel()) {
            return;
        }
        long now = clock.millis();
        LocalDate opening = openingDate(actor.serverId(), now);
        var newlyTriggered = new ArrayList<String>();
        boolean changed = false;
        for (var rule : matched) {
            String source = fact.source().name();
            if (repository.knownFact(actor.serverId(), fact.roleId(), rule.productId(), source, fact.sourceEventId())) {
                continue;
            }
            var shelf = repository.lockShelf(actor.serverId(), fact.roleId(), rule.productId());
            if (rule.once() && shelf != null) {
                continue;
            }
            if (!rule.once() && opening == null) {
                continue;
            }
            long candidateExpiry = Math.addExact(now, rule.durationMs());
            int allowance = allowance(actor.serverId(), fact.roleId(), rule, opening, now, candidateExpiry);
            boolean active = shelf != null && shelf.endsAt() > now;
            repository.insertFact(actor.serverId(), fact.roleId(), rule.productId(), source, fact.sourceEventId());
            // 窗内再次触发始终续期，哪怕已到展示／购买上限；各旧订单仍使用自身冻结的期限。
            if (!active && allowance == 0) {
                continue;
            }
            int available = Math.min(allowance, (active ? shelf.available() : 0) + 1);
            String offerId = active ? shelf.offerId() : UUID.randomUUID().toString();
            long generation = active ? shelf.generation() : shelf == null ? 1 : Math.incrementExact(shelf.generation());
            var next = new Shelf(rule.productId(), offerId, generation, active ? shelf.startsAt() : now,
                    candidateExpiry, available, null, 0, 0, rules.version());
            if (shelf == null) {
                repository.insertShelf(actor.serverId(), fact.roleId(), next);
            } else {
                repository.updateShelf(actor.serverId(), fact.roleId(), next);
            }
            if (!active || (shelf.available() == 0 && available > 0)) {
                newlyTriggered.add(offerId);
            }
            changed = true;
        }
        if (changed) {
            publish(actor, fact.roleId(), now, List.copyOf(newlyTriggered));
        }
    }

    /** 订单行已写入，再核验当前世代、冻结可付款期限以及整份奖品。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void reserveCash(String serverId, String roleId, String productId, String offerId, String orderId, long now) {
        var actor = requireActor(serverId, roleId);
        var rule = rules.find(productId);
        if (actor.level() < rules.unlockLevel() || rule == null) {
            throw rejected("COMMERCE_PRODUCT_UNAVAILABLE", "当前角色无法购买该礼包");
        }
        var shelf = repository.lockShelf(serverId, roleId, productId);
        if (shelf == null || !shelf.offerId().equals(offerId) || shelf.endsAt() <= now) {
            throw rejected("COMMERCE_TRIGGER_GIFT_STALE", "限时礼包报价已失效");
        }
        int remaining = remaining(serverId, roleId, rule, shelf, openingDate(serverId, now), now);
        if (remaining == 0) {
            throw rejected("COMMERCE_TRIGGER_GIFT_LIMIT", "限时礼包无可购份额");
        }
        repository.reserve(serverId, roleId, orderId, shelf, rules.version(), now,
                payloads.freeze(new FrozenRewards(rule.rewards())));
        repository.setAvailable(serverId, roleId, shelf, remaining - 1);
        publish(actor, roleId, now, List.of());
    }

    /** 仍处于待验单或付款中的配额按冻结窗口占用。验真后只计入真实付款日。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void validatePaymentTime(String serverId, String roleId, String productId, String orderId, long paidAt) {
        var reservation = requireReservation(serverId, roleId, productId, orderId);
        if (paidAt < reservation.startsAt() || paidAt >= reservation.endsAt()) {
            throw rejected("COMMERCE_TRIGGER_GIFT_PAYMENT_OUTSIDE_WINDOW", "验真付款时间超出礼包购买窗口");
        }
        repository.markPaid(orderId, day(paidAt));
    }

    /** 发货只读历史订单冻结的奖品；旧世代履约不扣当前货架库存。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public Notice fulfillCash(String serverId, String roleId, String productId, String orderId, String receiptId) {
        var actor = requireActor(serverId, roleId);
        var shelf = repository.lockShelf(serverId, roleId, productId);
        var reservation = requireReservation(serverId, roleId, productId, orderId);
        if (shelf == null || reservation.paidOn() == null) {
            throw new IllegalStateException("限时礼包付款记录缺少货架或验真支付日");
        }
        var frozen = payloads.read(reservation.rewards().json(), reservation.rewards().hash(), FrozenRewards.class);
        long now = clock.millis();
        repository.finish(orderId, now);
        repository.countPurchase(serverId, roleId, shelf, reservation.paidOn());
        var actual = grants.grant(roleId, frozen.rewards(), new RewardGrantService.Context(now / 1000, 0),
                ThreadLocalRandom.current());
        if (actual.wallet().diamondsAfter() > MAX_WIRE_INTEGER) {
            throw rejected("COMMERCE_ASSET_OVERFLOW", "该奖励到账后超出可保存的资产范围");
        }
        publish(actor, roleId, now, List.of());
        return feedback.publish(receiptId, roleId, roles.revision(roleId), RewardFeedbackService.Mode.POPUP, actual, null);
    }

    /** 明确取消或失败后解除配额，只把数量退回同一个仍有效的世代。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void releaseCash(String serverId, String roleId, String productId, String orderId) {
        var actor = requireActor(serverId, roleId);
        var shelf = repository.lockShelf(serverId, roleId, productId);
        var reservation = requireReservation(serverId, roleId, productId, orderId);
        repository.finish(orderId, null);
        long now = clock.millis();
        var rule = rules.find(productId);
        if (rule != null && shelf != null && shelf.generation() == reservation.generation()
                && shelf.offerId().equals(reservation.offerId()) && shelf.endsAt() > now) {
            int allowance = allowance(serverId, roleId, rule, openingDate(serverId, now), now, shelf.endsAt());
            repository.setAvailable(serverId, roleId, shelf, Math.min(allowance, shelf.available() + 1));
        }
        publish(actor, roleId, now, List.of());
    }

    private Status status(Actor actor, String roleId, long now) {
        int level = rules.unlockLevel();
        if (actor.level() < level) {
            return new Status(roleId, false, level, List.of());
        }
        String server = actor.serverId();
        LocalDate opening = openingDate(server, now);
        var offers = repository.active(server, roleId, now).stream()
                .map(shelf -> offer(server, roleId, shelf, opening, now)).filter(Objects::nonNull)
                .sorted(Comparator.comparingLong(Offer::expiresAtMs).reversed()
                        .thenComparingInt(Offer::sortOrder).thenComparingInt(Offer::skuId)).toList();
        return new Status(roleId, true, level, offers);
    }

    private Offer offer(String server, String role, Shelf shelf, LocalDate opening, long now) {
        var rule = rules.find(shelf.productId());
        if (rule == null) {
            return null;
        }
        int remaining = remaining(server, role, rule, shelf, opening, now);
        if (remaining == 0) {
            return null;
        }
        return new Offer(shelf.offerId(), rule.productId(), rule.skuId(), rule.kind(), rule.tabGroup(), rule.sortOrder(),
                rule.priceMinor(), rule.currency(), remaining, shelf.startsAt(), shelf.endsAt(), rule.rewards());
    }

    private int remaining(String server, String role, Rule rule, Shelf shelf, LocalDate opening, long now) {
        return Math.min(shelf.available(), allowance(server, role, rule, opening, now, shelf.endsAt()));
    }

    /** 每个可付款自然日都预留额度，跨午夜的未决订单不能与次日新单合起来超买。 */
    private int allowance(String server, String role, Rule rule, LocalDate opening, long now, long expires) {
        if (rule.once()) {
            return 1;
        }
        if (opening == null) {
            return 0;
        }
        LocalDate today = day(now);
        int remaining = rule.showMax(serverDay(opening, today));
        LocalDate last = day(expires - 1);
        for (var date = today; !date.isAfter(last); date = date.plusDays(1)) {
            long used = repository.dailyCommitments(server, role, rule.productId(), date,
                    startOf(date), startOf(date.plusDays(1)));
            remaining = (int) Math.max(0, Math.min(remaining, rule.buyMax(serverDay(opening, date)) - used));
        }
        return remaining;
    }

    private LocalDate openingDate(String server, long now) {
        Long seconds = repository.openedAt(server);
        return seconds == null || seconds <= 0 || seconds > now / 1000
                ? null : Instant.ofEpochSecond(seconds).atZone(clock.zone()).toLocalDate();
    }

    private static int serverDay(LocalDate opening, LocalDate day) {
        return (int) Math.min(4, ChronoUnit.DAYS.between(opening, day) + 1);
    }

    private LocalDate day(long millis) {
        return Instant.ofEpochMilli(millis).atZone(clock.zone()).toLocalDate();
    }

    private long startOf(LocalDate day) {
        return day.atStartOfDay(clock.zone()).toInstant().toEpochMilli();
    }

    private Actor requireActor(String server, String role) {
        var actor = repository.lockActor(role);
        if (actor == null || !actor.serverId().equals(server)) {
            throw rejected("COMMERCE_ROLE_UNAVAILABLE", "当前区服角色不可用");
        }
        return actor;
    }

    private Reservation requireReservation(String server, String role, String product, String order) {
        var reservation = repository.lockReservation(server, role, product, order);
        if (reservation == null) {
            throw new IllegalStateException("限时礼包订单缺少冻结报价");
        }
        return reservation;
    }

    private void publish(Actor actor, String role, long now, List<String> newlyTriggered) {
        events.publishEvent(new Changed(role, newlyTriggered, status(actor, role, now)));
    }

    private static boolean matches(Rule rule, GameplayTriggerFact fact) {
        return switch (fact.source()) {
            case HERO_ACQUIRED -> rule.kind() == TriggerGiftRules.KIND_HERO_STAR && rule.threshold() == 5 && fact.newValue() == 5;
            case HERO_STAR_UP -> rule.kind() == TriggerGiftRules.KIND_HERO_STAR && rule.threshold() >= 6 && rule.threshold() == fact.newValue();
            case ROLE_LEVEL_UP -> rule.kind() == TriggerGiftRules.KIND_ROLE_LEVEL && fact.oldValue() < rule.threshold()
                    && rule.threshold() <= fact.newValue();
            case MAIN_FIRST_WIN -> rule.kind() == TriggerGiftRules.KIND_MAIN_CHAPTER && rule.threshold() == fact.newValue();
        };
    }

    private static Rejected rejected(String code, String message) {
        return new Rejected(code, message);
    }
}
