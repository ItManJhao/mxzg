/**
 * 祈愿查询与碎片兑换。以角色锁串行支付和高抽，重发只读首次成功的冻结回执。
 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.hero.HeroSummonService.PRAYER_ITEM;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.commerce.CommerceCatalog;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class HeroPrayerService {
    public record Status(String roleId, long serverTimeSeconds, boolean active, long endsAtSeconds, long points,
                         int cost, int durationDays, String productId, long priceMinor, String currency,
                         boolean orderPending) {}

    public record Receipt(String requestId, String receiptId, String roleId, int element, long assetRevision,
                          RewardGrantResult actual, HeroSummonService.State state) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final JdbcTemplate jdbc;
    private final GameClock clock;
    private final HeroPrayerEntitlement entitlement;
    private final HeroPrayerRules rules;
    private final CommerceCatalog catalog;
    private final HeroSummonService summons;
    private final InventoryService inventory;
    private final RewardGrantService rewards;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;

    HeroPrayerService(SessionService sessions, RoleRepository roles, JdbcTemplate jdbc, GameClock clock,
                      HeroPrayerEntitlement entitlement, HeroPrayerRules rules, CommerceCatalog catalog,
                      HeroSummonService summons, InventoryService inventory, RewardGrantService rewards,
                      RewardFeedbackService feedback, RewardReceiptPayloads payloads) {
        this.sessions = sessions;
        this.roles = roles;
        this.jdbc = jdbc;
        this.clock = clock;
        this.entitlement = entitlement;
        this.rules = rules;
        this.catalog = catalog;
        this.summons = summons;
        this.inventory = inventory;
        this.rewards = rewards;
        this.feedback = feedback;
        this.payloads = payloads;
    }

    /** 只读同一时刻的资格、未付订单和背包余额，不创建权益行。 */
    public Status status(String token, String role) {
        lockOwner(token, role);
        long now = clock.epochSeconds();
        long until = entitlement.activeUntil(role, now);
        long points = inventory.find(role, PRAYER_ITEM).map(InventoryService.Item::quantity).orElse(0L);
        var quote = catalog.heroPrayerQuote();
        return new Status(role, now, until > 0, until, points, rules.cost(), rules.durationDays(),
                quote.productId(), quote.priceMinor(), quote.currency(), entitlement.orderPending(role));
    }

    /** 先恢复旧回执，再判断资格。扣点、发碎片、资产版本和回执同事务提交。 */
    public Receipt draw(String token, String role, String request, int element) {
        lockOwner(token, role);
        if (!RewardReceiptPayloads.validId(request)) {
            throw rejected("INVALID_MESSAGE");
        }
        var saved = replay(role, request, element);
        if (saved != null) {
            return saved;
        }
        if (element < 1 || element > 3) {
            throw rejected("INVALID_MESSAGE");
        }
        long now = clock.epochSeconds();
        if (!entitlement.isActive(role, now)) {
            throw rejected("HERO_PRAYER_INACTIVE");
        }
        if (!inventory.debit(role, PRAYER_ITEM, rules.cost())) {
            throw rejected("HERO_PRAYER_POINTS_NOT_ENOUGH");
        }
        var fragments = new RewardGrantService.Reward(rules.draw(element), HeroPrayerRules.FRAGMENTS);
        var actual = rewards.grant(role, List.of(fragments), new RewardGrantService.Context(now, 0),
                ThreadLocalRandom.current());
        long revision = roles.revision(role);
        String id = UUID.randomUUID().toString();
        var receipt = new Receipt(request, id, role, element, revision, actual, summons.current(role, now));
        var frozen = payloads.freeze(receipt);
        jdbc.update("""
                INSERT INTO game_hero_prayer_receipt
                    (role_id, request_id, receipt_id, element, asset_revision, payload_json, payload_hash, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, role, request, id, element, revision, frozen.json(), frozen.hash(), now);
        feedback.publish(id, role, revision, RewardFeedbackService.Mode.POPUP, actual, request);
        return receipt;
    }

    private void lockOwner(String token, String role) {
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
    }

    private Receipt replay(String role, String request, int element) {
        return jdbc.query("SELECT * FROM game_hero_prayer_receipt WHERE role_id=? AND request_id=?", row -> {
            if (!row.next()) {
                return null;
            }
            if (element != row.getInt("element")) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            var saved = payloads.read(row.getString("payload_json"), row.getString("payload_hash"), Receipt.class);
            if (!request.equals(saved.requestId()) || !role.equals(saved.roleId()) || element != saved.element()
                    || !row.getString("receipt_id").equals(saved.receiptId())
                    || row.getLong("asset_revision") != saved.assetRevision()
                    || !role.equals(saved.actual().roleId()) || saved.state() == null) {
                throw new IllegalStateException("祈愿回执身份不一致");
            }
            return saved;
        }, role, request);
    }
}
