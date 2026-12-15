/** 018 权威查询和领取。角色首锁串行化原价扣钻、发奖、计分和跨轮幂等回执。 */
package com.funsgamex.mxzg.commerce.seventarget;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetRepository.Actor;
import com.funsgamex.mxzg.hero.HeroCapacityService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SevenDayTargetService {
    public enum Kind { TASK, BOX }

    public record TaskState(int taskId, int day, int tab, int tabTitleKey, int kind, int descKey,
                            long progress, long target, long diamondCost, List<Reward> rewards, String state,
                            int jumpType, String jumpArg, String metric, int condition) {}
    public record BoxState(int boxId, int requiredScore, List<Reward> rewards, String state) {}
    public record State(String roleId, String rulesVersion, long revision, boolean active, boolean visible,
                        int requiredLevel, int roundId, int currentDay, long startsAtSeconds, long endsAtSeconds,
                        long nextStartsAtSeconds, int score, int maxScore, boolean redDot, List<Boolean> dayRedDots,
                        List<TaskState> tasks, List<BoxState> boxes, List<Integer> icons) {}
    public record ClaimReceipt(String requestId, String receiptId, String roleId, long assetRevision,
                               RewardGrantResult actual, State status) {}

    static final String VERSION_PATTERN = "[a-zA-Z0-9:_-]{1,96}";
    private final SevenDayTargetRepository repository;
    private final SevenDayTargetProgress progress;
    private final SevenDayTargetRules rules;
    private final RewardGrantService grants;
    private final RoleRepository roles;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final HeroCapacityService capacity;
    private final GameClock clock;

    SevenDayTargetService(SevenDayTargetRepository repository, SevenDayTargetProgress progress,
                          SevenDayTargetRules rules, RewardGrantService grants, RoleRepository roles,
                          RewardFeedbackService feedback, RewardReceiptPayloads payloads, HeroCapacityService capacity, GameClock clock) {
        this.repository = repository;
        this.progress = progress;
        this.rules = rules;
        this.grants = grants;
        this.roles = roles;
        this.feedback = feedback;
        this.payloads = payloads;
        this.capacity = capacity;
        this.clock = clock;
    }

    /** 首次读取活跃轮时按当前名册初始化，不把查询当作付费或登录事件。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public State status(String server, String role) {
        var actor = requireActor(server, role);
        return progress.status(actor, progress.calendar(actor), false);
    }

    /** 先验原始回执，再按事务内同一轮次、日期和服务端报价结算。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ClaimReceipt claim(String server, String role, int roundId, Kind kind, int targetId,
                              long expectedDiamondCost, String rulesVersion, String requestId) {
        if (!RewardReceiptPayloads.validId(requestId) || roundId <= 0 || targetId <= 0 || kind == null
                || rulesVersion == null || !rulesVersion.matches(VERSION_PATTERN) || expectedDiamondCost < 0
                || expectedDiamondCost > 0xffff_ffffL) {
            throw rejected("INVALID_MESSAGE");
        }
        var actor = requireActor(server, role);
        String command = roundId + ":" + kind + ":" + targetId + ":" + expectedDiamondCost + ":" + rulesVersion;
        var old = repository.request(actor, requestId);
        if (old != null) {
            if (!command.equals(old.command())) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            var previous = payloads.read(old.receipt().json(), old.receipt().hash(), ClaimReceipt.class);
            if (!role.equals(previous.roleId()) || !requestId.equals(previous.requestId())) {
                throw new IllegalStateException("七日目标回执归属异常");
            }
            return previous;
        }
        if (actor.level() < rules.unlockLevel()) {
            throw rejected("SEVEN_DAY_TARGET_LEVEL_REQUIRED");
        }
        var window = progress.calendar(actor);
        if (!window.active()) {
            throw rejected("SEVEN_DAY_TARGET_INACTIVE");
        }
        if (window.round() != roundId) {
            throw rejected("SEVEN_DAY_TARGET_ROUND_CHANGED");
        }
        var state = progress.status(actor, window, false);
        if (!state.rulesVersion().equals(rulesVersion)) {
            throw rejected("SEVEN_DAY_TARGET_RULES_CHANGED");
        }
        List<Reward> rewards = kind == Kind.TASK
                ? takeTask(actor, state, targetId, expectedDiamondCost)
                : takeBox(actor, state, targetId, expectedDiamondCost);
        var actual = grants.grant(role, rewards, new RewardGrantService.Context(clock.epochSeconds(), 0),
                ThreadLocalRandom.current());
        String receiptId = UUID.randomUUID().toString();
        long revision = roles.revision(role);
        feedback.publish(receiptId, role, revision, RewardFeedbackService.Mode.POPUP, actual, null);
        var result = new ClaimReceipt(requestId, receiptId, role, revision, actual, progress.status(actor, window, true));
        repository.remember(actor, requestId, command, payloads.freeze(result));
        return result;
    }

    private List<Reward> takeTask(Actor actor, State state, int id, long cost) {
        var task = state.tasks().stream().filter(t -> t.taskId() == id).findFirst()
                .orElseThrow(() -> rejected("INVALID_MESSAGE"));
        if (task.day() > state.currentDay()) {
            throw rejected("SEVEN_DAY_TARGET_DAY_LOCKED");
        }
        requireClaimable(task.state(), task.diamondCost(), cost);
        requireSpace(actor, task.rewards());
        if (task.diamondCost() > 0 && !roles.debitDiamonds(actor.role(), task.diamondCost())) {
            throw rejected("SEVEN_DAY_TARGET_DIAMONDS_INSUFFICIENT");
        }
        repository.claimTask(actor, state.roundId(), id);
        return task.rewards();
    }

    private List<Reward> takeBox(Actor actor, State state, int id, long cost) {
        var box = state.boxes().stream().filter(t -> t.boxId() == id).findFirst()
                .orElseThrow(() -> rejected("INVALID_MESSAGE"));
        requireClaimable(box.state(), 0, cost);
        requireSpace(actor, box.rewards());
        repository.claimBox(actor, state.roundId(), id);
        return box.rewards();
    }

    /** 固定星级整卡会立即创建英雄，名册满时在记账和扣钻前返回可恢复的业务拒绝。 */
    private void requireSpace(Actor actor, List<Reward> rewards) {
        int slots = rules.heroSlots(rewards);
        if (slots > 0 && !capacity.hasRoom(actor.role(), slots)) {
            throw rejected("SEVEN_DAY_TARGET_CAPACITY_FULL");
        }
    }

    private void requireClaimable(String state, long price, long expected) {
        if ("CLAIMED".equals(state)) {
            throw rejected("SEVEN_DAY_TARGET_ALREADY_CLAIMED");
        }
        if (!"CLAIMABLE".equals(state)) {
            throw rejected("SEVEN_DAY_TARGET_NOT_CLAIMABLE");
        }
        if (price != expected) {
            throw rejected("SEVEN_DAY_TARGET_PRICE_CHANGED");
        }
    }

    private Actor requireActor(String server, String role) {
        var actor = repository.lock(role);
        if (actor == null || !actor.server().equals(server)) {
            throw rejected("ROLE_UNAVAILABLE");
        }
        return actor;
    }
}
