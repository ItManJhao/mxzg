/**
 * 神装特权的每日领取与 V99 补信。商城发货在角色锁内初始化新周期，
 * 商城查询、领赏或鉴权恢复触发独立补信事务，领取回执和原发奖共同提交。
 */
package com.funsgamex.mxzg.privilege;

import com.funsgamex.mxzg.hero.GodEquipmentRules;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.network.GameSocketPresence;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@Service
public class GodEquipmentPrivilegeService {
    public static final int GIFT_ID = 100210;
    private static final int DURATION_DAYS = 7;
    /** 策划表 mail.xlsx 场景 47，同时保留客户端缺译文时的简中原文。 */
    private static final int TITLE_LANG_ID = 990000471;
    private static final int CONTENT_LANG_ID = 990000472;
    private static final String TITLE = "神装特权";
    private static final String CONTENT = "以下是您今天未领取的神装特权奖励，请注意查收！";
    private static final List<RewardGrantService.Reward> DAILY_REWARDS = List.of(
            new RewardGrantService.Reward(GodEquipmentRules.RANDOM_EQUIPMENT_ITEM_ID, 1),
            new RewardGrantService.Reward(901815, 3), new RewardGrantService.Reward(901814, 1));
    private static final Logger LOG = LoggerFactory.getLogger(GodEquipmentPrivilegeService.class);
    private static final String CYCLE_COLUMNS = """
            g.id,g.purchased_at_seconds,g.ends_at_seconds,g.active,
            c.claimed_days,c.mailed_days,c.last_claim_day,c.settled_through_day
            """;

    /** 进度包含手领及已送达邮箱的份数，当前可领只计算今天。 */
    public record State(int claimedDays, boolean claimable, boolean pendingSettlement) {}

    /** 原请求的真实奖励和版本，续购和跨日重放均读取原回执。 */
    public record Receipt(String requestId, String receiptId, String roleId, String serverId, int giftId,
                          long assetRevision, RewardFeedbackService.Notice rewards) {}

    private record Cycle(String id, long purchasedAt, long endsAt, boolean active, int claimedDays, int mailedDays,
                         Long lastClaimDay, Long settledThroughDay) {
        int deliveredDays() {
            return claimedDays + mailedDays;
        }
    }

    private record Settlement(long throughDay, int days) {}

    private final JdbcTemplate jdbc;
    private final RoleRepository roles;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final MailService mail;
    private final GameClock clock;
    private final ApplicationEventPublisher events;
    private final TransactionTemplate claimTransaction;
    private final TransactionTemplate settlementTransaction;

    /** 两种写操作都先锁角色；独立补信在主领取事务开启前完成或回滚。 */
    public GodEquipmentPrivilegeService(JdbcTemplate jdbc, RoleRepository roles, RewardGrantService grants,
            RewardFeedbackService feedback, RewardReceiptPayloads payloads, MailService mail, GameClock clock,
            ApplicationEventPublisher events, PlatformTransactionManager manager) {
        this.jdbc = jdbc;
        this.roles = roles;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.mail = mail;
        this.clock = clock;
        this.events = events;
        claimTransaction = new TransactionTemplate(manager);
        claimTransaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        settlementTransaction = new TransactionTemplate(manager);
        settlementTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        settlementTransaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        grants.requireSupportedPlan(DAILY_REWARDS);
    }

    /** 商城预览、手领和补信共同使用原道具计划。 */
    public static List<RewardGrantService.Reward> rewards() {
        return DAILY_REWARDS;
    }

    /** 每次发货分配独立 V20 持有编号，旧周期满箱待补信仍可继续结算。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void openCycle(String giftRecordId) {
        int inserted = jdbc.update("""
                INSERT INTO game_god_equipment_privilege_cycle(gift_record_id)
                SELECT id FROM game_privilege_gift WHERE id=? AND gift_id=? AND active=1
                """, giftRecordId, GIFT_ID);
        if (inserted != 1) {
            throw new IllegalStateException("神装特权周期缺少有效持有记录");
        }
    }

    /** 读取已尝试补信的状态，使用商城本次采样的统一时刻。 */
    public State state(String roleId, String giftRecordId, long purchasedAtSeconds, long endsAtSeconds, long nowSeconds) {
        boolean pending = Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM game_god_equipment_privilege_cycle c
                  JOIN game_privilege_gift g ON g.id=c.gift_record_id WHERE g.role_id=? AND c.pending_settlement=TRUE)
                """, Boolean.class, roleId));
        if (giftRecordId == null) {
            return new State(0, false, pending);
        }
        var cycle = cycle(roleId, giftRecordId);
        if (cycle == null || cycle.purchasedAt() != purchasedAtSeconds || cycle.endsAt() != endsAtSeconds) {
            throw new IllegalStateException("神装特权持有与领取周期不一致");
        }
        return new State(cycle.deliveredDays(), claimable(cycle, nowSeconds), pending);
    }

    /** 手领今天的一份奖励。同角色重复请求先查原回执；同一天的另一个请求由角色锁串行拒绝。 */
    public Receipt claim(String serverId, String roleId, String requestId) {
        if (!RewardReceiptPayloads.validId(requestId)) {
            throw failure(HttpStatus.BAD_REQUEST, "GOD_EQUIPMENT_PRIVILEGE_REQUEST_INVALID");
        }
        settle(serverId, roleId);
        return claimTransaction.execute(status -> claimToday(serverId, roleId, requestId));
    }

    /** 角色恢复后自动尝试漏领和到期补信。故障由下一次商城查询或领取继续处理。 */
    @EventListener
    public void settleAfterAuthentication(GameSocketPresence.Authenticated event) {
        retrySettlement(event.serverId(), event.roleId());
    }

    /** 鉴权恢复及信箱正常操作均可重试补信；补发失败不影响调用方已完成的操作。 */
    public void retrySettlement(String serverId, String roleId) {
        try {
            settle(serverId, roleId);
        } catch (RuntimeException failure) {
            logRetry(roleId, failure.getClass().getSimpleName());
        }
    }

    /** 由锁外入口调用。每个有漏领机会的周期独立结算，满箱时保留进度等待重试。 */
    public void settle(String serverId, String roleId) {
        var today = clock.localDate();
        var candidates = jdbc.queryForList("""
                SELECT g.id FROM game_god_equipment_privilege_cycle c
                JOIN game_privilege_gift g ON g.id=c.gift_record_id
                JOIN game_role r ON r.id=g.role_id
                WHERE g.role_id=? AND r.server_id=? AND g.gift_id=? AND g.purchased_at_seconds<?
                AND c.claimed_days+c.mailed_days<? AND (c.settled_through_day IS NULL OR c.settled_through_day<?)
                ORDER BY g.purchased_at_seconds,g.id
                """, String.class, roleId, serverId, GIFT_ID,
                today.atStartOfDay(clock.zone()).toEpochSecond(), DURATION_DAYS, today.toEpochDay() - 1);
        for (String cycleId : candidates) {
            try {
                settlementTransaction.executeWithoutResult(status -> settleCycle(serverId, roleId, cycleId));
            } catch (ResponseStatusException failure) {
                if (!"MAIL_FULL".equals(failure.getReason())) {
                    throw failure;
                }
                boolean firstFailure = Boolean.TRUE.equals(
                        settlementTransaction.execute(status -> markPending(serverId, roleId, cycleId)));
                if (firstFailure) {
                    logRetry(roleId, "MAIL_FULL");
                }
            }
        }
    }

    /** 在角色锁内读取并锁定当前持有及领取周期，然后写入唯一日领回执。 */
    private Receipt claimToday(String serverId, String roleId, String requestId) {
        requireRole(serverId, roleId);
        var replay = claimReceipt(serverId, roleId, requestId);
        if (replay != null) {
            return replay;
        }
        var cycle = jdbc.query("SELECT " + CYCLE_COLUMNS + """
                FROM game_privilege_shop_slot s JOIN game_privilege_gift g ON g.id=s.gift_record_id AND g.role_id=s.role_id
                JOIN game_god_equipment_privilege_cycle c ON c.gift_record_id=g.id
                WHERE s.server_id=? AND s.role_id=? AND s.gift_id=? AND g.gift_id=s.gift_id FOR UPDATE
                """, GodEquipmentPrivilegeService::readCycle, serverId, roleId, GIFT_ID).stream().findFirst().orElse(null);
        long now = clock.epochSeconds();
        if (cycle == null || !active(cycle, now)) {
            throw failure(HttpStatus.CONFLICT, "GOD_EQUIPMENT_PRIVILEGE_NOT_ACTIVE");
        }
        if (!claimable(cycle, now)) {
            throw failure(HttpStatus.CONFLICT, "GOD_EQUIPMENT_PRIVILEGE_NOT_CLAIMABLE");
        }
        long today = day(now);
        var actual = grants.grant(roleId, DAILY_REWARDS, new RewardGrantService.Context(now, 0), ThreadLocalRandom.current());
        String receiptId = UUID.randomUUID().toString();
        long revision = roles.revision(roleId);
        var notice = feedback.publish(receiptId, roleId, revision, RewardFeedbackService.Mode.POPUP, actual, requestId);
        var payload = payloads.freeze(notice);
        jdbc.update("""
                UPDATE game_god_equipment_privilege_cycle SET claimed_days=claimed_days+1,last_claim_day=? WHERE gift_record_id=?
                """, today, cycle.id());
        jdbc.update("""
                INSERT INTO game_god_equipment_privilege_claim
                  (role_id,request_id,gift_record_id,claim_day,receipt_id,asset_revision,reward_payload,reward_hash)
                VALUES (?,?,?,?,?,?,?,?)
                """, roleId, requestId, cycle.id(), today, receiptId, revision, payload.json(), payload.hash());
        events.publishEvent(new PrivilegeShopService.Changed(roleId));
        return new Receipt(requestId, receiptId, roleId, serverId, GIFT_ID, revision, notice);
    }

    /** 当前周期和历史周期的原请求都可按角色重放，核对冻结反馈的身份与版本。 */
    private Receipt claimReceipt(String serverId, String roleId, String requestId) {
        return jdbc.query("""
                SELECT receipt_id,asset_revision,reward_payload,reward_hash FROM game_god_equipment_privilege_claim
                WHERE role_id=? AND request_id=?
                """, (row, index) -> {
            String receiptId = row.getString("receipt_id");
            long revision = row.getLong("asset_revision");
            var notice = payloads.read(row.getString("reward_payload"), row.getString("reward_hash"),
                    RewardFeedbackService.Notice.class);
            if (!roleId.equals(notice.roleId()) || !requestId.equals(notice.requestId())
                    || !receiptId.equals(notice.receiptId()) || revision != notice.assetRevision()
                    || notice.mode() != RewardFeedbackService.Mode.POPUP) {
                throw new IllegalStateException("神装特权历史回执与索引不一致");
            }
            return new Receipt(requestId, receiptId, roleId, serverId, GIFT_ID, revision, notice);
        }, roleId, requestId).stream().findFirst().orElse(null);
    }

    /** 邮件及周期游标同事务提交；今天留给手领，到期后截止日为有效期最后一天。 */
    private void settleCycle(String serverId, String roleId, String cycleId) {
        requireRole(serverId, roleId);
        var cycle = cycle(roleId, cycleId);
        var missed = settlement(cycle);
        if (missed == null) {
            return;
        }
        if (missed.days() > 0) {
            var attachments = DAILY_REWARDS.stream().map(reward ->
                    new RewardGrantService.Reward(reward.itemId(), reward.quantity() * missed.days())).toList();
            mail.deliverTemplateMail(roleId, TITLE_LANG_ID, CONTENT_LANG_ID, List.of(), TITLE, CONTENT, attachments);
        }
        jdbc.update("""
                UPDATE game_god_equipment_privilege_cycle
                SET mailed_days=mailed_days+?,settled_through_day=?,pending_settlement=FALSE WHERE gift_record_id=?
                """, missed.days(), missed.throughDay(), cycleId);
        if (missed.days() > 0) {
            events.publishEvent(new PrivilegeShopService.Changed(roleId));
        }
    }

    /** 满箱事务回滚后再次持锁复核，只有仍欠奖励的原周期才标记待重试。 */
    private boolean markPending(String serverId, String roleId, String cycleId) {
        requireRole(serverId, roleId);
        var missed = settlement(cycle(roleId, cycleId));
        if (missed == null || missed.days() == 0) {
            return false;
        }
        return jdbc.update("""
                UPDATE game_god_equipment_privilege_cycle SET pending_settlement=TRUE WHERE gift_record_id=? AND pending_settlement=FALSE
                """, cycleId) == 1;
    }

    /** 以区服自然日计算漏领区间，逐日已存手领账本抵消补发，满箱时也允许继续手领新的一天。 */
    private Settlement settlement(Cycle cycle) {
        if (cycle == null || cycle.deliveredDays() >= DURATION_DAYS) {
            return null;
        }
        long start = day(cycle.purchasedAt());
        long end = day(cycle.endsAt());
        if (end != start + DURATION_DAYS) {
            throw new IllegalStateException("神装特权到期时间与原七天周期不一致");
        }
        long from = cycle.settledThroughDay() == null ? start : cycle.settledThroughDay() + 1;
        long through = Math.min(end, clock.localDate().toEpochDay()) - 1;
        if (through < from) {
            return null;
        }
        int claimed = jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_god_equipment_privilege_claim WHERE gift_record_id=? AND claim_day BETWEEN ? AND ?
                """, Integer.class, cycle.id(), from, through);
        int days = Math.toIntExact(through - from + 1) - claimed;
        if (days < 0 || days + cycle.deliveredDays() > DURATION_DAYS) {
            throw new IllegalStateException("神装特权历史日领和补信超出七天");
        }
        return new Settlement(through, days);
    }

    /** 金额和资产写入共享同一角色锁；传错区服不能触碰其他角色。 */
    private void requireRole(String serverId, String roleId) {
        if (jdbc.queryForList("SELECT id FROM game_role WHERE id=? AND server_id=? FOR UPDATE",
                String.class, roleId, serverId).isEmpty()) {
            throw failure(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        }
    }

    private Cycle cycle(String roleId, String cycleId) {
        return jdbc.query("SELECT " + CYCLE_COLUMNS + """
                FROM game_privilege_gift g JOIN game_god_equipment_privilege_cycle c ON c.gift_record_id=g.id
                WHERE g.role_id=? AND g.id=? AND g.gift_id=?
                """, GodEquipmentPrivilegeService::readCycle, roleId, cycleId, GIFT_ID).stream().findFirst().orElse(null);
    }

    private static Cycle readCycle(ResultSet row, int index) throws SQLException {
        return new Cycle(row.getString("id"), row.getLong("purchased_at_seconds"), row.getLong("ends_at_seconds"),
                row.getInt("active") == 1, row.getInt("claimed_days"), row.getInt("mailed_days"),
                row.getObject("last_claim_day", Long.class), row.getObject("settled_through_day", Long.class));
    }

    private boolean claimable(Cycle cycle, long now) {
        long today = day(now);
        return active(cycle, now) && cycle.deliveredDays() < DURATION_DAYS
                && (cycle.lastClaimDay() == null || cycle.lastClaimDay() < today)
                && (cycle.settledThroughDay() == null || cycle.settledThroughDay() < today);
    }

    private static boolean active(Cycle cycle, long now) {
        return cycle.active() && cycle.purchasedAt() <= now && now < cycle.endsAt();
    }

    private long day(long seconds) {
        return Instant.ofEpochSecond(seconds).atZone(clock.zone()).toLocalDate().toEpochDay();
    }

    private static ResponseStatusException failure(HttpStatus status, String reason) {
        return new ResponseStatusException(status, reason);
    }

    /** 日志故障不能阻断查询或已经建立的鉴权会话。 */
    private static void logRetry(String roleId, String reason) {
        try {
            LOG.warn("神装特权补信待重试，角色={}，原因={}", roleId, reason);
        } catch (RuntimeException ignored) {
            // 留待下一次业务入口重新结算。
        }
    }
}
