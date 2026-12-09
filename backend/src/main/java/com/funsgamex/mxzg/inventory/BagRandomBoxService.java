/** 随机开箱事务。角色锁保护库存、抽取、实际发奖和冻结回执，资产同步与发奖通知只在提交后交付。 */
package com.funsgamex.mxzg.inventory;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.random.RandomGenerator;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BagRandomBoxService {
    /** 单个事务的技术批量上限，限制角色锁内的最坏开奖及实例发放工作量。 */
    private static final int MAX_COUNT = 1_000;
    private static final int MAX_INSTANCE_ID_LENGTH = 96;

    private final SessionService sessions;
    private final RoleRepository roles;
    private final BagRandomBoxRules rules;
    private final InventoryService inventory;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final JdbcTemplate jdbc;
    private final GameClock clock;

    /** 至少提供一种库存定位方式，同时提供时须指向同一角色的同一条堆叠。 */
    public record Request(Integer itemId, String instanceId, int count, String requestId) {}

    /** 持久回执包含原请求与真实到账，用来恢复本次消费且不再次开奖。 */
    public record Receipt(String serverId, String roleId, Request request, RewardFeedbackService.Notice notice) {}

    /** 用于长连接回包的稳定业务拒绝码。 */
    public static final class Rejected extends IllegalArgumentException {
        private final String code;

        private Rejected(String code, String message) {
            super(message);
            this.code = code;
        }

        public String code() {
            return code;
        }
    }

    /** 复用角色、库存、发奖和回执基础服务，随机箱规则只负责候选和采样。 */
    public BagRandomBoxService(SessionService sessions, RoleRepository roles, BagRandomBoxRules rules,
            InventoryService inventory, RewardGrantService grants, RewardFeedbackService feedback,
            RewardReceiptPayloads payloads, JdbcTemplate jdbc, GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.rules = rules;
        this.inventory = inventory;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** 同角色串行处理，重试先返回原回执，首次操作整笔扣箱与发奖原子提交。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt use(String token, Request request) {
        return use(token, request, ThreadLocalRandom.current());
    }

    /** 使用调用事务和原随机源，规则抽取与奖励领域共享本次随机序列。 */
    Receipt use(String token, Request request, RandomGenerator random) {
        if (request == null || !RewardReceiptPayloads.validId(request.requestId())) {
            throw new Rejected("BAG_RANDOM_BOX_INVALID", "随机箱请求编号无效");
        }
        String roleId = sessions.requireRole(token);
        roles.lock(roleId);
        if (!roleId.equals(sessions.requireRole(token))) {
            throw new Rejected("BAG_RANDOM_BOX_INVALID", "随机箱请求的角色会话已变化");
        }
        var role = roles.findById(roleId).orElseThrow();
        var previous = load(role, request.requestId());
        if (previous != null) {
            if (!previous.request().equals(request)) {
                throw new Rejected("BAG_RANDOM_BOX_REQUEST_CONFLICT", "开箱参数与原请求不一致");
            }
            return previous;
        }

        int itemId = requireItemId(roleId, request);
        var box = rules.box(itemId);
        if (box == null) {
            throw new Rejected("BAG_RANDOM_BOX_UNSUPPORTED", "该道具暂不支持随机开箱");
        }
        if (role.level() < box.requiredLevel()) {
            throw new Rejected("BAG_RANDOM_BOX_LEVEL_REQUIRED", "角色需达到" + box.requiredLevel() + "级才能使用");
        }
        requireSupported(itemId, request.count());
        if (!inventory.debit(roleId, itemId, request.count())) {
            throw new Rejected("BAG_RANDOM_BOX_INSUFFICIENT", "随机箱数量不足");
        }

        var actual = grants.grant(roleId, box.draw(request.count(), random),
                new RewardGrantService.Context(clock.epochSeconds(), 0), random);
        String receiptId = UUID.randomUUID().toString();
        var notice = feedback.publish(receiptId, roleId, roles.revision(roleId), RewardFeedbackService.Mode.POPUP,
                actual, request.requestId());
        var result = new Receipt(role.serverId(), roleId, request, notice);
        var frozen = payloads.freeze(result);
        jdbc.update("""
                INSERT INTO game_bag_random_box_receipt(server_id,role_id,request_id,receipt_id,payload_json,payload_hash)
                VALUES (?,?,?,?,?,?)
                """, role.serverId(), roleId, request.requestId(), receiptId, frozen.json(), frozen.hash());
        return result;
    }

    /** 核对批量边界与堆叠身份，实例始终从锁定角色的持久库存解析。 */
    private int requireItemId(String roleId, Request request) {
        Integer itemId = request.itemId();
        String instanceId = request.instanceId();
        if (request.count() < 1 || request.count() > MAX_COUNT || (itemId != null && itemId < 1)
                || (itemId == null && instanceId == null)) {
            throw new Rejected("BAG_RANDOM_BOX_INVALID", "随机箱编号或使用数量无效");
        }
        if (instanceId == null) {
            return itemId;
        }
        if (instanceId.isBlank() || instanceId.length() > MAX_INSTANCE_ID_LENGTH) {
            throw new Rejected("BAG_RANDOM_BOX_INVALID", "随机箱实例编号无效");
        }
        var stack = inventory.findByInstance(roleId, instanceId).orElseThrow(() ->
                new Rejected("BAG_RANDOM_BOX_INSTANCE_MISMATCH", "当前角色没有该随机箱实例"));
        if (itemId != null && stack.itemId() != itemId) {
            throw new Rejected("BAG_RANDOM_BOX_INSTANCE_MISMATCH", "随机箱实例与道具编号不匹配");
        }
        return stack.itemId();
    }

    /** 每种可能的开奖组合都须可发放，批量不能超过通用发奖支持的数量。 */
    private void requireSupported(int itemId, int count) {
        try {
            for (var option : rules.rewardOptions(itemId)) {
                grants.requireSupportedPlan(option.stream()
                        .map(reward -> new Reward(reward.itemId(), Math.multiplyExact(reward.quantity(), count)))
                        .toList());
            }
        } catch (IllegalArgumentException | ArithmeticException unsupported) {
            throw new Rejected("BAG_RANDOM_BOX_UNSUPPORTED", "该随机箱或本次使用数量的奖励暂不可发放");
        }
    }

    /** 回执重放验证摘要、角色和原请求归属，完全沿用首次提交结果。 */
    private Receipt load(RoleProfile role, String requestId) {
        return jdbc.query("""
                SELECT receipt_id,payload_json,payload_hash FROM game_bag_random_box_receipt
                WHERE server_id=? AND role_id=? AND request_id=?
                """, result -> {
                    if (!result.next()) {
                        return null;
                    }
                    var receipt = payloads.read(result.getString("payload_json"), result.getString("payload_hash"),
                            Receipt.class);
                    var notice = receipt.notice();
                    if (!role.serverId().equals(receipt.serverId()) || !role.id().equals(receipt.roleId())
                            || receipt.request() == null || !requestId.equals(receipt.request().requestId())
                            || notice == null || !role.id().equals(notice.roleId())
                            || !requestId.equals(notice.requestId())
                            || !result.getString("receipt_id").equals(notice.receiptId())) {
                        throw new IllegalStateException("随机箱回执归属或关联错误");
                    }
                    return receipt;
                }, role.serverId(), role.id(), requestId);
    }
}
