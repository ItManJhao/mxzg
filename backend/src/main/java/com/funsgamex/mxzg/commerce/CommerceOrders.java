/** 商业化用例入口：按认证角色报价、下单、持久化验单结果、原子发货和断线补单。 */
package com.funsgamex.mxzg.commerce;

import static com.funsgamex.mxzg.commerce.CommerceCatalog.MAX_WIRE_INTEGER;
import static com.funsgamex.mxzg.commerce.CommerceCatalog.FUND;
import static com.funsgamex.mxzg.commerce.CommerceCatalog.HERO_FASHION;
import static com.funsgamex.mxzg.commerce.CommerceCatalog.HERO_PASS;
import static com.funsgamex.mxzg.commerce.CommerceCatalog.HERO_PRAYER;
import static com.funsgamex.mxzg.commerce.CommerceCatalog.LIMITED_PACK;
import static com.funsgamex.mxzg.commerce.CommerceCatalog.PRIVILEGE_GIFT;
import static com.funsgamex.mxzg.commerce.CommerceCatalog.TRIGGER_GIFT;
import static com.funsgamex.mxzg.commerce.CommerceCatalog.cashGiftId;
import static java.nio.charset.StandardCharsets.UTF_8;

import com.funsgamex.mxzg.commerce.CommerceOrderRepository.Position;
import com.funsgamex.mxzg.commerce.CommerceOrderRepository.RoleState;
import com.funsgamex.mxzg.commerce.CommerceOrderRepository.StoredOrder;
import com.funsgamex.mxzg.commerce.PaymentVerifier.ExpectedOrder;
import com.funsgamex.mxzg.commerce.PaymentVerifier.PaymentOutcome;
import com.funsgamex.mxzg.commerce.PaymentVerifier.PaymentProof;
import com.funsgamex.mxzg.commerce.PaymentVerifier.VerifiedPayment;
import com.funsgamex.mxzg.commerce.firstrecharge.FirstRechargeService;
import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryService;
import com.funsgamex.mxzg.commerce.retention.RetentionService;
import com.funsgamex.mxzg.commerce.fund.FundService;
import com.funsgamex.mxzg.commerce.heropass.HeroPassService;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardService;
import com.funsgamex.mxzg.commerce.packs.CommercePacksService;
import com.funsgamex.mxzg.commerce.triggergift.TriggerGiftService;
import com.funsgamex.mxzg.hero.HeroPrayerEntitlement;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.network.SocketRejection;
import com.funsgamex.mxzg.privilege.PrivilegeShopService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Notice;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class CommerceOrders {
    private static final Logger LOG = LoggerFactory.getLogger(CommerceOrders.class);
    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 50;
    private static final int MAX_KEY_BYTES = 128;
    private static final Pattern ORDER_ID = Pattern.compile("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}");

    public enum OrderStatus { PENDING, PAID, FULFILLED, FAILED, CANCELLED }

    public record CatalogData(String catalogVersion, List<ProductData> products, long totalRecharge,
                              boolean sandboxEnabled) {}

    public record ProductData(String productId, String category, String currency, long priceMinor, long baseDiamonds,
                              long firstBonusDiamonds, boolean firstBonusAvailable, long rechargeCredit, int minLevel) {}

    public record OrderData(String orderId, String productId, String category, String catalogVersion,
                            String channelScope, String channelSku, String currency, long priceMinor,
                            long baseDiamonds, long firstBonusDiamonds, long rechargeCredit, OrderStatus status,
                            long createdAt, Long paidAt, Long fulfilledAt, String sandboxToken, ReceiptData receipt) {
        /** 订单诊断不记录沙盒凭证。 */
        @Override
        public String toString() {
            return "OrderData[orderId=" + orderId + ", status=" + status + "]";
        }
    }

    public record ReceiptData(String orderId, String receiptId, String roleId, String serverId, String productId,
                              long actualBaseDiamonds, long actualBonusDiamonds, long rechargeCredit,
                              long totalRecharge, long assetRevision, String category, Notice notice) {}

    public record SyncData(List<OrderData> orders, List<ReceiptData> receipts, String nextCursor, long totalRecharge) {}

    /** 限时活动在发货事务内读取实付分与支付毫秒，原订单回执仅在提交后交付。 */
    public record OrderFulfilled(ReceiptData receipt, String currency, long priceMinor, long paidAtMs) {}

    private record Fulfillment(OrderData order, boolean diarySettlementDue) {}

    /** 业务拒绝沿用认证通道的错误信封。 */
    public static final class Rejected extends RuntimeException implements SocketRejection {
        private final String code;

        public Rejected(String code, String message) {
            super(message);
            this.code = code;
        }

        @Override
        public String code() {
            return code;
        }

        @Override
        public boolean retryable() {
            return false;
        }
    }

    private final CommerceCatalog catalog;
    private final CommerceOrderRepository repository;
    private final RoleRepository roles;
    private final AssetSyncService assetSync;
    private final ApplicationEventPublisher events;
    private final FirstRechargeService firstRecharge;
    private final MonthCardService monthCards;
    private final PrivilegeShopService privilegeShop;
    private final FundService funds;
    private final CommercePacksService packs;
    private final TriggerGiftService triggerGifts;
    private final HeroPassService heroPass;
    private final HeroPrayerEntitlement heroPrayer;
    private final FashionShopService fashionShop;
    private final AdventureDiaryService adventureDiary;
    private final RetentionService retention;
    private final RewardFeedbackService feedback;
    private final GameClock clock;
    private final TransactionTemplate transaction;
    private final TransactionTemplate withoutTransaction;
    private final SecureRandom random = new SecureRandom();

    /** 每次确认付款和每次发货各自提交，发货失败后保留已经落盘的 PAID 记录。 */
    public CommerceOrders(CommerceCatalog catalog, CommerceOrderRepository repository, RoleRepository roles,
                          AssetSyncService assetSync, PlatformTransactionManager manager,
                          ApplicationEventPublisher events, FirstRechargeService firstRecharge,
                          MonthCardService monthCards, PrivilegeShopService privilegeShop, FundService funds,
                          CommercePacksService packs, TriggerGiftService triggerGifts, HeroPassService heroPass,
                          HeroPrayerEntitlement heroPrayer, AdventureDiaryService adventureDiary, RetentionService retention,
                          FashionShopService fashionShop, RewardFeedbackService feedback, GameClock clock) {
        this.catalog = catalog;
        this.repository = repository;
        this.roles = roles;
        this.assetSync = assetSync;
        this.events = events;
        this.firstRecharge = firstRecharge;
        this.monthCards = monthCards;
        this.privilegeShop = privilegeShop;
        this.funds = funds;
        this.packs = packs;
        this.triggerGifts = triggerGifts;
        this.heroPass = heroPass;
        this.heroPrayer = heroPrayer;
        this.fashionShop = fashionShop;
        this.adventureDiary = adventureDiary;
        this.retention = retention;
        this.feedback = feedback;
        this.clock = clock;
        transaction = new TransactionTemplate(manager);
        transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        // 已由角色行串行化同角色写入，查询尚不存在的历史键时避免不同角色之间的间隙锁。
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        withoutTransaction = new TransactionTemplate(manager);
        withoutTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_NOT_SUPPORTED);
    }

    /** 登录角色只看到当前等级和当前渠道可购买的商品。目录首购状态只是查询时的快照。 */
    public CatalogData catalog(String serverId, String roleId, boolean sandboxEnabled) {
        return transaction.execute(status -> {
            var role = requireRole(serverId, roleId, true);
            var consumedBonuses = repository.usedFirstBonuses(serverId, roleId);
            String scope = scope(sandboxEnabled);
            var products = catalog.products().stream()
                    // 限购礼包、英雄战令和永久皮肤店分别在玩法状态提供报价。
                    .filter(product -> !LIMITED_PACK.equals(product.category()) && !TRIGGER_GIFT.equals(product.category())
                            && !HERO_PASS.equals(product.category()) && !HERO_FASHION.equals(product.category()))
                    .filter(product -> product.minLevel() <= role.level() && product.channelSkus().containsKey(scope))
                    .map(product -> new ProductData(product.productId(), product.category(), product.currency(),
                            product.priceMinor(), product.baseDiamonds(), product.firstBonusDiamonds(),
                            product.firstBonusDiamonds() > 0 && !consumedBonuses.contains(product.productId()),
                            product.rechargeCredit(), product.minLevel()))
                    .toList();
            return new CatalogData(catalog.version(), products, role.totalRecharge(), sandboxEnabled);
        });
    }

    /** 角色锁内先处理请求重放，新单写入后同事务校验并预留现金特权。 */
    public OrderData createOrder(String serverId, String roleId, String productId, String catalogVersion,
                                 String requestId, boolean sandboxEnabled) {
        return createOrder(serverId, roleId, productId, catalogVersion, requestId, sandboxEnabled, null);
    }

    /** 限时礼包请求另绑定当前报价世代，旧商品的下单和幂等摘要保持兼容。 */
    public OrderData createOrder(String serverId, String roleId, String productId, String catalogVersion,
                                 String requestId, boolean sandboxEnabled, String offerId) {
        byte[] requestKey = encodeKey(requestId);
        if (requestKey == null || !CommerceCatalog.isProductId(productId) || !CommerceCatalog.isIdentifier(catalogVersion)) {
            throw rejected("COMMERCE_INVALID_REQUEST", "商品、目录版本或下单请求标识无效");
        }
        boolean triggerGift = productId.startsWith(CommerceCatalog.TRIGGER_GIFT_PREFIX);
        if (triggerGift ? offerId == null || !ORDER_ID.matcher(offerId).matches() : offerId != null) {
            throw rejected("COMMERCE_INVALID_REQUEST", "限时礼包报价标识无效");
        }
        String digest = digest(productId, catalogVersion, offerId);
        return transaction.execute(status -> {
            var role = requireRole(serverId, roleId, true);
            var existing = repository.byRequest(serverId, roleId, requestKey);
            if (existing != null) {
                if (!existing.requestDigest().equals(digest)) {
                    throw rejected("COMMERCE_REQUEST_CONFLICT", "下单请求标识已用于其他报价");
                }
                return existing.data();
            }
            if (!catalog.version().equals(catalogVersion)) {
                throw rejected("COMMERCE_CATALOG_STALE", "商品目录版本已变更");
            }
            String scope = scope(sandboxEnabled);
            var product = catalog.product(productId);
            // 皮肤店需区分仅缺等级、仅缺天数及同时不足，留到预占时统一判断。
            if (product == null || !product.channelSkus().containsKey(scope)
                    || (!HERO_FASHION.equals(product.category()) && product.minLevel() > role.level())) {
                throw rejected("COMMERCE_PRODUCT_UNAVAILABLE", "当前角色无法购买该商品");
            }
            long createdAt = clock.millis();
            var order = new OrderData(UUID.randomUUID().toString(), productId, product.category(), catalogVersion,
                    scope, product.channelSkus().get(scope), product.currency(), product.priceMinor(),
                    product.baseDiamonds(), product.firstBonusDiamonds(), product.rechargeCredit(), OrderStatus.PENDING,
                    createdAt, null, null, sandboxEnabled ? sandboxToken() : null, null);
            repository.insert(serverId, roleId, requestKey, digest, order);
            if (PRIVILEGE_GIFT.equals(order.category())) {
                privilegeShop.reserveCash(serverId, roleId, cashGiftId(order.productId()), order.orderId());
            } else if (FUND.equals(order.category())) {
                funds.reserveCash(serverId, roleId, order.productId(), order.orderId());
            } else if (LIMITED_PACK.equals(order.category())) {
                packs.reserveCash(serverId, roleId, order.productId(), order.orderId(), createdAt);
            } else if (TRIGGER_GIFT.equals(order.category())) {
                triggerGifts.reserveCash(serverId, roleId, productId, offerId, order.orderId(), createdAt);
            } else if (HERO_PASS.equals(order.category())) {
                var offer = heroPass.quoteCash(serverId, roleId, role.level(), createdAt);
                try {
                    repository.reserveHeroPass(serverId, roleId, order, offer);
                } catch (DuplicateKeyException failure) {
                    throw rejected("COMMERCE_HERO_PASS_LIMIT", "该赛季已有待付款或已购买的进阶订单");
                }
            } else if (HERO_PRAYER.equals(order.category())) {
                heroPrayer.reserveCash(roleId, order.orderId(), createdAt);
            } else if (HERO_FASHION.equals(order.category())) {
                fashionShop.reserve(roleId, order);
            }
            return order;
        });
    }

    /** 验单在数据库事务外完成，成功付款先提交 PAID，再开启独立发货事务。 */
    public OrderData applyVerifiedPayment(String serverId, String roleId, String orderId, PaymentVerifier verifier,
                                          PaymentProof proof) {
        requireOrderId(orderId);
        var order = transaction.execute(status -> requireOrder(serverId, roleId, orderId, false).data());
        var expected = new ExpectedOrder(orderId, serverId, roleId, order.channelScope(), order.channelSku(),
                order.currency(), order.priceMinor(), order.sandboxToken());
        var payment = withoutTransaction.execute(status -> verifier.verify(expected, proof));
        requireMatchingPayment(expected, payment);
        var recorded = recordVerifiedPayment(serverId, roleId, payment);
        if (payment.outcome() == PaymentOutcome.PAID && recorded.status() == OrderStatus.PAID) {
            return fulfillPaidOrder(serverId, roleId, orderId);
        }
        return recorded;
    }

    /** 先分批续办当前角色的所有遗留 PAID，再按游标或订单号返回一致的已提交快照。 */
    public SyncData syncOrders(String serverId, String roleId, String orderId, int limit, String cursor) {
        boolean hasOrder = orderId != null && !orderId.isEmpty();
        Position position = parseCursor(cursor);
        if (limit < 0 || limit > MAX_PAGE_SIZE || (hasOrder && position != null)) {
            throw rejected("COMMERCE_INVALID_REQUEST", "订单分页参数无效");
        }
        if (hasOrder) {
            requireOrderId(orderId);
        }
        int pageSize = limit == 0 ? DEFAULT_PAGE_SIZE : limit;
        transaction.executeWithoutResult(status -> {
            if (hasOrder) {
                requireOrder(serverId, roleId, orderId, false);
            }
            requireRole(serverId, roleId, false);
        });
        repairPaidOrders(serverId, roleId);
        return transaction.execute(status -> {
            var role = requireRole(serverId, roleId, true);
            var orders = hasOrder ? List.of(requireOrder(serverId, roleId, orderId, false).data())
                    : repository.page(serverId, roleId, position, pageSize + 1, false);
            String nextCursor = null;
            if (orders.size() > pageSize) {
                orders = orders.subList(0, pageSize);
                var last = orders.getLast();
                nextCursor = last.createdAt() + ":" + last.orderId();
            }
            var receipts = orders.stream().map(OrderData::receipt).filter(Objects::nonNull).toList();
            return new SyncData(List.copyOf(orders), receipts, nextCursor, role.totalRecharge());
        });
    }

    /** 付款结果逐项匹配服务端冻结报价，到账引用仅接受非空且无损存储的渠道值。 */
    private void requireMatchingPayment(ExpectedOrder expected, VerifiedPayment verified) {
        if (verified == null || verified.outcome() == null || !expected.orderId().equals(verified.orderId())
                || !expected.channelScope().equals(verified.channelScope()) || !expected.channelSku().equals(verified.channelSku())
                || !expected.currency().equals(verified.currency()) || expected.priceMinor() != verified.priceMinor()
                || (verified.outcome() == PaymentOutcome.PAID && (encodeKey(verified.providerPaymentRef()) == null
                    || verified.paidAtMs() <= 0 || verified.paidAtMs() > clock.millis()))) {
            throw rejected("COMMERCE_PAYMENT_INVALID", "支付结果与已冻结的订单不符");
        }
    }

    /** 付款状态与引用独立提交，任何终态都不会被失败或取消凭证反向改写。 */
    private OrderData recordVerifiedPayment(String serverId, String roleId, VerifiedPayment verified) {
        try {
            return transaction.execute(status -> {
                requireRole(serverId, roleId, true);
                var current = requireOrder(serverId, roleId, verified.orderId(), true);
                var order = current.data();
                byte[] reference = verified.outcome() == PaymentOutcome.PAID ? encodeKey(verified.providerPaymentRef()) : null;
                if (order.status() != OrderStatus.PENDING) {
                    if (reference != null && !Arrays.equals(reference, current.providerPaymentRef())) {
                        throw rejected("COMMERCE_PAYMENT_CONFLICT", "当前订单状态与该支付引用冲突");
                    }
                    return order;
                }
                OrderStatus result = switch (verified.outcome()) {
                    case PAID -> OrderStatus.PAID;
                    case FAILED -> OrderStatus.FAILED;
                    case CANCELLED -> OrderStatus.CANCELLED;
                };
                Long paidAt = result == OrderStatus.PAID ? verified.paidAtMs() : null;
                if (paidAt != null) {
                    if (paidAt < order.createdAt()) {
                        throw rejected("COMMERCE_PAYMENT_INVALID", "验真付款时间早于订单创建时间");
                    }
                    if (LIMITED_PACK.equals(order.category())) {
                        packs.validatePaymentTime(serverId, roleId, order.productId(), order.orderId(), paidAt);
                    } else if (TRIGGER_GIFT.equals(order.category())) {
                        triggerGifts.validatePaymentTime(serverId, roleId, order.productId(), order.orderId(), paidAt);
                    } else if (HERO_PASS.equals(order.category())) {
                        var offer = repository.requireHeroPassPurchase(serverId, roleId, order.orderId());
                        if (paidAt < offer.startsAtMs() || paidAt >= offer.endsAtMs()) {
                            throw rejected("COMMERCE_HERO_PASS_PAYMENT_OUTSIDE_WINDOW", "验真付款时间超出战令赛季");
                        }
                    }
                }
                long now = clock.millis();
                repository.recordPayment(order.orderId(), result, reference, paidAt, now);
                if (result != OrderStatus.PAID && PRIVILEGE_GIFT.equals(order.category())) {
                    privilegeShop.releaseCash(serverId, roleId, cashGiftId(order.productId()), order.orderId());
                } else if (result != OrderStatus.PAID && FUND.equals(order.category())) {
                    funds.releaseCash(serverId, roleId, order.productId(), order.orderId());
                } else if (result != OrderStatus.PAID && LIMITED_PACK.equals(order.category())) {
                    packs.releaseCash(serverId, roleId, order.productId(), order.orderId());
                } else if (result != OrderStatus.PAID && TRIGGER_GIFT.equals(order.category())) {
                    triggerGifts.releaseCash(serverId, roleId, order.productId(), order.orderId());
                } else if (result != OrderStatus.PAID && HERO_PASS.equals(order.category())) {
                    repository.releaseHeroPass(order.orderId(), now);
                } else if (result != OrderStatus.PAID && HERO_PRAYER.equals(order.category())) {
                    heroPrayer.releaseCash(roleId, order.orderId(), now);
                } else if (result != OrderStatus.PAID && HERO_FASHION.equals(order.category())) {
                    fashionShop.release(roleId, order.orderId());
                }
                return requireOrder(serverId, roleId, verified.orderId(), false).data();
            });
        } catch (DuplicateKeyException failure) {
            throw rejected("COMMERCE_PAYMENT_CONFLICT", "该支付引用已经用于其他订单");
        }
    }

    /** 发货依次锁角色、订单、商品历史和玩法权益。到账失败整体回滚并保留 PAID。 */
    private OrderData fulfillPaidOrder(String serverId, String roleId, String orderId) {
        try {
            var fulfillment = transaction.execute(status -> {
                var role = requireRole(serverId, roleId, true);
                var order = requireOrder(serverId, roleId, orderId, true).data();
                if (order.status() != OrderStatus.PAID) {
                    return new Fulfillment(order, false);
                }
                var history = repository.lockHistory(serverId, roleId, order.productId());
                String firstBonusOrderId = history == null ? null : history.firstBonusOrderId();
                long bonus = 0;
                if (firstBonusOrderId == null && order.firstBonusDiamonds() > 0) {
                    bonus = order.firstBonusDiamonds();
                    firstBonusOrderId = orderId;
                }
                long totalRecharge = requireWireRange(Math.addExact(role.totalRecharge(), order.rechargeCredit()));
                long diamonds = Math.addExact(order.baseDiamonds(), bonus);
                requireWireRange(Math.incrementExact(role.assetRevision()));
                long now = clock.millis();
                repository.recordHistory(serverId, roleId, order.productId(), history, firstBonusOrderId, now);
                String receiptId = UUID.randomUUID().toString();
                Notice notice = null;
                RewardGrantResult cashRewards = null;
                var cashMode = RewardFeedbackService.Mode.SILENT;
                if (PRIVILEGE_GIFT.equals(order.category())) {
                    int giftId = cashGiftId(order.productId());
                    cashRewards = privilegeShop.fulfillCash(serverId, roleId, giftId, orderId);
                    if (giftId == 100900) {
                        cashMode = RewardFeedbackService.Mode.POPUP;
                    }
                } else if (FUND.equals(order.category())) {
                    notice = funds.fulfillCash(serverId, roleId, order.productId(), orderId, receiptId);
                } else if (LIMITED_PACK.equals(order.category())) {
                    notice = packs.fulfillCash(serverId, roleId, order.productId(), orderId, receiptId);
                } else if (TRIGGER_GIFT.equals(order.category())) {
                    notice = triggerGifts.fulfillCash(serverId, roleId, order.productId(), orderId, receiptId);
                } else if (HERO_PASS.equals(order.category())) {
                    var offer = repository.requireHeroPassPurchase(serverId, roleId, orderId);
                    notice = heroPass.fulfillCash(serverId, roleId, receiptId, offer, order.paidAt(), now);
                } else if (HERO_PRAYER.equals(order.category())) {
                    heroPrayer.fulfillCash(roleId, orderId, now);
                } else if (HERO_FASHION.equals(order.category())) {
                    cashRewards = fashionShop.fulfill(roleId, order, now);
                    cashMode = RewardFeedbackService.Mode.POPUP;
                }
                if (order.rechargeCredit() > 0) {
                    repository.updateRecharge(serverId, roleId, totalRecharge);
                }
                // 道具和钱包共用一次资产版本登记；无钻石的权益变更直接登记。
                if (diamonds > 0) {
                    requireWireRange(roles.creditCurrency(roleId, 0, diamonds).diamondsAfter());
                } else {
                    assetSync.changed(roleId);
                }
                long revision = roles.revision(roleId);
                if (notice == null && (diamonds > 0 || cashRewards != null)) {
                    notice = cashRewardNotice(receiptId, roleId, revision, diamonds, cashRewards, cashMode);
                }
                var receipt = new ReceiptData(orderId, receiptId, roleId, serverId, order.productId(),
                        order.baseDiamonds(), bonus, order.rechargeCredit(), totalRecharge, revision, order.category(), notice);
                repository.complete(receipt, now);
                firstRecharge.recordQualifiedTiers(serverId, roleId, orderId, role.totalRecharge(), totalRecharge);
                if (order.rechargeCredit() > 0) {
                    monthCards.recordFulfilledOrder(serverId, roleId, orderId, order.rechargeCredit());
                }
                boolean diarySettlementDue = false;
                retention.recordPayment(serverId, roleId, order.currency(), order.priceMinor(), now);
                if ("CNY".equals(order.currency())) {
                    packs.recordVerifiedPayment(serverId, roleId, order.paidAt(), order.priceMinor());
                    diarySettlementDue = adventureDiary.recordVerifiedPayment(serverId, roleId, order.paidAt(),
                            order.priceMinor(), now);
                }
                events.publishEvent(new OrderFulfilled(receipt, order.currency(), order.priceMinor(), order.paidAt()));
                return new Fulfillment(requireOrder(serverId, roleId, orderId, false).data(), diarySettlementDue);
            });
            // 发货事务释放连接后再尝试补信，满箱或重试失败也不影响订单到账。
            if (fulfillment.diarySettlementDue()) {
                adventureDiary.retrySettlement(serverId, roleId);
            }
            return fulfillment.order();
        } catch (ArithmeticException failure) {
            throw rejected("COMMERCE_ASSET_OVERFLOW", "充值到账超出可保存的资产范围");
        }
    }

    /** 圣龙特权与皮肤店按真实发货明细弹窗，其他现金商品保留原提示。实时推送与补单共用订单回执身份。 */
    private Notice cashRewardNotice(String receiptId, String roleId, long revision, long diamonds,
                                   RewardGrantResult cashRewards, RewardFeedbackService.Mode mode) {
        var items = new ArrayList<RewardFeedbackService.Item>();
        if (diamonds > 0) {
            items.add(new RewardFeedbackService.Item(900002, diamonds));
        }
        if (cashRewards != null) {
            cashRewards.items().stream().filter(item -> item.credited() > 0)
                    .map(item -> new RewardFeedbackService.Item(item.itemId(), item.credited())).forEach(items::add);
            cashRewards.bonuses().stream()
                    .map(item -> new RewardFeedbackService.Item(item.itemId(), item.quantity())).forEach(items::add);
        }
        return feedback.publishItems(receiptId, roleId, revision, mode, items, null);
    }

    /** 已付款订单逐笔独立补发，失败订单保留 PAID，客户端仍可读取账户历史和已提交回执。 */
    private void repairPaidOrders(String serverId, String roleId) {
        Position position = null;
        List<OrderData> batch;
        do {
            Position current = position;
            batch = transaction.execute(status -> repository.page(serverId, roleId, current, MAX_PAGE_SIZE, true));
            for (var order : batch) {
                position = Position.of(order);
                try {
                    fulfillPaidOrder(serverId, roleId, order.orderId());
                } catch (RuntimeException failure) {
                    try {
                        String code = failure instanceof Rejected rejection ? rejection.code() : failure.getClass().getSimpleName();
                        LOG.warn("充值补单暂未发货，订单 {}：{}", order.orderId(), code);
                    } catch (RuntimeException loggingFailure) {
                        // 订单仍为 PAID，保留读取回执与下次续办的机会。
                    }
                }
            }
        } while (batch.size() == MAX_PAGE_SIZE);
    }

    private RoleState requireRole(String serverId, String roleId, boolean lock) {
        var role = repository.role(serverId, roleId, lock);
        if (role == null || role.level() < 1) {
            throw rejected("COMMERCE_ROLE_UNAVAILABLE", "当前区服角色不可用");
        }
        return role;
    }

    private StoredOrder requireOrder(String serverId, String roleId, String orderId, boolean lock) {
        var order = repository.order(serverId, roleId, orderId, lock);
        if (order == null) {
            throw rejected("COMMERCE_ORDER_NOT_FOUND", "当前角色下没有该订单");
        }
        return order;
    }

    private static String scope(boolean sandbox) {
        return sandbox ? CommerceCatalog.SANDBOX_CHANNEL : CommerceCatalog.STANDARD_CHANNEL;
    }

    private String sandboxToken() {
        byte[] entropy = new byte[32];
        random.nextBytes(entropy);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(entropy);
    }

    private static long requireWireRange(long value) {
        if (value < 0 || value > MAX_WIRE_INTEGER) {
            throw rejected("COMMERCE_ASSET_OVERFLOW", "充值到账超出可保存的资产范围");
        }
        return value;
    }

    private static void requireOrderId(String orderId) {
        if (orderId == null || !ORDER_ID.matcher(orderId).matches()) {
            throw rejected("COMMERCE_INVALID_REQUEST", "订单号格式无效");
        }
    }

    private static Position parseCursor(String cursor) {
        if (cursor == null || cursor.isEmpty()) {
            return null;
        }
        int separator = cursor.indexOf(':');
        if (cursor.length() > 56 || separator < 1) {
            throw rejected("COMMERCE_INVALID_REQUEST", "订单分页游标无效");
        }
        String orderId = cursor.substring(separator + 1);
        requireOrderId(orderId);
        try {
            long time = Long.parseLong(cursor, 0, separator, 10);
            if (time >= 0) {
                return new Position(time, orderId);
            }
        } catch (NumberFormatException failure) {
            throw rejected("COMMERCE_INVALID_REQUEST", "订单分页游标无效");
        }
        throw rejected("COMMERCE_INVALID_REQUEST", "订单分页游标无效");
    }

    /** 请求标识与渠道引用统一以可无损编码的原始字节参与数据库防重。 */
    private static byte[] encodeKey(String value) {
        if (value == null || value.length() > MAX_KEY_BYTES || value.isBlank() || !UTF_8.newEncoder().canEncode(value)) {
            return null;
        }
        byte[] bytes = value.getBytes(UTF_8);
        return bytes.length <= MAX_KEY_BYTES ? bytes : null;
    }

    /** 合法标识不含分隔符；旧商品摘要不变，限时礼包另绑定原报价。 */
    private static String digest(String productId, String catalogVersion, String offerId) {
        try {
            var sha = MessageDigest.getInstance("SHA-256");
            String fields = productId + ":" + catalogVersion;
            if (offerId != null) {
                fields += ":" + offerId;
            }
            return HexFormat.of().formatHex(sha.digest(fields.getBytes(UTF_8)));
        } catch (NoSuchAlgorithmException failure) {
            throw new IllegalStateException("SHA-256 摘要不可用", failure);
        }
    }

    private static Rejected rejected(String code, String message) {
        return new Rejected(code, message);
    }
}
