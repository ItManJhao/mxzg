/**
 * 祈福池及四叶草商店的权威事务。盘面、货架、资产、任务累计和原回执以角色行锁提交。
 */
package com.funsgamex.mxzg.blessingpool;

import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules.Kind;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.blessingpool.BlessingPoolData.PoolReceipt;
import com.funsgamex.mxzg.blessingpool.BlessingPoolData.PoolState;
import com.funsgamex.mxzg.blessingpool.BlessingPoolData.ShopReceipt;
import com.funsgamex.mxzg.blessingpool.BlessingPoolData.ShopState;
import com.funsgamex.mxzg.blessingpool.BlessingPoolData.State;
import com.funsgamex.mxzg.blessingpool.BlessingPoolRepository.Actor;
import com.funsgamex.mxzg.blessingpool.BlessingPoolRepository.Board;
import com.funsgamex.mxzg.blessingpool.BlessingPoolRepository.Command;
import com.funsgamex.mxzg.blessingpool.BlessingPoolRepository.Operation;
import com.funsgamex.mxzg.blessingpool.BlessingPoolRepository.Shelf;
import com.funsgamex.mxzg.blessingpool.BlessingPoolRules.PoolType;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Notice;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class BlessingPoolService {
    private static final int NORMAL_TEN_DRAW_VIP = 3;

    private final SessionService sessions;
    private final RoleRepository roles;
    private final BlessingPoolRepository repository;
    private final BlessingPoolRules rules;
    private final InventoryService inventory;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final AssetSyncService sync;
    private final GameClock clock;
    private final ApplicationEventPublisher events;

    /** 装配现有角色、钱包、发奖与进度服务，统一在本次事务内调用。 */
    BlessingPoolService(SessionService sessions, RoleRepository roles, BlessingPoolRepository repository,
            BlessingPoolRules rules, InventoryService inventory, RewardGrantService grants, RewardFeedbackService feedback,
            AssetSyncService sync, GameClock clock, ApplicationEventPublisher events) {
        this.sessions = sessions;
        this.roles = roles;
        this.repository = repository;
        this.rules = rules;
        this.inventory = inventory;
        this.grants = grants;
        this.feedback = feedback;
        this.sync = sync;
        this.clock = clock;
        this.events = events;
    }

    /** 读取已开放的池，在区服日界按需生成当前盘面，免费冷却独立计算。 */
    public State state(String token) {
        String roleId = lockRole(token);
        var actor = repository.actor(roleId);
        long now = clock.epochSeconds();
        var pools = Arrays.stream(PoolType.values()).filter(type -> actor.level() >= type.minimumLevel)
                .map(type -> state(type, currentBoard(roleId, type, actor.level(), day(now)), now)).toList();
        return new State(roleId, pools);
    }

    /** 免费或扣钻换盘；付费沿用正在进行的免费冷却。 */
    public PoolReceipt refresh(String token, String requestId, int poolType, long poolVersion) {
        var type = poolType(poolType);
        var command = command(requestId, Operation.REFRESH, poolType + ":" + poolVersion);
        String roleId = lockRole(token);
        var previous = repository.replay(roleId, command, PoolReceipt.class);
        if (previous != null) {
            return previous;
        }
        var actor = requireLevel(roleId, type);
        long now = clock.epochSeconds();
        var current = currentBoard(roleId, type, actor.level(), day(now));
        requireVersion(poolVersion, current.version(), "BLESSING_STALE_POOL");
        long nextFreeAt = current.nextFreeAt();
        if (nextFreeAt <= now) {
            nextFreeAt = Math.addExact(now, rules.freeCooldownSeconds());
        } else if (!roles.debitDiamonds(roleId, rules.pool(type).refreshCost())) {
            throw conflict("BLESSING_INSUFFICIENT_CURRENCY");
        }
        var updated = new Board(rules.board(type, actor.level(), ThreadLocalRandom.current()), current.resetDay(),
                nextFreeAt, current.luckyValue(), current.claimedLuckyIds(), Math.incrementExact(current.version()));
        repository.saveBoard(roleId, type, updated);
        return finishPool(roleId, type, command, updated, now, null, null, null);
    }

    /** 连续掷点并写入原盘命中次数，幸运值、计数和实际发放随扣券一并提交。 */
    public PoolReceipt draw(String token, String requestId, int poolType, long poolVersion, int count) {
        var type = poolType(poolType);
        if (count != 1 && count != 10) {
            throw invalid("BLESSING_INVALID_DRAW_COUNT");
        }
        var command = command(requestId, Operation.DRAW, poolType + ":" + poolVersion + ":" + count);
        String roleId = lockRole(token);
        var previous = repository.replay(roleId, command, PoolReceipt.class);
        if (previous != null) {
            return previous;
        }
        var actor = requireLevel(roleId, type);
        if (type == PoolType.NORMAL && count == 10 && actor.vipLevel() < NORMAL_TEN_DRAW_VIP) {
            throw conflict("BLESSING_VIP_REQUIRED");
        }
        long now = clock.epochSeconds();
        var current = currentBoard(roleId, type, actor.level(), day(now));
        requireVersion(poolVersion, current.version(), "BLESSING_STALE_POOL");
        var pool = rules.pool(type);
        var draw = pool.draw(count);
        charge(roleId, draw.cost().itemId(), draw.cost().quantity());
        var result = rules.draw(current.slots(), pool, count, ThreadLocalRandom.current());
        var updated = new Board(result.slots(), current.resetDay(), current.nextFreeAt(),
                Math.addExact(current.luckyValue(), draw.luckyValue()), current.claimedLuckyIds(),
                Math.incrementExact(current.version()));
        repository.saveBoard(roleId, type, updated);
        events.publishEvent(new QuestProgressEvent(roleId, QuestMetric.WISH, type.id, count, now));
        if (type == PoolType.NORMAL) {
            events.publishEvent(new HeroPassFact(roleId, Kind.WISH, count));
        }
        var notice = reward(roleId, requestId, now, result.rewards());
        return finishPool(roleId, type, command, updated, now, result.firstHitSlot(), count, notice);
    }

    /** 按幸运档编号自动找到对应池，领完五档时在原事务结转溢出。 */
    public PoolReceipt claim(String token, String requestId, int rewardId) {
        var command = command(requestId, Operation.LUCKY_CLAIM, Integer.toString(rewardId));
        String roleId = lockRole(token);
        var previous = repository.replay(roleId, command, PoolReceipt.class);
        if (previous != null) {
            return previous;
        }
        var lucky = rules.lucky(rewardId);
        if (lucky == null) {
            throw invalid("BLESSING_LUCKY_UNAVAILABLE");
        }
        var type = lucky.pool();
        var actor = requireLevel(roleId, type);
        long now = clock.epochSeconds();
        var current = currentBoard(roleId, type, actor.level(), day(now));
        if (current.claimedLuckyIds().contains(rewardId)) {
            throw conflict("BLESSING_LUCKY_CLAIMED");
        }
        if (current.luckyValue() < lucky.reward().threshold()) {
            throw conflict("BLESSING_LUCKY_NOT_REACHED");
        }
        List<Integer> claimed = new ArrayList<>(current.claimedLuckyIds());
        claimed.add(rewardId);
        long value = current.luckyValue();
        var pool = rules.pool(type);
        if (claimed.size() == pool.luckyRewards().size()) {
            value -= pool.cycleLength();
            claimed.clear();
        }
        var updated = new Board(current.slots(), current.resetDay(), current.nextFreeAt(), value, List.copyOf(claimed),
                Math.incrementExact(current.version()));
        repository.saveBoard(roleId, type, updated);
        var notice = reward(roleId, requestId, now, lucky.reward().items());
        return finishPool(roleId, type, command, updated, now, null, null, notice);
    }

    /** 四叶草商店按自然日独立初始化或换架。 */
    public ShopState shopList(String token) {
        String roleId = lockRole(token);
        requireLevel(roleId, PoolType.NORMAL);
        return shopState(roleId, currentShelf(roleId, day(clock.epochSeconds())));
    }

    /** 仅允许购买当前货架可用的一份，原报价、扣费、发放及限购原子提交。 */
    public ShopReceipt shopBuy(String token, String requestId, long shelfVersion, int productId, int count) {
        if (count != 1) {
            throw invalid("BLESSING_PURCHASE_LIMIT");
        }
        var command = command(requestId, Operation.SHOP_BUY, shelfVersion + ":" + productId + ":" + count);
        String roleId = lockRole(token);
        var previous = repository.replay(roleId, command, ShopReceipt.class);
        if (previous != null) {
            return previous;
        }
        requireLevel(roleId, PoolType.NORMAL);
        long now = clock.epochSeconds();
        var shelf = currentShelf(roleId, day(now));
        requireVersion(shelfVersion, shelf.version(), "BLESSING_STALE_SHELF");
        var product = repository.stock(roleId).stream().filter(row -> row.productId() == productId).findFirst()
                .orElseThrow(() -> conflict("BLESSING_PRODUCT_UNAVAILABLE"));
        if (product.bought() >= product.limit()) {
            throw conflict("BLESSING_PURCHASE_LIMIT");
        }
        charge(roleId, rules.shop().currencyItemId(), product.price());
        repository.buy(roleId, productId);
        var notice = reward(roleId, requestId, now, List.of(new Reward(product.itemId(), product.quantity())));
        return finishShop(roleId, command, shelf, notice);
    }

    /** 手动换架统一扣四叶草，生成新的八格并清除上期已购。 */
    public ShopReceipt shopRefresh(String token, String requestId, long shelfVersion) {
        var command = command(requestId, Operation.SHOP_REFRESH, Long.toString(shelfVersion));
        String roleId = lockRole(token);
        var previous = repository.replay(roleId, command, ShopReceipt.class);
        if (previous != null) {
            return previous;
        }
        requireLevel(roleId, PoolType.NORMAL);
        var shelf = currentShelf(roleId, day(clock.epochSeconds()));
        requireVersion(shelfVersion, shelf.version(), "BLESSING_STALE_SHELF");
        charge(roleId, rules.shop().currencyItemId(), rules.shop().refreshCost());
        var updated = replaceShelf(roleId, Math.incrementExact(shelf.version()), shelf.resetDay());
        return finishShop(roleId, command, updated, null);
    }

    /** 日界换盘只换奖品格，继续沿用免费冷却和幸运账。 */
    private Board currentBoard(String roleId, PoolType type, int level, LocalDate today) {
        var current = repository.board(roleId, type);
        if (current != null && current.resetDay().equals(today)) {
            return current;
        }
        var slots = rules.board(type, level, ThreadLocalRandom.current());
        var updated = current == null ? new Board(slots, today, 0, 0, List.of(), 1)
                : new Board(slots, today, current.nextFreeAt(), current.luckyValue(), current.claimedLuckyIds(),
                    Math.incrementExact(current.version()));
        repository.saveBoard(roleId, type, updated);
        return updated;
    }

    /** 付费换架和自然日换架共用相同无放回生成器。 */
    private Shelf currentShelf(String roleId, LocalDate today) {
        var shelf = repository.shelf(roleId);
        if (shelf != null && shelf.resetDay().equals(today)) {
            return shelf;
        }
        return replaceShelf(roleId, shelf == null ? 1 : Math.incrementExact(shelf.version()), today);
    }

    private Shelf replaceShelf(String roleId, long version, LocalDate today) {
        var shelf = new Shelf(version, today);
        repository.saveShelf(roleId, shelf, rules.shelf(ThreadLocalRandom.current()));
        return shelf;
    }

    private PoolState state(PoolType type, Board board, long now) {
        long nextFreeAt = board.nextFreeAt() > now ? board.nextFreeAt() : 0;
        return new PoolState(type.id, board.version(), nextFreeAt, board.luckyValue(), board.claimedLuckyIds(),
                board.slots(), rules.pool(type).luckyRewards());
    }

    private ShopState shopState(String roleId, Shelf shelf) {
        var config = rules.shop();
        long nextRefreshAt = shelf.resetDay().plusDays(1).atStartOfDay(clock.zone()).toEpochSecond();
        return new ShopState(roleId, shelf.version(), nextRefreshAt, config.currencyItemId(),
                config.refreshCost(), repository.stock(roleId));
    }

    /** 免费换盘亦登记一次资产版本，已有扣费和发奖时由统一出口去重。 */
    private PoolReceipt finishPool(String roleId, PoolType type, Command command, Board board, long now,
            Integer firstHitSlot, Integer drawCount, Notice notice) {
        sync.changed(roleId);
        var result = new PoolReceipt(roleId, command.requestId(), roles.revision(roleId), state(type, board, now),
                firstHitSlot, drawCount, notice);
        repository.saveReceipt(command, result);
        return result;
    }

    private ShopReceipt finishShop(String roleId, Command command, Shelf shelf, Notice notice) {
        sync.changed(roleId);
        var result = new ShopReceipt(roleId, command.requestId(), roles.revision(roleId), shopState(roleId, shelf), notice);
        repository.saveReceipt(command, result);
        return result;
    }

    /** 根据实际到账登记原请求关联的通用通知，完整回执仍由当前业务保存。 */
    private Notice reward(String roleId, String requestId, long now, List<Reward> rewards) {
        var actual = grants.grant(roleId, rewards, new RewardGrantService.Context(now, 0),
                ThreadLocalRandom.current());
        sync.changed(roleId);
        return feedback.publish(UUID.randomUUID().toString(), roleId, roles.revision(roleId),
                RewardFeedbackService.Mode.POPUP, actual, requestId);
    }

    /** 拿到角色行锁后复核凭证，防止旧连接在排队期间被接管。 */
    private String lockRole(String token) {
        String roleId = sessions.requireRole(token);
        roles.lock(roleId);
        if (!roleId.equals(sessions.requireRole(token))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        }
        return roleId;
    }

    private Actor requireLevel(String roleId, PoolType type) {
        var actor = repository.actor(roleId);
        if (actor.level() < type.minimumLevel) {
            throw conflict("BLESSING_LOCKED");
        }
        return actor;
    }

    private void charge(String roleId, int itemId, long cost) {
        if (!inventory.debit(roleId, itemId, cost)) {
            throw conflict("BLESSING_INSUFFICIENT_CURRENCY");
        }
    }

    private LocalDate day(long now) {
        return Instant.ofEpochSecond(now).atZone(clock.zone()).toLocalDate();
    }

    private static PoolType poolType(int poolType) {
        return switch (poolType) {
            case 1 -> PoolType.NORMAL;
            case 2 -> PoolType.ADVANCED;
            default -> throw invalid("BLESSING_INVALID_POOL");
        };
    }

    private static Command command(String requestId, Operation operation, String arguments) {
        if (!RewardReceiptPayloads.validId(requestId)) {
            throw invalid("INVALID_MESSAGE");
        }
        return new Command(requestId, operation, arguments);
    }

    private static void requireVersion(long expected, long actual, String reason) {
        if (expected != actual) {
            throw conflict(reason);
        }
    }

    private static ResponseStatusException conflict(String reason) {
        return new ResponseStatusException(HttpStatus.CONFLICT, reason);
    }

    private static ResponseStatusException invalid(String reason) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, reason);
    }
}
