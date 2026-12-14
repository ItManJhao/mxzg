/**
 * 祭坛独立常驻商店。成交、付费补货和冻结回执在同一个角色资产事务处理。
 */
package com.funsgamex.mxzg.altar;

import com.funsgamex.mxzg.altar.AltarRepository.Command;
import com.funsgamex.mxzg.hero.HeroOccupancy;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Notice;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AltarShopService {
    public record ProductState(int productId, int itemId, long quantity, long price, int bought, int limit) {}
    public record State(String roleId, long shelfVersion, int currencyItemId, long refreshCost,
                        List<ProductState> products, List<String> blockedHeroIds) {}
    public record Receipt(String roleId, String requestId, String receiptId, long assetRevision,
                          State state, Notice rewardNotice) {}

    private final SessionService sessions;
    private final HeroOccupancy occupancy;
    private final RoleRepository roles;
    private final AltarRepository repository;
    private final AltarRules rules;
    private final InventoryService inventory;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final GameClock clock;

    /** 绑定账户与余额入口，商店状态不依赖普通市场的刷新周期。 */
    AltarShopService(SessionService sessions, RoleRepository roles, AltarRepository repository, AltarRules rules,
            InventoryService inventory, RewardGrantService grants, RewardFeedbackService feedback, GameClock clock,
            HeroOccupancy occupancy) {
        this.sessions = sessions;
        this.occupancy = occupancy;
        this.roles = roles;
        this.repository = repository;
        this.rules = rules;
        this.inventory = inventory;
        this.grants = grants;
        this.feedback = feedback;
        this.clock = clock;
    }

    /** 同一快照读取当前货架和英雄占用，打开页面不创建状态或扣费。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public State list(String token) {
        String roleId = sessions.requireRole(token);
        repository.requireActor(roleId, AltarRules.MINIMUM_LEVEL);
        return snapshot(roleId, repository.shelfVersion(roleId), clock.epochSeconds());
    }

    /** 校验当前货架报价与限购，原子扣币、发货、记成交并保存可重放结果。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt buy(String token, String requestId, long shelfVersion, int productId, int count) {
        requireCommand(requestId, shelfVersion);
        if (productId < 1 || count < 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "ALTAR_PRODUCT_UNAVAILABLE");
        }
        var command = new Command(requestId, "BUY", shelfVersion + ":" + productId + ":" + count);
        String roleId = lockRole(token);
        var previous = repository.replay(roleId, command, Receipt.class);
        if (previous != null) {
            return previous;
        }
        long version = requireShelf(roleId, shelfVersion);
        var product = rules.product(productId);
        if (product == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ALTAR_PRODUCT_UNAVAILABLE");
        }
        int prior = repository.stock(roleId).getOrDefault(productId, 0);
        if (count > product.limit() - prior) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ALTAR_PURCHASE_LIMIT");
        }
        charge(roleId, Math.multiplyExact(product.price(), count));
        long now = clock.epochSeconds();
        var reward = new Reward(product.itemId(), Math.multiplyExact(product.quantity(), count));
        var actual = grants.grant(roleId, List.of(reward), new RewardGrantService.Context(now, 0),
                ThreadLocalRandom.current());
        repository.buy(roleId, productId, prior + count);
        long revision = roles.revision(roleId);
        String receiptId = UUID.randomUUID().toString();
        var notice = feedback.publish(receiptId, roleId, revision, RewardFeedbackService.Mode.POPUP, actual, requestId);
        var result = new Receipt(roleId, requestId, receiptId, revision, snapshot(roleId, version, now), notice);
        repository.save(roleId, command, result);
        return result;
    }

    /** 按原报价直接付费补货，全部已购状态随新版本清零，版本耗尽时拒绝继续刷新。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt refresh(String token, String requestId, long shelfVersion) {
        requireCommand(requestId, shelfVersion);
        var command = new Command(requestId, "REFRESH", Long.toString(shelfVersion));
        String roleId = lockRole(token);
        var previous = repository.replay(roleId, command, Receipt.class);
        if (previous != null) {
            return previous;
        }
        long version = requireShelf(roleId, shelfVersion);
        if (version - AltarRepository.INITIAL_SHELF_VERSION >= rules.shop().maxRefreshCount()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ALTAR_REFRESH_LIMIT");
        }
        charge(roleId, rules.shop().refreshCost());
        long next = Math.incrementExact(version);
        repository.refresh(roleId, next);
        var result = new Receipt(roleId, requestId, UUID.randomUUID().toString(), roles.revision(roleId),
                snapshot(roleId, next, clock.epochSeconds()), null);
        repository.save(roleId, command, result);
        return result;
    }

    /** 用策划原档位及事务内已购记录交付货架，余额由统一资产快照交付。 */
    private State snapshot(String roleId, long version, long now) {
        var shop = rules.shop();
        var stock = repository.stock(roleId);
        var products = shop.products().stream().map(row -> new ProductState(row.productId(), row.itemId(),
                row.quantity(), row.price(), stock.getOrDefault(row.productId(), 0), row.limit())).toList();
        return new State(roleId, version, shop.currencyItemId(), shop.refreshCost(), products,
                occupancy.altarBlocked(roleId, now));
    }

    private void charge(String roleId, long amount) {
        if (!inventory.debit(roleId, rules.shop().currencyItemId(), amount)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ALTAR_INSUFFICIENT_CURRENCY");
        }
    }

    private long requireShelf(String roleId, long expectedVersion) {
        repository.requireActor(roleId, AltarRules.MINIMUM_LEVEL);
        long current = repository.shelfVersion(roleId);
        if (expectedVersion != current) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ALTAR_STALE_SHELF");
        }
        return current;
    }

    /** 拿到角色事务锁后再次验证凭证归属。 */
    private String lockRole(String token) {
        String roleId = sessions.requireRole(token);
        roles.lock(roleId);
        if (!roleId.equals(sessions.requireRole(token))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        }
        return roleId;
    }

    private static void requireCommand(String requestId, long version) {
        if (!RewardReceiptPayloads.validId(requestId) || version < 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "INVALID_MESSAGE");
        }
    }
}
