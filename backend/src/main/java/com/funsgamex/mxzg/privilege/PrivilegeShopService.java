/** V103 特权目录、钻石购买与现金权益发货。持有事实写入 V20，支付和回执在各自事务内完成。 */
package com.funsgamex.mxzg.privilege;

import com.funsgamex.mxzg.commerce.CommerceCatalog;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.privilege.PrivilegeGiftService.Gift;
import com.funsgamex.mxzg.privilege.PrivilegeShopRepository.Saved;
import com.funsgamex.mxzg.privilege.PrivilegeShopRepository.Slot;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class PrivilegeShopService {
    private static final int DRAGON = 100900;
    private static final int GOD_EQUIPMENT = 100210;

    private record Offer(int giftId, int rank, int minLevel, Long diamondCost, List<Reward> rewards) {
        boolean cash() {
            return diamondCost == null;
        }
    }

    /** 白名单仅包含已批准的六项特权，现金金额从支付目录读取。 */
    private static final List<Offer> OFFERS = List.of(
        new Offer(100200, 1, 20, null, List.of(new Reward(900002, 680), new Reward(900202, 10), new Reward(900102, 500))),
        new Offer(DRAGON, 2, 80, null, List.of(new Reward(900002, 300), new Reward(906108, 1),
                new Reward(902023, 2), new Reward(902013, 1))),
        new Offer(GOD_EQUIPMENT, 3, 70, null, GodEquipmentPrivilegeService.rewards()),
        new Offer(100610, 4, 1, null, List.of(new Reward(900002, 300), new Reward(900202, 3), new Reward(900702, 1))),
        new Offer(100700, 5, 1, 980L, List.of(new Reward(900202, 5), new Reward(900102, 200))),
        new Offer(100800, 6, 1, 1980L, List.of(new Reward(900202, 10), new Reward(900601, 1)))
    );

    public record Item(int giftId, int rank, int minLevel, String productId, String currency, Long priceMinor,
                       Long diamondCost, boolean levelMet, boolean active, boolean permanent, long endsAtSeconds,
                       boolean expired, boolean canBuy, List<Reward> rewards, int claimedDays, boolean claimable,
                       boolean pendingSettlement) {}
    public record Status(String serverId, String roleId, boolean open, long serverTimeSeconds, String catalogVersion,
                         List<Item> items, boolean hasClaimableReward, String cashCatalogVersion) {}
    public record Receipt(String requestId, String receiptId, String roleId, String serverId, int giftId,
                          long assetRevision, RewardFeedbackService.Notice rewards, long diamondCost) {}
    public record Changed(String roleId) {}

    private final PrivilegeShopRepository shop;
    private final PrivilegeGiftService gifts;
    private final PrivilegeGiftRules rules;
    private final GodEquipmentPrivilegeService godEquipment;
    private final CommerceCatalog catalog;
    private final RoleRepository roles;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final GameClock clock;
    private final ApplicationEventPublisher events;
    private final TransactionTemplate statusTransaction;
    private final String shopVersion;

    public PrivilegeShopService(PrivilegeShopRepository shop, PrivilegeGiftService gifts, PrivilegeGiftRules rules,
            GodEquipmentPrivilegeService godEquipment, CommerceCatalog catalog, RoleRepository roles,
            RewardGrantService grants, RewardFeedbackService feedback, RewardReceiptPayloads payloads,
            GameClock clock, ApplicationEventPublisher events, PlatformTransactionManager transactions) {
        this.shop = shop;
        this.gifts = gifts;
        this.rules = rules;
        this.godEquipment = godEquipment;
        this.catalog = catalog;
        this.roles = roles;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.clock = clock;
        this.events = events;
        statusTransaction = new TransactionTemplate(transactions);
        statusTransaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        shopVersion = payloads.freeze(List.of(OFFERS, rules.version())).hash();
    }

    /** 补信在读取之前独立结算；随后锁角色，用同一次服务端时间投影列表。 */
    public Status status(String serverId, String roleId) {
        godEquipment.settle(serverId, roleId);
        return statusTransaction.execute(transaction -> {
            int level = requireRole(serverId, roleId, true);
            long now = clock.epochSeconds();
            var held = gifts.held(roleId);
            var items = OFFERS.stream().map(offer -> item(serverId, roleId, level, now, held, offer)).toList();
            return new Status(serverId, roleId, true, now, shopVersion, items, items.stream().anyMatch(Item::claimable),
                    catalog.version());
        });
    }

    private Item item(String serverId, String roleId, int level, long now, List<Gift> held, Offer offer) {
        var slot = shop.slot(serverId, roleId, offer.giftId(), false);
        var owned = slot == null || slot.giftRecordId() == null ? null : held.stream()
                .filter(gift -> gift.recordId().equals(slot.giftRecordId())).findFirst().orElseThrow();
        if (offer.giftId() == DRAGON) {
            // 旧持有记录也能开第二槽，不依赖新订单槽位或 906108 库存。
            owned = held.stream().filter(gift -> gift.giftId() == DRAGON && gift.activeAt(now))
                    .findFirst().orElse(owned);
        }
        boolean active = owned != null && owned.activeAt(now);
        if (owned == null && offer.giftId() == 100610) {
            // 旧记录本来就能参与挂机经验计算，也应显示该永久权益。
            active = held.stream().anyMatch(gift -> gift.giftId() == 100610
                    && (gift.endsAtSeconds() == 0 || now <= gift.endsAtSeconds()));
        }
        long endsAt = owned == null ? 0 : owned.endsAtSeconds();
        var quote = offer.cash() ? catalog.privilegeQuote(offer.giftId()) : null;
        boolean forSale = quote != null || offer.diamondCost() != null;
        boolean levelMet = level >= offer.minLevel();
        var god = offer.giftId() == GOD_EQUIPMENT ? godEquipment.state(roleId, owned == null ? null : owned.recordId(),
                owned == null ? 0 : owned.purchasedAtSeconds(), endsAt, now) : null;
        return new Item(offer.giftId(), offer.rank(), offer.minLevel(), quote == null ? null : quote.productId(),
                quote == null ? null : quote.currency(), quote == null ? null : quote.priceMinor(), offer.diamondCost(),
                levelMet, active, rules.config(offer.giftId()).limitDays() == 0, endsAt,
                owned != null && endsAt > 0 && now >= endsAt,
                forSale && levelMet && (slot == null || slot.pendingOrderId() == null)
                    && !alreadyHeld(held, offer.giftId(), slot, now),
                offer.rewards(), god == null ? 0 : god.claimedDays(), god != null && god.claimable(),
                god != null && god.pendingSettlement());
    }

    /** 支付订单行已持久化、角色行已锁定。重复在途不能进入第二次渠道支付。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void reserveCash(String serverId, String roleId, int giftId, String orderId) {
        var offer = requireOffer(giftId, true);
        var slot = shop.slot(serverId, roleId, giftId, true);
        requirePurchasable(roleId, offer, slot, requireRole(serverId, roleId, false), clock.epochSeconds());
        shop.reserve(serverId, roleId, giftId, slot, orderId);
        events.publishEvent(new Changed(roleId));
    }

    /** 只有渠道验单确认的失败或取消能释放原单。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void releaseCash(String serverId, String roleId, int giftId, String orderId) {
        var slot = shop.slot(serverId, roleId, giftId, true);
        if (slot != null && orderId.equals(slot.pendingOrderId())) {
            shop.release(serverId, roleId, giftId, slot);
            events.publishEvent(new Changed(roleId));
        }
    }

    /** 支付和历史行锁之后发货，原已批准订单使用冻结的商品 ID，奖励失败使整笔发货回滚。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public RewardGrantResult fulfillCash(String serverId, String roleId, int giftId, String orderId) {
        var offer = requireOffer(giftId, true);
        var slot = shop.slot(serverId, roleId, giftId, true);
        if (slot == null || !orderId.equals(slot.pendingOrderId())) {
            throw new IllegalStateException("已付款特权订单缺少正确的购买预留");
        }
        long now = clock.epochSeconds();
        String record = grant(serverId, roleId, offer, slot, now);
        RewardGrantResult actual = null;
        if (giftId == GOD_EQUIPMENT) {
            godEquipment.openCycle(record);
        } else {
            // 订单的钱包发货拥有礼包内的 900002，统一奖励服务只发其它真实道具。
            actual = grantItems(roleId, offer.rewards().stream().filter(reward -> reward.itemId() != 900002).toList(), now);
        }
        events.publishEvent(new Changed(roleId));
        return actual;
    }

    /** 钻石、持有记录、实际奖励及请求回执原子提交，相同请求优先重放。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt buy(String serverId, String roleId, int giftId, String requestId, String catalogVersion) {
        if (!RewardReceiptPayloads.validId(requestId) || catalogVersion == null
                || catalogVersion.isBlank() || catalogVersion.length() > 64) {
            throw reject("PRIVILEGE_INVALID_REQUEST", "特权购买请求无效");
        }
        int level = requireRole(serverId, roleId, true);
        String digest = payloads.freeze(List.of(giftId, catalogVersion)).hash();
        var saved = shop.receipt(serverId, roleId, requestId);
        if (saved != null) {
            if (!digest.equals(saved.digest()) || giftId != saved.giftId()) {
                throw reject("PRIVILEGE_REQUEST_CONFLICT", "该请求已用于其他特权报价");
            }
            return replay(serverId, roleId, requestId, saved);
        }
        if (!shopVersion.equals(catalogVersion)) {
            throw reject("PRIVILEGE_CATALOG_STALE", "特权目录已更新");
        }
        var offer = requireOffer(giftId, false);
        var slot = shop.slot(serverId, roleId, giftId, true);
        long now = clock.epochSeconds();
        requirePurchasable(roleId, offer, slot, level, now);
        grant(serverId, roleId, offer, slot, now);
        if (!roles.debitDiamonds(roleId, offer.diamondCost())) {
            throw reject("PRIVILEGE_INSUFFICIENT_DIAMONDS", "钻石不足");
        }
        var granted = grantItems(roleId, offer.rewards(), now);
        long revision = roles.revision(roleId);
        String receiptId = UUID.randomUUID().toString();
        var notice = feedback.publish(receiptId, roleId, revision, RewardFeedbackService.Mode.POPUP, granted, requestId);
        var receipt = new Receipt(requestId, receiptId, roleId, serverId, giftId, revision, notice, offer.diamondCost());
        var frozen = payloads.freeze(receipt);
        shop.save(serverId, roleId, requestId, new Saved(digest, giftId, receiptId, offer.diamondCost(), revision,
                frozen.json(), frozen.hash()));
        events.publishEvent(new Changed(roleId));
        return receipt;
    }

    private Receipt replay(String serverId, String roleId, String requestId, Saved saved) {
        var receipt = payloads.read(saved.json(), saved.hash(), Receipt.class);
        if (!serverId.equals(receipt.serverId()) || !roleId.equals(receipt.roleId()) || !requestId.equals(receipt.requestId())
                || !saved.receiptId().equals(receipt.receiptId()) || receipt.giftId() != saved.giftId()
                || receipt.assetRevision() != saved.assetRevision() || receipt.diamondCost() != saved.diamondCost()) {
            throw new IllegalStateException("特权历史回执与持久键不一致");
        }
        return receipt;
    }

    private String grant(String serverId, String roleId, Offer offer, Slot slot, long now) {
        long ends = rules.renewedEndTime(offer.giftId(), 0, now, clock.zone());
        return shop.grant(serverId, roleId, offer.giftId(), slot, now, ends);
    }

    private RewardGrantResult grantItems(String roleId, List<Reward> rewards, long now) {
        return grants.grant(roleId, rewards, new RewardGrantService.Context(now, 0), ThreadLocalRandom.current());
    }

    private int requireRole(String serverId, String roleId, boolean lock) {
        int level = shop.roleLevel(serverId, roleId, lock);
        if (level < 1) {
            throw reject("PRIVILEGE_UNAVAILABLE", "当前角色无法进入特权商城");
        }
        return level;
    }

    private void requirePurchasable(String roleId, Offer offer, Slot slot, int level, long now) {
        if (level < offer.minLevel()) {
            throw reject("PRIVILEGE_UNAVAILABLE", "角色等级未达到该特权的购买条件");
        }
        if (slot != null && slot.pendingOrderId() != null) {
            throw reject("PRIVILEGE_PAYMENT_PENDING", "该特权已有一笔未结订单");
        }
        if (alreadyHeld(gifts.held(roleId), offer.giftId(), slot, now)) {
            throw reject("PRIVILEGE_ALREADY_OWNED", "已拥有该特权");
        }
    }

    private static boolean alreadyHeld(List<Gift> held, int giftId, Slot slot, long now) {
        if (giftId == DRAGON) {
            return held.stream().anyMatch(gift -> gift.giftId() == DRAGON && gift.activeAt(now));
        }
        String managed = slot == null ? null : slot.giftRecordId();
        // 旧 V20 仅能触发挂机收益，100610 必须防止与旧有效记录重复相加。
        return held.stream().anyMatch(gift -> gift.giftId() == giftId
                && (giftId == 100610 ? gift.endsAtSeconds() == 0 || now <= gift.endsAtSeconds()
                    : gift.recordId().equals(managed) && unexpired(gift, now)));
    }

    private static boolean unexpired(Gift gift, long now) {
        return gift.endsAtSeconds() == 0 || now < gift.endsAtSeconds();
    }

    private static Offer requireOffer(int giftId, boolean cash) {
        return OFFERS.stream().filter(offer -> offer.giftId() == giftId && offer.cash() == cash)
                .findFirst().orElseThrow(() -> reject("PRIVILEGE_UNAVAILABLE", "该特权不可通过当前方式购买"));
    }

    private static SocketRejectedException reject(String code, String message) {
        return new SocketRejectedException(code, message, false);
    }
}
