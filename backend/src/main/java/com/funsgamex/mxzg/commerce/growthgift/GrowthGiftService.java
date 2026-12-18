/** 成长礼包按角色累计充值解锁；至尊月卡日奖独立按区服自然日领取，不参与到期补信。 */
package com.funsgamex.mxzg.commerce.growthgift;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GrowthGiftService {
    static final String INVALID_REQUEST = "GROWTH_GIFT_REQUEST_INVALID";
    private static final int SUPREME_CARD_TYPE = 2;

    public record TierState(int tierId, long needRecharge, long showNeedRecharge, boolean visible,
                            boolean unlocked, boolean purchased, long costDiamonds, List<Reward> rewards) {}

    public record State(String roleId, long totalRecharge, int currentTierId, long nextTierNeedRecharge,
                        boolean supremeCardActive, boolean dailyClaimed, List<Reward> dailyRewards,
                        List<TierState> tiers) {}

    sealed interface Receipt permits BuyReceipt, DailyClaimReceipt {
        String requestId();
        String roleId();
        String receiptId();
        int tierId();
        long assetRevision();
        RewardGrantResult actual();
        State state();
    }

    public record BuyReceipt(String requestId, String roleId, String receiptId, int tierId, long assetRevision,
                             RewardGrantResult actual, State state) implements Receipt {}

    public record DailyClaimReceipt(String requestId, String roleId, String receiptId, int tierId, String claimDate,
                                    long assetRevision, RewardGrantResult actual, State state) implements Receipt {}

    private record Progress(String serverId, long totalRecharge) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final GrowthGiftRules rules;
    private final MonthCardService cards;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final GrowthGiftReceipts receipts;
    private final JdbcTemplate jdbc;
    private final GameClock clock;

    GrowthGiftService(SessionService sessions, RoleRepository roles, GrowthGiftRules rules, MonthCardService cards,
                      RewardGrantService grants, RewardFeedbackService feedback, GrowthGiftReceipts receipts,
                      JdbcTemplate jdbc, GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.rules = rules;
        this.cards = cards;
        this.grants = grants;
        this.feedback = feedback;
        this.receipts = receipts;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** 同一只读快照展示累充进度、全部报价和今日权益，浏览不初始化任何记录。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public State status(String token) {
        String roleId = sessions.requireRole(token);
        return state(roleId, progress(roleId), clock.localDate());
    }

    /** 持锁复核会话后先查原单。永久限购与扣钻、发奖、回执在同一事务提交。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public BuyReceipt buy(String token, String requestId, int tierId) {
        if (tierId < 1 || tierId > 19) {
            throw rejected(INVALID_REQUEST);
        }
        String roleId = lockRole(token, requestId);
        var previous = receipts.replayBuy(roleId, requestId, tierId);
        if (previous != null) {
            return previous;
        }
        var progress = progress(roleId);
        var tier = rules.tier(tierId);
        if (progress.totalRecharge() < tier.needRecharge()) {
            throw rejected("GROWTH_GIFT_RECHARGE_LOW");
        }
        if (jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_growth_gift_purchase WHERE role_id=? AND tier_id=?
                """, Integer.class, roleId, tierId) != 0) {
            throw rejected("GROWTH_GIFT_ALREADY_BOUGHT");
        }
        if (!roles.debitDiamonds(roleId, tier.packCost())) {
            throw rejected("GROWTH_GIFT_COST_INSUFFICIENT");
        }
        var now = clock.zonedDateTime();
        long seconds = now.toEpochSecond();
        var actual = grant(roleId, tier.gemPack(), seconds);
        long revision = roles.revision(roleId);
        String receiptId = publish(roleId, requestId, revision, actual);
        jdbc.update("""
                INSERT INTO game_growth_gift_purchase
                    (role_id, tier_id, request_id, receipt_id, cost_diamonds, asset_revision, purchased_at_seconds)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """, roleId, tierId, requestId, receiptId, tier.packCost(), revision, seconds);
        var receipt = new BuyReceipt(requestId, roleId, receiptId, tierId, revision, actual,
                state(roleId, progress, now.toLocalDate()));
        receipts.save(receipt, seconds);
        return receipt;
    }

    /** 日奖依据领取瞬间的最高累充档。同日升档不补差，跨日重试不重判月卡。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public DailyClaimReceipt dailyClaim(String token, String requestId) {
        String roleId = lockRole(token, requestId);
        var previous = receipts.replayDaily(roleId, requestId);
        if (previous != null) {
            return previous;
        }
        var progress = progress(roleId);
        var now = clock.zonedDateTime();
        LocalDate today = now.toLocalDate();
        if (!cards.isActive(progress.serverId(), roleId, SUPREME_CARD_TYPE, today)) {
            throw rejected("GROWTH_GIFT_SUPREME_CARD_REQUIRED");
        }
        if (claimed(roleId, today)) {
            throw rejected("GROWTH_GIFT_DAILY_CLAIMED");
        }
        var tier = rules.current(progress.totalRecharge());
        long seconds = now.toEpochSecond();
        var actual = grant(roleId, tier.dailyRewards(), seconds);
        long revision = roles.revision(roleId);
        String receiptId = publish(roleId, requestId, revision, actual);
        jdbc.update("""
                INSERT INTO game_growth_gift_daily_claim
                    (role_id, claim_date, tier_id, request_id, receipt_id, asset_revision, claimed_at_seconds)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """, roleId, today.toString(), tier.tierId(), requestId, receiptId, revision, seconds);
        var receipt = new DailyClaimReceipt(requestId, roleId, receiptId, tier.tierId(), today.toString(),
                revision, actual, state(roleId, progress, today));
        receipts.save(receipt, seconds);
        return receipt;
    }

    private String lockRole(String token, String requestId) {
        if (!RewardReceiptPayloads.validId(requestId)) {
            throw rejected(INVALID_REQUEST);
        }
        String roleId = sessions.requireRole(token);
        roles.lock(roleId);
        if (!roleId.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
        return roleId;
    }

    private Progress progress(String roleId) {
        return jdbc.queryForObject("SELECT server_id, total_recharge FROM game_role WHERE id=?",
                (row, index) -> new Progress(row.getString(1), row.getLong(2)), roleId);
    }

    private boolean claimed(String roleId, LocalDate today) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_growth_gift_daily_claim WHERE role_id=? AND claim_date=?
                """, Integer.class, roleId, today.toString()) != 0;
    }

    /** 0 档只提供日奖。更高档即便暂不可见也返回独立的展示与购买条件。 */
    private State state(String roleId, Progress progress, LocalDate today) {
        var purchased = jdbc.queryForList("SELECT tier_id FROM game_growth_gift_purchase WHERE role_id=?",
                Integer.class, roleId);
        long total = progress.totalRecharge();
        var tiers = new ArrayList<TierState>(19);
        for (int id = 1; id <= 19; id++) {
            var tier = rules.tier(id);
            tiers.add(new TierState(id, tier.needRecharge(), tier.showNeedRecharge(),
                    total >= tier.showNeedRecharge(), total >= tier.needRecharge(), purchased.contains(id),
                    tier.packCost(), tier.gemPack()));
        }
        var current = rules.current(total);
        var next = rules.tier(current.tierId() + 1);
        return new State(roleId, total, current.tierId(), next == null ? 0 : next.needRecharge(),
                cards.isActive(progress.serverId(), roleId, SUPREME_CARD_TYPE, today), claimed(roleId, today),
                current.dailyRewards(), List.copyOf(tiers));
    }

    private RewardGrantResult grant(String roleId, List<Reward> rewards, long seconds) {
        return grants.grant(roleId, rewards, new RewardGrantService.Context(seconds, 0), ThreadLocalRandom.current());
    }

    private String publish(String roleId, String requestId, long revision, RewardGrantResult actual) {
        String receiptId = UUID.randomUUID().toString();
        feedback.publish(receiptId, roleId, revision, RewardFeedbackService.Mode.POPUP, actual, requestId);
        return receiptId;
    }
}
