/** 秘境商城的查价与兑换。角色行锁串行扣币和发奖，重试只读取首次成交的持久回执。 */
package com.funsgamex.mxzg.commerce.secretshop;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.commerce.secretshop.SecretShopRules.Offer;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SecretShopService {
    public static final int MAX_BUY_COUNT = 999;
    private static final int SHOP_TYPE = 101900;
    static final String INVALID_REQUEST = "SECRET_SHOP_REQUEST_INVALID";

    public record State(String roleId, int currencyItemId, List<Offer> offers) {
        public State {
            offers = List.copyOf(offers);
        }
    }

    public record Receipt(String requestId, String roleId, String receiptId, int productId, int count,
                          long assetRevision, RewardGrantResult actual, State state) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final SecretShopRules rules;
    private final InventoryService inventory;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final JdbcTemplate jdbc;
    private final GameClock clock;
    private final ApplicationEventPublisher events;

    SecretShopService(SessionService sessions, RoleRepository roles, SecretShopRules rules, InventoryService inventory,
                      RewardGrantService grants, RewardFeedbackService feedback, RewardReceiptPayloads payloads,
                      JdbcTemplate jdbc, GameClock clock, ApplicationEventPublisher events) {
        this.sessions = sessions;
        this.roles = roles;
        this.rules = rules;
        this.inventory = inventory;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.jdbc = jdbc;
        this.clock = clock;
        this.events = events;
    }

    /** 登录后即可浏览常驻报价，不初始化货架或购买计数。 */
    @Transactional(readOnly = true)
    public State list(String token) {
        return state(sessions.requireRole(token));
    }

    /** 持锁复核会话后先查原单。首次成交的扣币、碎片、任务与回执原子提交，提交后才推送奖励。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt buy(String token, String requestId, int productId, int count) {
        if (!RewardReceiptPayloads.validId(requestId) || productId < 1 || count < 1 || count > MAX_BUY_COUNT) {
            throw rejected(INVALID_REQUEST);
        }
        String roleId = sessions.requireRole(token);
        roles.lock(roleId);
        if (!roleId.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
        var previous = replay(roleId, requestId, productId, count);
        if (previous != null) {
            return previous;
        }
        var offer = rules.find(productId);
        if (offer == null) {
            throw rejected("SECRET_SHOP_PRODUCT_UNAVAILABLE");
        }
        long totalCost = Math.multiplyExact(offer.costQuantity(), count);
        long totalGrant = Math.multiplyExact(offer.quantity(), count);
        if (!inventory.debit(roleId, offer.costItemId(), totalCost)) {
            throw rejected("SECRET_SHOP_COST_INSUFFICIENT");
        }
        long now = clock.epochSeconds();
        var fragments = new RewardGrantService.Reward(offer.itemId(), totalGrant);
        var actual = grants.grant(roleId, List.of(fragments), new RewardGrantService.Context(now, 0),
                ThreadLocalRandom.current());
        long revision = roles.revision(roleId);
        String receiptId = UUID.randomUUID().toString();
        var receipt = new Receipt(requestId, roleId, receiptId, productId, count, revision, actual, state(roleId));
        feedback.publish(receiptId, roleId, revision, RewardFeedbackService.Mode.POPUP, actual, requestId);
        var frozen = payloads.freeze(receipt);
        jdbc.update("""
                INSERT INTO game_secret_shop_receipt
                    (role_id, request_id, product_id, purchase_count, cost_item_id, cost_quantity,
                     asset_revision, receipt_id, payload_json, payload_hash, created_at_seconds)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, roleId, requestId, productId, count, offer.costItemId(), totalCost,
                revision, receiptId, frozen.json(), frozen.hash(), now);
        events.publishEvent(new QuestProgressEvent(roleId, QuestMetric.SHOP_BUY, SHOP_TYPE, count, now));
        return receipt;
    }

    private State state(String roleId) {
        return new State(roleId, SecretShopRules.CURRENCY_ITEM_ID, rules.offers());
    }

    /** 只以原单核对身份、成交参数、摘要和扣款，商品调整不影响历史重放。 */
    private Receipt replay(String roleId, String requestId, int productId, int count) {
        return jdbc.query("""
                SELECT product_id, purchase_count, cost_item_id, cost_quantity, asset_revision,
                       receipt_id, payload_json, payload_hash
                FROM game_secret_shop_receipt WHERE role_id = ? AND request_id = ?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            if (productId != row.getInt("product_id") || count != row.getInt("purchase_count")) {
                throw rejected("SECRET_SHOP_REQUEST_CONFLICT");
            }
            var saved = payloads.read(row.getString("payload_json"), row.getString("payload_hash"), Receipt.class);
            if (!roleId.equals(saved.roleId()) || !requestId.equals(saved.requestId())
                    || !row.getString("receipt_id").equals(saved.receiptId())
                    || productId != saved.productId() || count != saved.count()
                    || row.getLong("asset_revision") != saved.assetRevision()
                    || !roleId.equals(saved.actual().roleId()) || !roleId.equals(saved.state().roleId())) {
                throw new IllegalStateException("秘境商城回执与原交易不一致");
            }
            var offer = saved.state().offers().stream().filter(item -> item.productId() == productId)
                    .findFirst().orElseThrow(() -> new IllegalStateException("秘境商城回执缺少成交报价"));
            if (offer.costItemId() != row.getInt("cost_item_id")
                    || Math.multiplyExact(offer.costQuantity(), count) != row.getLong("cost_quantity")) {
                throw new IllegalStateException("秘境商城回执与扣款不一致");
            }
            return saved;
        }, roleId, requestId);
    }
}
