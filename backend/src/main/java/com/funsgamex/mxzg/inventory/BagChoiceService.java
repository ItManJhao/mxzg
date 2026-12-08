/**
 * 自选箱兑换的权威事务。当前角色持锁后比较请求回执，再按配置扣箱、发奖和登记资产版本。
 * 只在首次成功提交时发送反馈，客户端重试得到原回执和英雄实例。
 */
package com.funsgamex.mxzg.inventory;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.HeroCapacityService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BagChoiceService {
    private final SessionService sessions;
    private final RoleRepository roles;
    private final BagChoiceRules rules;
    private final InventoryService inventory;
    private final HeroCapacityService capacity;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final JdbcTemplate jdbc;
    private final GameClock clock;

    /** 选项编号指向原策划表中的一行，原版一次消耗一本秘笈。 */
    public record Request(int itemId, int quantity, int optionIndex, String requestId) {}

    /** 真实到账与持久版本一并冻结，资产由统一快照交付。 */
    public record Receipt(String serverId, String roleId, int itemId, int quantity, int optionIndex,
            RewardFeedbackService.Notice rewards, long assetRevision) {}

    /** 兑换规则拒绝码，由背包协议处理器转换为失败响应。 */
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

    /** 复用真实库存、名册、发奖、资产版本和提交后反馈。 */
    public BagChoiceService(SessionService sessions, RoleRepository roles, BagChoiceRules rules,
            InventoryService inventory, HeroCapacityService capacity, RewardGrantService grants,
            RewardFeedbackService feedback, RewardReceiptPayloads payloads, JdbcTemplate jdbc, GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.rules = rules;
        this.inventory = inventory;
        this.capacity = capacity;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** 同角色串行兑换。发奖、扣除、版本和持久回执在同一事务提交或回滚。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt redeem(String token, Request request) {
        if (request == null || !RewardReceiptPayloads.validId(request.requestId())) {
            throw new Rejected("BAG_CHOICE_INVALID", "自选箱请求编号无效");
        }
        String roleId = sessions.requireRole(token);
        roles.lock(roleId);
        sessions.requireRole(token);
        var role = roles.findById(roleId).orElseThrow();
        var previous = load(role, request.requestId());
        if (previous != null) {
            if (previous.itemId() != request.itemId() || previous.quantity() != request.quantity()
                    || previous.optionIndex() != request.optionIndex()) {
                throw new Rejected("BAG_CHOICE_REQUEST_CONFLICT", "自选参数与原请求不一致");
            }
            return previous;
        }

        var option = requireOption(role, request);
        if (option.heroQuantity() > 0 && !capacity.hasRoom(roleId, option.heroQuantity())) {
            throw new Rejected("BAG_CHOICE_CAPACITY_FULL", "英雄名册剩余容量不足");
        }
        if (!inventory.debit(roleId, request.itemId(), request.quantity())) {
            throw new Rejected("BAG_CHOICE_INSUFFICIENT", "自选箱数量不足");
        }
        var actual = grants.grant(roleId, option.rewards(), new RewardGrantService.Context(clock.epochSeconds(), 0),
                ThreadLocalRandom.current());
        long revision = roles.revision(roleId);
        String receiptId = UUID.randomUUID().toString();
        var notice = feedback.publish(receiptId, roleId, revision, RewardFeedbackService.Mode.POPUP, actual,
                request.requestId());
        var receipt = new Receipt(role.serverId(), roleId, request.itemId(), request.quantity(), request.optionIndex(),
                notice, revision);
        var frozen = payloads.freeze(receipt);
        jdbc.update("""
                INSERT INTO game_bag_choice_receipt(server_id,role_id,request_id,receipt_id,payload_json,payload_hash)
                VALUES (?,?,?,?,?,?)
                """, role.serverId(), roleId, request.requestId(), receiptId, frozen.json(), frozen.hash());
        return receipt;
    }

    /** 确认消耗量、旧表白名单与开放条件，当前发奖领域未接入的选项在扣除前拒绝。 */
    private BagChoiceRules.Option requireOption(RoleProfile role, Request request) {
        if (request.itemId() < 1 || request.quantity() != 1) {
            throw new Rejected("BAG_CHOICE_INVALID", "每次须使用一个有效自选箱");
        }
        var box = rules.box(request.itemId());
        if (box == null) {
            throw new Rejected("BAG_CHOICE_UNSUPPORTED", "该道具暂不支持自选兑换");
        }
        var option = rules.option(box, request.optionIndex());
        if (option == null) {
            throw new Rejected("BAG_CHOICE_INVALID_OPTION", "所选奖励不在该自选箱配置中");
        }
        if (role.level() < box.requiredLevel()) {
            throw new Rejected("BAG_CHOICE_LEVEL_REQUIRED", "角色需达到" + box.requiredLevel() + "级才能使用");
        }
        try {
            grants.requireSupportedPlan(option.rewards());
        } catch (IllegalArgumentException unavailable) {
            throw new Rejected("BAG_CHOICE_UNSUPPORTED", "该选项的奖励暂不可领取");
        }
        return option;
    }

    /** 核对冻结回执摘要与关联标识，恢复结果不重新读取选项配置或生成奖励。 */
    private Receipt load(RoleProfile role, String requestId) {
        return jdbc.query("""
                SELECT receipt_id,payload_json,payload_hash FROM game_bag_choice_receipt
                WHERE server_id=? AND role_id=? AND request_id=?
                """, result -> {
                    if (!result.next()) {
                        return null;
                    }
                    var receipt = payloads.read(result.getString("payload_json"), result.getString("payload_hash"),
                            Receipt.class);
                    var notice = receipt.rewards();
                    if (!role.serverId().equals(receipt.serverId()) || !role.id().equals(receipt.roleId())
                            || notice == null || !role.id().equals(notice.roleId())
                            || !requestId.equals(notice.requestId())
                            || !result.getString("receipt_id").equals(notice.receiptId())
                            || notice.assetRevision() != receipt.assetRevision()) {
                        throw new IllegalStateException("自选箱回执归属或关联错误");
                    }
                    return receipt;
                }, role.serverId(), role.id(), requestId);
    }
}
