/** 首充资格和批量领奖用例。资格随发货提交，同角色领奖按持久请求和档日去重。 */
package com.funsgamex.mxzg.commerce.firstrecharge;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.campaign.MainChapterRules;
import com.funsgamex.mxzg.commerce.firstrecharge.FirstRechargeRepository.ClaimReceipt;
import com.funsgamex.mxzg.commerce.firstrecharge.FirstRechargeRepository.Progress;
import com.funsgamex.mxzg.commerce.firstrecharge.FirstRechargeRepository.QualificationSource;
import com.funsgamex.mxzg.commerce.firstrecharge.FirstRechargeRepository.RoleProgress;
import com.funsgamex.mxzg.commerce.firstrecharge.FirstRechargeRules.Tier;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@Service
public class FirstRechargeService {
    public enum DayStatus { LOCKED, CLAIMABLE, CLAIMED }

    public record DayState(int day, DayStatus status, List<Reward> rewards) {}

    public record TierState(int tierId, long requiredRecharge, boolean qualified, String qualifiedOn,
                            boolean hasClaimable, List<DayState> days) {}

    public record State(String roleId, String serverId, boolean unlocked, boolean completed, long totalRecharge,
                        long nextUnlockAtMs, List<TierState> tiers) {}

    public record Receipt(String requestId, String receiptId, String roleId, String serverId, int tierId,
                          List<Integer> claimedDays, long assetRevision, RewardFeedbackService.Notice rewardNotice) {}

    /** 仅在提交后通知调用方刷新权威状态。 */
    public record Changed(String roleId) {}

    private final FirstRechargeRepository repository;
    private final FirstRechargeRules rules;
    private final RoleRepository roles;
    private final MainChapterRules chapters;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final ObjectMapper mapper;
    private final GameClock clock;
    private final ApplicationEventPublisher events;

    public FirstRechargeService(FirstRechargeRepository repository, FirstRechargeRules rules, RoleRepository roles,
                                MainChapterRules chapters, RewardGrantService grants, RewardFeedbackService feedback,
                                RewardReceiptPayloads payloads, ObjectMapper mapper, GameClock clock,
                                ApplicationEventPublisher events) {
        this.repository = repository;
        this.rules = rules;
        this.roles = roles;
        this.chapters = chapters;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.mapper = mapper;
        this.clock = clock;
        this.events = events;
    }

    /** 仅在订单已入账且持有角色行锁的事务中登记新跨过的档位。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordQualifiedTiers(String serverId, String roleId, String orderId, long before, long after) {
        if (before == after) {
            return;
        }
        var crossed = rules.tiers().stream()
                .filter(tier -> before < tier.requiredRecharge() && after >= tier.requiredRecharge()).toList();
        if (!crossed.isEmpty()) {
            var existing = new HashSet<Integer>();
            repository.progress(serverId, roleId).forEach(row -> existing.add(row.tierId()));
            Instant now = clock.instant();
            LocalDate today = dateOf(now);
            for (var tier : crossed) {
                if (!existing.contains(tier.tierId())) {
                    var progress = new Progress(tier.tierId(), today, orderId, QualificationSource.ORDER_FULFILLMENT);
                    repository.insertProgress(serverId, roleId, progress, now.toEpochMilli());
                }
            }
        }
        events.publishEvent(new Changed(roleId));
    }

    /** 角色锁内补录旧档资格，再生成该区服自然日的权威状态。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public State status(String serverId, String roleId) {
        var role = lockRole(serverId, roleId);
        Instant now = clock.instant();
        LocalDate today = dateOf(now);
        Map<Integer, Progress> qualified = qualifications(serverId, roleId, role.totalRecharge(), now, today);
        var claims = repository.claimedDays(serverId, roleId);
        var tiers = new ArrayList<TierState>(rules.tiers().size());
        boolean unlocked = false;
        boolean completed = true;
        LocalDate nextDate = null;
        for (var tier : rules.tiers()) {
            var progress = qualified.get(tier.tierId());
            var claimed = claims.getOrDefault(tier.tierId(), Set.of());
            boolean levelMet = role.level() >= tier.minLevel();
            unlocked |= levelMet;
            completed &= tier.days().stream().allMatch(day -> claimed.contains(day.day()));
            var days = new ArrayList<DayState>(tier.days().size());
            boolean hasClaimable = false;
            for (var day : tier.days()) {
                DayStatus state = DayStatus.LOCKED;
                if (claimed.contains(day.day())) {
                    state = DayStatus.CLAIMED;
                } else if (progress != null) {
                    LocalDate unlock = unlockDate(progress, day.day());
                    if (unlock.isAfter(today)) {
                        if (nextDate == null || unlock.isBefore(nextDate)) {
                            nextDate = unlock;
                        }
                    } else if (levelMet) {
                        state = DayStatus.CLAIMABLE;
                        hasClaimable = true;
                    }
                }
                days.add(new DayState(day.day(), state, day.rewards()));
            }
            tiers.add(new TierState(tier.tierId(), tier.requiredRecharge(), progress != null,
                    progress == null ? "" : progress.qualifiedOn().toString(), hasClaimable, List.copyOf(days)));
        }
        long nextUnlock = nextDate == null ? 0 : nextDate.atStartOfDay(clock.zone()).toInstant().toEpochMilli();
        return new State(roleId, serverId, unlocked, completed, role.totalRecharge(), nextUnlock, List.copyOf(tiers));
    }

    /** 在同一角色事务合并所有已解锁未领日。重放直接返回持久回执。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt claim(String serverId, String roleId, int tierId, String requestId) {
        Tier tier = rules.tier(tierId);
        if (tier == null || !RewardReceiptPayloads.validId(requestId)) {
            throw rejected("FIRST_RECHARGE_INVALID_REQUEST");
        }
        var role = lockRole(serverId, roleId);
        var saved = repository.findReceipt(serverId, roleId, requestId);
        if (saved.isPresent()) {
            if (saved.get().tierId() != tierId) {
                throw rejected("FIRST_RECHARGE_REQUEST_CONFLICT");
            }
            return replay(saved.get(), serverId, roleId, requestId);
        }
        if (role.level() < tier.minLevel()) {
            throw rejected("FIRST_RECHARGE_LEVEL_LOCKED");
        }

        Instant now = clock.instant();
        LocalDate today = dateOf(now);
        var progress = qualifications(serverId, roleId, role.totalRecharge(), now, today).get(tierId);
        if (progress == null) {
            throw rejected("FIRST_RECHARGE_NOT_QUALIFIED");
        }

        var claimed = repository.claimedDays(serverId, roleId).getOrDefault(tierId, Set.of());
        var claimable = tier.days().stream()
                .filter(day -> !claimed.contains(day.day()) && !unlockDate(progress, day.day()).isAfter(today))
                .toList();
        if (claimable.isEmpty()) {
            throw rejected("FIRST_RECHARGE_NOTHING_CLAIMABLE");
        }

        var combined = new LinkedHashMap<Integer, Long>();
        claimable.forEach(day -> day.rewards().forEach(reward ->
                combined.merge(reward.itemId(), reward.quantity(), Math::addExact)));
        var rewardList = combined.entrySet().stream()
                .map(entry -> new Reward(entry.getKey(), entry.getValue())).toList();
        var context = new RewardGrantService.Context(now.getEpochSecond(), chapters.tavernLimit(repository.maxCleared(roleId)));
        var actual = grants.grant(roleId, rewardList, context, ThreadLocalRandom.current());
        long revision = roles.revision(roleId);
        String receiptId = UUID.randomUUID().toString();
        var notice = feedback.publish(receiptId, roleId, revision, RewardFeedbackService.Mode.POPUP, actual, requestId);
        var days = claimable.stream().map(FirstRechargeRules.Day::day).toList();
        var result = new Receipt(requestId, receiptId, roleId, serverId, tierId, days, revision, notice);
        var frozen = payloads.freeze(result);
        var receipt = new ClaimReceipt(receiptId, tierId, days, revision, mapper.writeValueAsString(frozen), now.toEpochMilli());
        repository.insertReceipt(serverId, roleId, requestId, receipt);
        repository.insertClaims(serverId, roleId, receipt);
        events.publishEvent(new Changed(roleId));
        return result;
    }

    /** 按区服和角色锁定，客户端无法通过其他区服查询或写入。 */
    private RoleProgress lockRole(String serverId, String roleId) {
        return repository.lockRole(serverId, roleId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED"));
    }

    /** 冻结的成功回执包含原始通知，历史重放无需再次登记反馈。 */
    private Receipt replay(ClaimReceipt saved, String serverId, String roleId, String requestId) {
        var frozen = mapper.readValue(saved.rewardPayload(), RewardReceiptPayloads.Frozen.class);
        var receipt = payloads.read(frozen.json(), frozen.hash(), Receipt.class);
        if (!receipt.serverId().equals(serverId) || !receipt.roleId().equals(roleId) || !receipt.requestId().equals(requestId)
                || !receipt.receiptId().equals(saved.receiptId()) || receipt.tierId() != saved.tierId()
                || receipt.assetRevision() != saved.assetRevision() || !receipt.claimedDays().equals(saved.claimedDays())) {
            throw new IllegalStateException("首充历史回执与索引不一致");
        }
        return receipt;
    }

    /** 旧号的达标日期优先使用首笔可证到账，无订单时只在该档首次补录当天。 */
    private Map<Integer, Progress> qualifications(String serverId, String roleId, long total, Instant now, LocalDate today) {
        var qualified = new HashMap<Integer, Progress>();
        repository.progress(serverId, roleId).forEach(row -> qualified.put(row.tierId(), row));
        for (var tier : rules.tiers()) {
            if (total < tier.requiredRecharge() || qualified.containsKey(tier.tierId())) {
                continue;
            }
            var proof = repository.firstCrossingOrder(serverId, roleId, tier.requiredRecharge());
            var progress = proof.map(order -> new Progress(tier.tierId(),
                    dateOf(Instant.ofEpochMilli(order.fulfilledAt())), order.orderId(), QualificationSource.ORDER_BACKFILL))
                    .orElseGet(() -> new Progress(tier.tierId(), today, null, QualificationSource.FALLBACK_TODAY));
            repository.insertProgress(serverId, roleId, progress, now.toEpochMilli());
            qualified.put(tier.tierId(), progress);
        }
        return qualified;
    }

    private LocalDate dateOf(Instant time) {
        return time.atZone(clock.zone()).toLocalDate();
    }

    private static LocalDate unlockDate(Progress progress, int day) {
        return progress.qualifiedOn().plusDays(day - 1L);
    }
}
