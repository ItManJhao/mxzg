/** 技能店 101400 角色货架。锁内复核会话，按原命令重放，首次扣发、限购和冻结回执原子提交。 */
package com.funsgamex.mxzg.talent;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TalentShopService {
    static final String INVALID = "TALENT_SHOP_REQUEST_INVALID";

    public record Item(int slotIndex, int configId, int itemId, long quantity, Reward price,
                       int discount, boolean purchased) {}

    public record State(String roleId, long shelfVersion, int freeRefreshCount, int freeRefreshLimit,
                        long nextFreeRefreshAtSeconds, int paidRefreshUsed, int paidRefreshLimit,
                        Reward paidRefreshCost, List<Item> items) {
        public State {
            items = List.copyOf(items);
        }
    }

    public record Receipt(String roleId, String requestId, String receiptId, String operation, int slotIndex,
                          long assetRevision, RewardGrantResult actual, State state) {}

    private record Stock(long version, int free, long nextFree, LocalDate paidDay, int paid) {}
    private record Command(String requestId, long expectedVersion, String operation, int slot) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final InventoryService inventory;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final ApplicationEventPublisher events;
    private final JdbcTemplate jdbc;
    private final GameClock clock;
    private final TalentShopRules rules;
    private final TalentShopRules.Config config;

    TalentShopService(SessionService sessions, RoleRepository roles, InventoryService inventory,
                      RewardGrantService grants, RewardFeedbackService feedback, RewardReceiptPayloads payloads,
                      ApplicationEventPublisher events, JdbcTemplate jdbc, GameClock clock, TalentShopRules rules) {
        this.sessions = sessions;
        this.roles = roles;
        this.inventory = inventory;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.events = events;
        this.jdbc = jdbc;
        this.clock = clock;
        this.rules = rules;
        this.config = rules.config();
    }

    /** 一级即可浏览。首次打开铺满六格和免费次数，已有货架只结算恢复与日界。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public State status(String token) {
        String role = lock(token);
        requireAccess(role);
        return state(role, current(role, clock.zonedDateTime(), true));
    }

    /** 无免费次数时才消耗精灵魔力，换架后旧版本的购买指令失效。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt refresh(String token, String requestId, long expectedShelfVersion) {
        return execute(token, new Command(requestId, expectedShelfVersion, "REFRESH", 0));
    }

    /** 仅凭角色自己的当前货架格位成交，客户端不指定价格、商品或数量。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt buy(String token, String requestId, long expectedShelfVersion, int slotIndex) {
        if (slotIndex < 1 || slotIndex > config.shelfSize()) {
            throw rejected(INVALID);
        }
        return execute(token, new Command(requestId, expectedShelfVersion, "BUY", slotIndex));
    }

    private String lock(String token) {
        String role = sessions.requireRole(token);
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
        return role;
    }

    private void requireAccess(String role) {
        if (roles.findById(role).orElseThrow().level() < config.requiredLevel()) {
            throw rejected("TALENT_SHOP_LOCKED");
        }
    }

    private Receipt execute(String token, Command command) {
        if (!RewardReceiptPayloads.validId(command.requestId()) || command.expectedVersion() < 1) {
            throw rejected(INVALID);
        }
        String role = lock(token);
        var prior = replay(role, command);
        if (prior != null) {
            return prior;
        }
        requireAccess(role);
        var time = clock.zonedDateTime();
        var stock = current(role, time, false);
        if (command.expectedVersion() != stock.version()) {
            throw rejected("TALENT_SHOP_SHELF_CHANGED");
        }
        long now = time.toEpochSecond();
        RewardGrantResult actual = null;
        if (command.slot() == 0) {
            stock = replace(role, stock, now);
        } else {
            actual = purchase(role, command.slot(), now);
        }
        var receipt = new Receipt(role, command.requestId(), UUID.randomUUID().toString(),
                command.operation(), command.slot(), roles.revision(role), actual, state(role, stock));
        if (actual != null) {
            feedback.publish(receipt.receiptId(), role, receipt.assetRevision(), RewardFeedbackService.Mode.POPUP,
                    actual, command.requestId());
        }
        var frozen = payloads.freeze(receipt);
        jdbc.update("""
                INSERT INTO game_talent_shop_receipt
                    (role_id, request_id, receipt_id, operation, expected_shelf_version, slot_index,
                     asset_revision, payload_json, payload_hash, created_at_seconds)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, role, command.requestId(), receipt.receiptId(), command.operation(), command.expectedVersion(),
                command.slot(), receipt.assetRevision(), frozen.json(), frozen.hash(), now);
        return receipt;
    }

    /** 不读取当下货架或当日余额，重试返回首次成交时的快照。 */
    private Receipt replay(String role, Command command) {
        return jdbc.query("""
                SELECT receipt_id, operation, expected_shelf_version, slot_index, asset_revision, payload_json, payload_hash
                FROM game_talent_shop_receipt WHERE role_id=? AND request_id=?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            if (!command.operation().equals(row.getString("operation"))
                    || command.expectedVersion() != row.getLong("expected_shelf_version")
                    || command.slot() != row.getInt("slot_index")) {
                throw rejected("TALENT_SHOP_REQUEST_CONFLICT");
            }
            var saved = payloads.read(row.getString("payload_json"), row.getString("payload_hash"), Receipt.class);
            boolean buy = command.slot() > 0;
            if (!role.equals(saved.roleId()) || !command.requestId().equals(saved.requestId())
                    || !row.getString("receipt_id").equals(saved.receiptId())
                    || !command.operation().equals(saved.operation()) || command.slot() != saved.slotIndex()
                    || row.getLong("asset_revision") != saved.assetRevision() || !role.equals(saved.state().roleId())
                    || saved.state().shelfVersion() != command.expectedVersion() + (buy ? 0 : 1)
                    || buy != (saved.actual() != null) || buy && !role.equals(saved.actual().roleId())) {
                throw new IllegalStateException("技能店冻结回执与原交易不一致");
            }
            return saved;
        }, role, command.requestId());
    }

    /** 同一次调用只取一次游戏时间。恢复保留未满一档的余秒，满额暂停计时。 */
    private Stock current(String role, ZonedDateTime time, boolean initialize) {
        var stock = jdbc.query("""
                SELECT shelf_version, free_refresh_count, next_free_refresh_at_seconds, paid_refresh_day, paid_refresh_used
                FROM game_talent_shop WHERE role_id=?
                """, row -> row.next() ? new Stock(row.getLong(1), row.getInt(2), row.getLong(3),
                row.getObject(4, LocalDate.class), row.getInt(5)) : null, role);
        var day = time.toLocalDate();
        if (stock == null) {
            if (!initialize) {
                throw rejected("TALENT_SHOP_SHELF_CHANGED");
            }
            jdbc.update("""
                    INSERT INTO game_talent_shop (role_id, shelf_version, free_refresh_count,
                        next_free_refresh_at_seconds, paid_refresh_day, paid_refresh_used)
                    VALUES (?, 1, ?, 0, ?, 0)
                    """, role, config.freeRefreshLimit(), day);
            draw(role);
            return new Stock(1, config.freeRefreshLimit(), 0, day, 0);
        }
        int free = stock.free();
        long next = stock.nextFree();
        long now = time.toEpochSecond();
        if (free < config.freeRefreshLimit() && now >= next) {
            long recovered = 1 + (now - next) / config.freeRefreshSeconds();
            free = (int) Math.min(config.freeRefreshLimit(), free + recovered);
            next = free == config.freeRefreshLimit() ? 0 : next + recovered * config.freeRefreshSeconds();
        }
        boolean newDay = day.isAfter(stock.paidDay());
        if (newDay || free != stock.free()) {
            stock = new Stock(stock.version(), free, next, newDay ? day : stock.paidDay(), newDay ? 0 : stock.paid());
            save(role, stock);
        }
        return stock;
    }

    private Stock replace(String role, Stock stock, long now) {
        int free = stock.free();
        int paid = stock.paid();
        long next = stock.nextFree();
        if (free > 0) {
            if (free == config.freeRefreshLimit()) {
                next = now + config.freeRefreshSeconds();
            }
            free--;
        } else {
            if (paid >= config.paidRefreshLimit()) {
                throw rejected("TALENT_SHOP_REFRESH_LIMIT");
            }
            debit(role, config.paidRefreshCost());
            paid++;
        }
        var updated = new Stock(Math.incrementExact(stock.version()), free, next, stock.paidDay(), paid);
        save(role, updated);
        jdbc.update("DELETE FROM game_talent_shop_slot WHERE role_id=?", role);
        draw(role);
        return updated;
    }

    private void save(String role, Stock stock) {
        jdbc.update("""
                UPDATE game_talent_shop SET shelf_version=?, free_refresh_count=?, next_free_refresh_at_seconds=?,
                    paid_refresh_day=?, paid_refresh_used=? WHERE role_id=?
                """, stock.version(), stock.free(), stock.nextFree(), stock.paidDay(), stock.paid(), role);
    }

    private void draw(String role) {
        var offers = rules.draw(ThreadLocalRandom.current());
        for (int i = 0; i < offers.size(); i++) {
            jdbc.update("""
                    INSERT INTO game_talent_shop_slot (role_id, slot_index, config_id, purchased)
                    VALUES (?, ?, ?, FALSE)
                    """, role, i + 1, offers.get(i).configId());
        }
    }

    private State state(String role, Stock stock) {
        var items = jdbc.query("""
                SELECT slot_index, config_id, purchased FROM game_talent_shop_slot WHERE role_id=? ORDER BY slot_index
                """, (row, i) -> {
            var offer = rules.offer(row.getInt("config_id"));
            return new Item(row.getInt("slot_index"), offer.configId(), offer.itemId(), offer.quantity(),
                    offer.price(), offer.discount(), row.getBoolean("purchased"));
        }, role);
        if (items.size() != config.shelfSize()) {
            throw new IllegalStateException("技能店货架格位不完整");
        }
        return new State(role, stock.version(), stock.free(), config.freeRefreshLimit(), stock.nextFree(),
                stock.paid(), config.paidRefreshLimit(), config.paidRefreshCost(), items);
    }

    /** 同石双价按各自格位独立限购。折扣标记仅用于展示，不二次折价。 */
    private RewardGrantResult purchase(String role, int slot, long now) {
        var offer = jdbc.queryForObject("""
                SELECT config_id, purchased FROM game_talent_shop_slot WHERE role_id=? AND slot_index=?
                """, (row, i) -> {
            if (row.getBoolean("purchased")) {
                throw rejected("TALENT_SHOP_SOLD_OUT");
            }
            return rules.offer(row.getInt("config_id"));
        }, role, slot);
        debit(role, offer.price());
        var reward = new Reward(offer.itemId(), offer.quantity());
        var actual = grants.grant(role, List.of(reward), new RewardGrantService.Context(now, 0),
                ThreadLocalRandom.current());
        jdbc.update("UPDATE game_talent_shop_slot SET purchased=TRUE WHERE role_id=? AND slot_index=?", role, slot);
        events.publishEvent(new QuestProgressEvent(role, QuestMetric.SHOP_BUY, config.shopType(), 1, now));
        return actual;
    }

    private void debit(String role, Reward price) {
        boolean paid = price.itemId() == TalentShopRules.DIAMONDS ? roles.debitDiamonds(role, price.quantity())
                : inventory.debit(role, price.itemId(), price.quantity());
        if (!paid) {
            throw rejected("TALENT_SHOP_COST_INSUFFICIENT");
        }
    }
}
