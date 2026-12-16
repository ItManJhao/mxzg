/** 在线奖励按角色串行。冻结首笔成功的结果，月卡资格以本次领取的事务时点为准。 */
package com.funsgamex.mxzg.onlinereward;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardService;
import com.funsgamex.mxzg.hero.HeroCapacityService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class OnlineRewardService {
    public record TierState(int tierId, int incrementSeconds, int requiredSeconds, int rewardItemId, int rewardCount,
                            boolean normalClaimed, boolean doubleEligible, boolean doubleClaimed) {}
    public record State(String roleId, long serverTimeSeconds, long onlineSeconds, boolean completed,
                        boolean hasActiveMonthCard, List<TierState> tiers) {}
    public record ClaimReceipt(String requestId, String roleId, int tierId, int track, long assetRevision,
                               RewardGrantResult actual, boolean bonusMailQueued, State state) {}

    private static final int NORMAL = 1;
    private static final int MONTH_CARD = 2;
    private record Key(int tier, int track) {}
    private record Progress(String role, long now, long seconds, boolean card, Set<Key> claimed) {}
    private final JdbcTemplate jdbc;
    private final SessionService sessions;
    private final RoleRepository roles;
    private final GameClock clock;
    private final OnlineRewardClock online;
    private final OnlineRewardRules rules;
    private final MonthCardService cards;
    private final HeroCapacityService capacity;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final OnlineRewardMail mail;

    OnlineRewardService(JdbcTemplate jdbc, SessionService sessions, RoleRepository roles, GameClock clock,
                        OnlineRewardClock online, OnlineRewardRules rules, MonthCardService cards,
                        HeroCapacityService capacity, RewardGrantService grants, RewardFeedbackService feedback,
                        RewardReceiptPayloads payloads, OnlineRewardMail mail) {
        this.jdbc = jdbc;
        this.sessions = sessions;
        this.roles = roles;
        this.clock = clock;
        this.online = online;
        this.rules = rules;
        this.cards = cards;
        this.capacity = capacity;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.mail = mail;
    }

    /** 绑定已认证角色，其他连接无法替此角色查询或领奖。 */
    public State status(String token, String role) {
        lockOwner(token, role);
        return state(load(role), online.completed(role));
    }

    /** 月卡履约提交后另起事务，关窗角色不再生成推送。 */
    @Transactional(propagation = Propagation.REQUIRES_NEW, isolation = Isolation.READ_COMMITTED)
    public State afterActivation(String role) {
        roles.lock(role);
        return online.completed(role) ? null : state(load(role), false);
    }

    /** 角色锁内先重放，再校验资格。英雄容量、发奖、末档占位及回执与版本同进退。 */
    public ClaimReceipt claim(String token, String role, String request, int tierId, int track) {
        lockOwner(token, role);
        if (!RewardReceiptPayloads.validId(request)) {
            throw rejected("INVALID_MESSAGE");
        }
        var replay = replay(role, request, tierId, track);
        if (replay != null) {
            return replay;
        }
        var tier = rules.tier(tierId);
        if (tier == null || (track != NORMAL && track != MONTH_CARD)
                || (track == MONTH_CARD && !tier.doubleEligible())) {
            throw rejected("INVALID_MESSAGE");
        }
        var progress = load(role);
        var key = new Key(tierId, track);
        if (online.completed(role) || progress.claimed().contains(key)) {
            throw rejected("ONLINE_REWARD_ALREADY_CLAIMED");
        }
        if (track == NORMAL) {
            if (!tier.unlocked(progress.seconds())) {
                throw rejected("ONLINE_REWARD_NOT_READY");
            }
        } else {
            if (!progress.claimed().contains(new Key(tierId, NORMAL))) {
                throw rejected("ONLINE_REWARD_NORMAL_REQUIRED");
            }
            if (!progress.card()) {
                throw rejected("ONLINE_REWARD_CARD_REQUIRED");
            }
        }
        if (tier.grantsHero() && !capacity.hasRoom(role, tier.rewardCount())) {
            throw rejected("ONLINE_REWARD_HERO_FULL");
        }
        record(progress, key, "DIRECT");
        var actual = grants.grant(role, List.of(new Reward(tier.rewardItemId(), tier.rewardCount())),
                new RewardGrantService.Context(progress.now(), 0), ThreadLocalRandom.current());
        boolean complete = track == NORMAL && rules.tiers().stream()
                .allMatch(row -> progress.claimed().contains(new Key(row.tierId(), NORMAL)));
        if (complete) {
            online.complete(role, progress.now());
        }
        boolean queued = complete && progress.card() && reserveRemaining(progress);
        long revision = roles.revision(role);
        feedback.publish(UUID.randomUUID().toString(), role, revision, RewardFeedbackService.Mode.POPUP, actual, request);
        var receipt = new ClaimReceipt(request, role, tierId, track, revision, actual, queued, state(progress, complete));
        var frozen = payloads.freeze(receipt);
        jdbc.update("""
                INSERT INTO game_online_reward_receipt
                    (role_id,request_id,tier_id,track,asset_revision,bonus_mail_queued,rewards_json,rewards_hash,created_at)
                VALUES (?,?,?,?,?,?,?,?,?)
                """, role, request, tierId, track, revision, queued, frozen.json(), frozen.hash(), progress.now());
        return receipt;
    }

    private void lockOwner(String token, String role) {
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
    }

    private Progress load(String role) {
        var at = clock.instant();
        long now = at.getEpochSecond();
        String server = roles.findById(role).orElseThrow().serverId();
        boolean card = cards.isAnyActive(server, role, at.atZone(clock.zone()).toLocalDate());
        var keys = jdbc.query("SELECT tier_id,track FROM game_online_reward_claim WHERE role_id=?",
                (row, i) -> new Key(row.getInt(1), row.getInt(2)), role);
        return new Progress(role, now, online.seconds(role, now), card, new HashSet<>(keys));
    }

    private State state(Progress p, boolean completed) {
        var tiers = rules.tiers().stream().map(tier -> new TierState(tier.tierId(), tier.incrementSeconds(),
                tier.requiredSeconds(), tier.rewardItemId(), tier.rewardCount(),
                p.claimed().contains(new Key(tier.tierId(), NORMAL)), tier.doubleEligible(),
                p.claimed().contains(new Key(tier.tierId(), MONTH_CARD)))).toList();
        return new State(p.role(), p.now(), p.seconds(), completed, p.card(), tiers);
    }

    private void record(Progress p, Key key, String source) {
        jdbc.update("""
                INSERT INTO game_online_reward_claim (role_id,tier_id,track,source,claimed_at) VALUES (?,?,?,?,?)
                """, p.role(), key.tier(), key.track(), source, p.now());
        p.claimed().add(key);
    }

    /** 三档均为钻石。先用二领同一个主键占位，避免直领与补信同时成功。 */
    private boolean reserveRemaining(Progress p) {
        int diamonds = 0;
        for (var row : rules.tiers()) {
            var key = new Key(row.tierId(), MONTH_CARD);
            if (row.doubleEligible() && !p.claimed().contains(key)) {
                record(p, key, "FINAL_MAIL");
                diamonds = Math.addExact(diamonds, row.rewardCount());
            }
        }
        if (diamonds == 0) {
            return false;
        }
        mail.enqueue(p.role(), diamonds, p.now());
        return true;
    }

    private ClaimReceipt replay(String role, String request, int tier, int track) {
        return jdbc.query("SELECT * FROM game_online_reward_receipt WHERE role_id=? AND request_id=?", row -> {
            if (!row.next()) {
                return null;
            }
            if (tier != row.getInt("tier_id") || track != row.getInt("track")) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            var saved = payloads.read(row.getString("rewards_json"), row.getString("rewards_hash"), ClaimReceipt.class);
            if (!role.equals(saved.roleId()) || !request.equals(saved.requestId()) || saved.tierId() != tier
                    || saved.track() != track || saved.assetRevision() != row.getLong("asset_revision")
                    || saved.bonusMailQueued() != row.getBoolean("bonus_mail_queued")
                    || !role.equals(saved.state().roleId()) || !role.equals(saved.actual().roleId())) {
                throw new IllegalStateException("在线奖励回执身份不一致");
            }
            return saved;
        }, role, request);
    }
}
