/**
 * 神装洗炼、整组保存和回收的权威事务入口。只从持久会话取角色，
 * 在同一行锁内核验归属、费用及版本。重放只交付首次回执，不再随机、扣费或发奖。
 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.reward.RewardReceiptPayloads.validId;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.GodEquipmentImproveReceipts.Action;
import com.funsgamex.mxzg.hero.GodEquipmentImproveReceipts.Receipt;
import com.funsgamex.mxzg.hero.GodEquipmentRepository.Item;
import com.funsgamex.mxzg.hero.GodEquipmentRepository.Modifier;
import com.funsgamex.mxzg.hero.GodEquipmentRules.Cost;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.HashSet;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class GodEquipmentImproveService {
    /** 限制单次事务的实例数，所有选择均整批核验，不能静默截断。 */
    static final int RECYCLE_LIMIT = 200;

    public record WashRequest(String requestId, String instanceId, List<Integer> lockSorts) {}
    public record SaveRequest(String requestId, String instanceId, Integer expectedCandidateRevision) {}
    public record RecycleRequest(String requestId, List<String> instanceIds) {}

    public record WashReceipt(String requestId, String roleId, String instanceId, int washNum, int candidateRevision,
                              List<Modifier> washModifiers, List<Cost> consumed, long assetRevision) implements Receipt {}
    public record SaveReceipt(String requestId, String roleId, String instanceId,
                              int candidateRevision, long assetRevision) implements Receipt {}
    public record RecycleReceipt(String requestId, String roleId, List<String> instanceIds,
                                 List<Cost> rewards, long assetRevision) implements Receipt {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final GodEquipmentAccess access;
    private final GodEquipmentRepository equipment;
    private final GodEquipmentRules rules;
    private final GodEquipmentImproveReceipts receipts;
    private final InventoryService inventory;
    private final AssetSyncService assets;
    private final HeroMainPowerService powers;
    private final HeroOccupancy occupancy;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final GameClock clock;

    GodEquipmentImproveService(SessionService sessions, RoleRepository roles, GodEquipmentAccess access,
                               GodEquipmentRepository equipment, GodEquipmentRules rules,
                               GodEquipmentImproveReceipts receipts, InventoryService inventory,
                               AssetSyncService assets, HeroMainPowerService powers, HeroOccupancy occupancy,
                               RewardGrantService grants, RewardFeedbackService feedback, GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.access = access;
        this.equipment = equipment;
        this.rules = rules;
        this.receipts = receipts;
        this.inventory = inventory;
        this.assets = assets;
        this.powers = powers;
        this.occupancy = occupancy;
        this.grants = grants;
        this.feedback = feedback;
        this.clock = clock;
    }

    /** 锁位从 1 开始，先验槽数与满级再收费，覆盖候选时不改变已生效类型或等级。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public WashReceipt wash(String token, WashRequest request) {
        if (request == null || !validId(request.requestId()) || !validId(request.instanceId())) {
            throw invalid("GOD_EQUIPMENT_WASH_INVALID");
        }
        String roleId = lockRole(token);
        var locks = new HashSet<Integer>();
        if (request.lockSorts() == null || request.lockSorts().stream().anyMatch(
                position -> position == null || position < 1 || !locks.add(position))) {
            throw invalid("GOD_EQUIPMENT_WASH_LOCK_INVALID");
        }
        String fingerprint = receipts.fingerprint(List.of(request.instanceId(), locks.stream().sorted().toList()));
        var prior = receipts.replay(roleId, Action.WASH, request.requestId(), fingerprint, WashReceipt.class);
        if (prior != null) {
            return prior;
        }

        var item = owned(roleId, request.instanceId());
        var definition = rules.require(item.templateId());
        int count = rules.modifierCount(definition);
        if (count == 0) {
            throw conflict("GOD_EQUIPMENT_WASH_UNAVAILABLE");
        }
        if (locks.stream().anyMatch(position -> position > count)) {
            throw invalid("GOD_EQUIPMENT_WASH_LOCK_INVALID");
        }
        if (locks.size() == count && rules.hasMaxLevel(item)) {
            throw conflict("GOD_EQUIPMENT_WASH_MAX_LEVEL");
        }
        var costs = rules.washCosts(definition, locks.size());
        for (var cost : costs) {
            charge(roleId, cost);
        }
        var candidates = rules.rollWash(item, locks, ThreadLocalRandom.current());
        equipment.wash(roleId, item, candidates);
        assets.changed(roleId);
        var result = new WashReceipt(request.requestId(), roleId, item.instanceId(), Math.incrementExact(item.washNum()),
                Math.incrementExact(item.candidateRevision()), candidates, costs, roles.revision(roleId));
        receipts.save(Action.WASH, fingerprint, result);
        return result;
    }

    /** 以玩家看到的候选版本保存整组，不重复收费。穿戴时在本事务读取更新后的名册并重算主队。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public SaveReceipt save(String token, SaveRequest request) {
        if (request == null || !validId(request.requestId()) || !validId(request.instanceId())
                || request.expectedCandidateRevision() != null && request.expectedCandidateRevision() < 0) {
            throw invalid("GOD_EQUIPMENT_WASH_INVALID");
        }
        String roleId = lockRole(token);
        String fingerprint = receipts.fingerprint(request);
        var prior = receipts.replay(roleId, Action.SAVE, request.requestId(), fingerprint, SaveReceipt.class);
        if (prior != null) {
            return prior;
        }
        var item = owned(roleId, request.instanceId());
        if (item.washModifiers().isEmpty()) {
            throw conflict("GOD_EQUIPMENT_WASH_EMPTY");
        }
        if (request.expectedCandidateRevision() != null
                && request.expectedCandidateRevision() != item.candidateRevision()) {
            throw conflict("GOD_EQUIPMENT_WASH_STALE");
        }
        if (item.heroId() != null) {
            occupancy.requireMutable(roleId, item.heroId());
        }
        rules.itemAttributes(rules.require(item.templateId()), item.washModifiers());
        equipment.saveWash(item);
        assets.changed(roleId);
        if (item.heroId() != null) {
            powers.observe(roleId);
        }
        var result = new SaveReceipt(request.requestId(), roleId, item.instanceId(),
                item.candidateRevision(), roles.revision(roleId));
        receipts.save(Action.SAVE, fingerprint, result);
        return result;
    }

    /** 整单核验后才删除实例。统一发奖服务按物品合并入账，回执和提交后反馈共用实际到账明细。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public RecycleReceipt recycle(String token, RecycleRequest request) {
        if (request == null || !validId(request.requestId()) || request.instanceIds() == null
                || request.instanceIds().isEmpty() || request.instanceIds().size() > RECYCLE_LIMIT) {
            throw invalid("GOD_EQUIPMENT_RECYCLE_INVALID");
        }
        String roleId = lockRole(token);
        var ids = new HashSet<String>();
        for (String id : request.instanceIds()) {
            if (!validId(id) || !ids.add(id)) {
                throw invalid("GOD_EQUIPMENT_RECYCLE_INVALID");
            }
        }
        var sorted = ids.stream().sorted().toList();
        String fingerprint = receipts.fingerprint(sorted);
        var prior = receipts.replay(roleId, Action.RECYCLE, request.requestId(), fingerprint, RecycleReceipt.class);
        if (prior != null) {
            return prior;
        }

        var items = equipment.ownedItems(roleId, sorted);
        if (items.size() != sorted.size()) {
            throw missing();
        }
        for (var item : items) {
            if (item.heroId() != null) {
                throw conflict("GOD_EQUIPMENT_RECYCLE_WORN");
            }
            if (items.size() > 1 && item.star() >= 5) {
                throw conflict("GOD_EQUIPMENT_RECYCLE_STAR");
            }
        }
        var plan = items.stream().flatMap(item -> rules.recover(item).stream())
                .map(cost -> new RewardGrantService.Reward(cost.itemId(), cost.quantity())).toList();
        equipment.consumeUnworn(roleId, sorted);
        var actual = grants.grant(roleId, plan, new RewardGrantService.Context(clock.epochSeconds(), 0),
                ThreadLocalRandom.current());
        assets.changed(roleId);
        var rewards = actual.items().stream().map(item -> new Cost(item.itemId(), item.credited())).toList();
        var result = new RecycleReceipt(request.requestId(), roleId, sorted, rewards, roles.revision(roleId));
        receipts.save(Action.RECYCLE, fingerprint, result);
        feedback.publish(result.requestId(), roleId, result.assetRevision(), RewardFeedbackService.Mode.POPUP,
                actual, result.requestId());
        return result;
    }

    /** 角色锁等待后再鉴权，并在锁内复核神装门槛。 */
    private String lockRole(String token) {
        String roleId = sessions.requireRole(token);
        roles.lock(roleId);
        if (!roleId.equals(sessions.requireRole(token))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        }
        access.require(roles.findById(roleId).orElseThrow());
        return roleId;
    }

    private Item owned(String roleId, String id) {
        return equipment.ownedItems(roleId, List.of(id)).stream().findFirst()
                .orElseThrow(GodEquipmentImproveService::missing);
    }

    /** 任一类余额不足则由外层事务回滚已扣部分、任务事实和版本。 */
    private void charge(String roleId, Cost cost) {
        switch (cost.itemId()) {
            case 900001 -> {
                if (!roles.debitGold(roleId, cost.quantity())) {
                    throw conflict("NOT_ENOUGH_GOLD");
                }
            }
            case 900002 -> {
                if (!roles.debitDiamonds(roleId, cost.quantity())) {
                    throw conflict("NOT_ENOUGH_DIAMONDS");
                }
            }
            case 901814 -> {
                if (!inventory.debit(roleId, cost.itemId(), cost.quantity())) {
                    throw conflict("GOD_EQUIPMENT_WASH_INSUFFICIENT");
                }
            }
            default -> throw new IllegalStateException("未知神装洗炼消耗：" + cost.itemId());
        }
    }

    private static ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "GOD_EQUIPMENT_NOT_FOUND");
    }

    private static ResponseStatusException invalid(String code) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, code);
    }

    private static ResponseStatusException conflict(String code) {
        return new ResponseStatusException(HttpStatus.CONFLICT, code);
    }
}
