/** 羁绊幻化权威事务入口。任务取原业务事实，穿戴独立于激活，四写共享角色锁和回执域。 */
package com.funsgamex.mxzg.goddess;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class GoddessFashionService {
    static final String STATE = "goddessFashion.state";
    static final String SMELT = "goddessFashion.smelt";
    static final String ACTIVATE = "goddessFashion.activate";
    static final String CLAIM = "goddessFashion.claimTask";
    static final String EQUIP = "goddessFashion.equip";

    public record Task(int taskId, int progress, int target, boolean claimed) {}
    public record State(String roleId, long assetRevision, List<Integer> activeTypes, int equippedType,
                        List<Task> tasks, boolean allGoddessesUnlocked) {}
    public record Receipt(String roleId, long assetRevision, String requestId, String operation, State state,
                          RewardGrantResult actual) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final WorldLevelService worlds;
    private final GoddessRepository goddesses;
    private final GoddessFashionRepository repository;
    private final GoddessFashionRules rules;
    private final InventoryService inventory;
    private final HeroMainPowerService power;
    private final AssetSyncService assets;
    private final RewardGrantService rewards;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final GameClock clock;

    GoddessFashionService(SessionService sessions, RoleRepository roles, WorldLevelService worlds,
                          GoddessRepository goddesses, GoddessFashionRepository repository, GoddessFashionRules rules,
                          InventoryService inventory, HeroMainPowerService power, AssetSyncService assets,
                          RewardGrantService rewards, RewardFeedbackService feedback, RewardReceiptPayloads payloads,
                          GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.worlds = worlds;
        this.goddesses = goddesses;
        this.repository = repository;
        this.rules = rules;
        this.inventory = inventory;
        this.power = power;
        this.assets = assets;
        this.rewards = rewards;
        this.feedback = feedback;
        this.payloads = payloads;
        this.clock = clock;
    }

    /** 未开档的老号也能看到原有进度，读路径绝不建档。 */
    public State state(String token) {
        String role = lock(token);
        requireOpen(role);
        return snapshot(role, ready(role));
    }

    /** 数量按配方份数计，熔炼不要求已解锁五女神。 */
    public Receipt smelt(String token, String requestId, int recipeId, int quantity) {
        return execute(token, requestId, SMELT, recipeId, quantity);
    }

    /** 永久解锁并立即计入全英雄，不自动穿戴。 */
    public Receipt activate(String token, String requestId, int type) {
        return execute(token, requestId, ACTIVATE, type, 0);
    }

    /** 每条任务只能领取一次，首次提交后统一弹奖。 */
    public Receipt claimTask(String token, String requestId, int taskId) {
        return execute(token, requestId, CLAIM, taskId, 0);
    }

    /** 0 表示卸下，不回收属性或重新观察战力。 */
    public Receipt equip(String token, String requestId, int type) {
        return execute(token, requestId, EQUIP, type, 0);
    }

    private String lock(String token) {
        String role = sessions.requireRole(token);
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
        return role;
    }

    private void requireOpen(String role) {
        var profile = roles.findById(role).orElseThrow();
        if (profile.level() < rules.minimumLevel()
                || worlds.current(profile.serverId()).level() < rules.minimumWorldLevel()) {
            throw rejected("GODDESS_FASHION_LOCKED");
        }
    }

    private boolean ready(String role) {
        return goddesses.progress(role).vip() >= rules.requiredAllGoddessVip();
    }

    private State snapshot(String role, boolean ready) {
        return new State(role, roles.revision(role), repository.activeTypes(role), repository.equippedType(role),
                repository.tasks(role), ready);
    }

    /** 锁内先重放，后检查实时门槛。资产、任务、穿戴和原始回执一起提交或回滚。 */
    private Receipt execute(String token, String id, String operation, int key, int quantity) {
        if (!RewardReceiptPayloads.validId(id)) {
            throw rejected("INVALID_MESSAGE");
        }
        String role = lock(token);
        // 按协议无符号值生成指纹，保留最高位，避免异参请求在查原单前抛出序列化错误。
        String fingerprint = payloads.freeze(List.of(operation, Integer.toUnsignedLong(key),
                Integer.toUnsignedLong(quantity))).hash();
        Receipt saved = repository.replay(role, id, operation, fingerprint);
        if (saved != null) {
            return saved;
        }
        requireOpen(role);
        boolean ready = ready(role);
        if ((ACTIVATE.equals(operation) || CLAIM.equals(operation)) && !ready) {
            throw rejected("GODDESS_FASHION_NOT_READY");
        }
        long now = clock.epochSeconds();
        RewardGrantResult actual = null;
        switch (operation) {
            case SMELT -> convert(role, key, quantity);
            case CLAIM -> actual = claim(role, key, now);
            case ACTIVATE -> unlock(role, key);
            case EQUIP -> wear(role, key);
            default -> throw rejected("INVALID_MESSAGE");
        }
        assets.changed(role);
        var state = snapshot(role, ready);
        var receipt = new Receipt(role, state.assetRevision(), id, operation, state, actual);
        repository.record(receipt, fingerprint, now);
        if (actual != null) {
            feedback.publish(id, role, state.assetRevision(), RewardFeedbackService.Mode.POPUP, actual, id);
        }
        return receipt;
    }

    /** 单次扣发量不得超过有符号整型。最终堆叠也必须能在两端无损表示。 */
    private void convert(String role, int recipeId, int quantity) {
        var recipe = rules.recipe();
        if (recipeId != recipe.recipeId()) {
            throw rejected("GODDESS_FASHION_INVALID_RECIPE");
        }
        if (quantity < 1 || quantity > Integer.MAX_VALUE / Math.max(recipe.costQuantity(), recipe.rewardQuantity())) {
            throw rejected("GODDESS_FASHION_INVALID_QUANTITY");
        }
        int output = recipe.rewardQuantity() * quantity;
        if (!inventory.debit(role, recipe.costItemId(), recipe.costQuantity() * quantity)) {
            throw rejected("GODDESS_FASHION_HEART_LACK");
        }
        if (inventory.find(role, recipe.rewardItemId()).map(InventoryService.Item::quantity).orElse(0L)
                > 9_007_199_254_740_991L - output) {
            throw rejected("GODDESS_FASHION_INVALID_QUANTITY");
        }
        inventory.credit(role, recipe.rewardItemId(), output);
    }

    private RewardGrantResult claim(String role, int id, long now) {
        var rule = rules.task(id);
        if (rule == null) {
            throw rejected("GODDESS_FASHION_INVALID_TASK");
        }
        var task = repository.tasks(role).stream().filter(row -> row.taskId() == id).findFirst().orElseThrow();
        if (task.claimed()) {
            throw rejected("GODDESS_FASHION_TASK_CLAIMED");
        }
        if (task.progress() < task.target()) {
            throw rejected("GODDESS_FASHION_TASK_INCOMPLETE");
        }
        repository.claim(role, id);
        return rewards.grant(role, List.of(new RewardGrantService.Reward(rule.rewardItemId(), rule.rewardQuantity())),
                new RewardGrantService.Context(now, 0), ThreadLocalRandom.current());
    }

    private void unlock(String role, int type) {
        var fashion = rules.fashion(type);
        if (fashion == null) {
            throw rejected("GODDESS_FASHION_INVALID_TYPE");
        }
        if (repository.activeTypes(role).contains(type)) {
            throw rejected("GODDESS_FASHION_ALREADY_ACTIVE");
        }
        if (fashion.unlockType() == 1) {
            if (!repository.tasks(role).stream().allMatch(Task::claimed)) {
                throw rejected("GODDESS_FASHION_TASK_INCOMPLETE");
            }
        } else if (!inventory.debit(role, fashion.costItemId(), fashion.costQuantity())) {
            throw rejected("GODDESS_FASHION_SPIRIT_LACK");
        }
        repository.activate(role, type);
        power.observeTraining(role);
    }

    private void wear(String role, int type) {
        int current = repository.equippedType(role);
        if (type != 0 && rules.fashion(type) == null) {
            throw rejected("GODDESS_FASHION_INVALID_TYPE");
        }
        if (type == current) {
            throw rejected(type == 0 ? "GODDESS_FASHION_NOT_EQUIPPED" : "GODDESS_FASHION_UNCHANGED");
        }
        if (type != 0 && !repository.activeTypes(role).contains(type)) {
            throw rejected("GODDESS_FASHION_NOT_ACTIVE");
        }
        repository.equip(role, type);
    }
}
