/**
 * 每日首充与日周月礼包的只读规则。启动入口装载服务端配置并沿发奖和开箱领域校验所有轮次。
 * 商业化目录读取唯一报价，活动服务读取当前轮次资格和奖励。角色进度、时间和订单快照由调用方持有。
 */
package com.funsgamex.mxzg.commerce;

import com.funsgamex.mxzg.inventory.BagChoiceRules;
import com.funsgamex.mxzg.inventory.BagRandomBoxRules;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;

@Component
public final class CommercePackRules {
    private static final String RULES_PATH = "gameplay/commerce-pack-rules.json";
    private static final String PRODUCT_PREFIX = "limited_pack_";
    private static final long MAX_PRICE_MINOR = 100_000_000L;
    private static final int RANDOM_USE_TYPE = 1;
    private static final int CHOICE_USE_TYPE = 3;
    private static final int DAILY_PURCHASE_TURNS = 150;
    private static final List<Long> DAILY_PURCHASE_THRESHOLDS = List.of(600L, 3000L, 6800L);

    private record Shelf(int days, int turns, Set<Integer> allowedSkus) {}

    /** 上架白名单属于发奖闭环门禁，改动运行配置也不能启用未通过验收的商品。 */
    private static final Map<String, Shelf> SHELVES = Map.of(
            "DAILY", new Shelf(1, 90, Set.of(32, 33, 34, 35)),
            "WEEKLY", new Shelf(7, 5, Set.of(201, 202, 203, 204, 207, 208, 210, 211, 212, 213, 214, 215)),
            "MONTHLY", new Shelf(30, 3, Set.of(401, 402, 403, 404, 406, 407, 410)));

    private record Configuration(String version, String currency, PurchaseConfig dailyPurchase,
                                 List<Reward> freeGiftRewards, List<PeriodConfig> periods) {}

    private record PurchaseConfig(int unlockLevel, int turnCount, List<PurchaseTheme> themes) {}

    private record PurchaseTheme(int fromTurn, int throughTurn, List<Tier> tiers) {}

    private record PeriodConfig(String periodType, int days, int turnCount, List<ProductConfig> offers) {}

    private record ProductConfig(int skuId, long priceMinor, int appearLevel, List<OfferTheme> themes) {}

    private record OfferTheme(int fromTurn, int throughTurn, int sortOrder, int limit, int discount,
                              List<Reward> rewards) {}

    private record Period(int days, List<List<Offer>> turns) {}

    public record ProductQuote(String productId, int skuId, long priceMinor, int appearLevel, String periodType) {}

    public record Offer(String productId, int skuId, int sortOrder, int appearLevel, long priceMinor, String currency,
                        int limit, String discountTag, String bonusMultiplierText, List<Reward> rewards) {}

    public record Tier(int tierId, long requiredMinor, List<Reward> rewards) {}

    private final String version;
    private final String currency;
    private final int dailyPurchaseUnlockLevel;
    private final List<List<Tier>> dailyPurchaseTurns;
    private final List<Reward> freeGiftRewards;
    private final List<ProductQuote> products;
    private final Map<String, Period> periods;

    /** 应用启动时核对所有奖励及箱子候选，坏配置直接阻断礼包与目录装配。 */
    @Autowired
    public CommercePackRules(ObjectMapper mapper, RewardGrantService grants, BagRandomBoxRules randomBoxes,
            BagChoiceRules choiceBoxes) {
        this(mapper, new ClassPathResource(RULES_PATH), grants, randomBoxes, choiceBoxes);
    }

    /** 独立资源入口用于验证损坏配置能在应用启动前被拒绝。 */
    CommercePackRules(ObjectMapper mapper, Resource resource, RewardGrantService grants, BagRandomBoxRules randomBoxes,
            BagChoiceRules choiceBoxes) {
        var config = read(mapper, resource);
        require(config != null && config.version() != null && config.version().matches("v105-[0-9a-f]{16}")
                && "CNY".equals(config.currency()), "版本或币种");
        var itemUses = loadItemUses(mapper);
        Consumer<List<Reward>> validateRewards = plan -> validateRewards(plan, grants, randomBoxes, choiceBoxes,
                itemUses, new HashSet<>());

        version = config.version();
        currency = config.currency();
        dailyPurchaseTurns = validatePurchase(config.dailyPurchase(), validateRewards);
        dailyPurchaseUnlockLevel = config.dailyPurchase().unlockLevel();
        require(List.of(new Reward(900701, 1)).equals(config.freeGiftRewards()), "每日免费礼盒");
        validateRewards.accept(config.freeGiftRewards());
        freeGiftRewards = List.copyOf(config.freeGiftRewards());

        var productsById = new LinkedHashMap<String, ProductQuote>();
        var periodIndex = new HashMap<String, Period>();
        for (var period : nonempty(config.periods(), "礼包周期")) {
            require(period.periodType() != null && !periodIndex.containsKey(period.periodType()), "礼包周期重复或缺失");
            periodIndex.put(period.periodType(), validatePeriod(period, validateRewards, productsById));
        }
        require(periodIndex.keySet().equals(SHELVES.keySet()), "礼包周期不全");
        products = List.copyOf(productsById.values());
        periods = Map.copyOf(periodIndex);
    }

    public String version() {
        return version;
    }

    public String currency() {
        return currency;
    }

    public int dailyPurchaseUnlockLevel() {
        return dailyPurchaseUnlockLevel;
    }

    public int dailyPurchaseTurnCount() {
        return dailyPurchaseTurns.size();
    }

    public List<Reward> freeGiftRewards() {
        return freeGiftRewards;
    }

    public List<ProductQuote> products() {
        return products;
    }

    public int turnCount(String periodType) {
        return period(periodType).turns().size();
    }

    public int periodDays(String periodType) {
        return period(periodType).days();
    }

    /** 一基轮次超出配置时复用末轮主题，调用方继续使用真实的周期键和截止时间。 */
    public List<Tier> tiers(int turnIndex) {
        return theme(dailyPurchaseTurns, turnIndex);
    }

    /** 返回该轮次的在售配置，玩家等级与限购资格由活动服务校验。 */
    public List<Offer> offers(String periodType, int turnIndex) {
        return theme(period(periodType).turns(), turnIndex);
    }

    private Period period(String periodType) {
        var period = periodType == null ? null : periods.get(periodType);
        if (period == null) {
            throw new IllegalArgumentException("未知礼包周期：" + periodType);
        }
        return period;
    }

    private static <T> List<T> theme(List<List<T>> turns, int turnIndex) {
        if (turnIndex < 1) {
            throw new IllegalArgumentException("活动轮次必须为正");
        }
        return turns.get(Math.min(turnIndex, turns.size()) - 1);
    }

    /** 同一天的三档顺序、金额、门禁固定，各主题覆盖且只覆盖一次配置轮次。 */
    private static List<List<Tier>> validatePurchase(PurchaseConfig config, Consumer<List<Reward>> validateRewards) {
        require(config != null && config.unlockLevel() == 10 && config.turnCount() == DAILY_PURCHASE_TURNS,
                "每日首充门禁或轮数");
        var turns = new ArrayList<List<Tier>>();
        for (var theme : nonempty(config.themes(), "每日首充主题")) {
            require(theme.fromTurn() == turns.size() + 1 && theme.throughTurn() >= theme.fromTurn()
                    && theme.throughTurn() <= config.turnCount(), "每日首充轮次覆盖");
            var tiers = new ArrayList<Tier>();
            var configured = nonempty(theme.tiers(), "每日首充档位");
            require(configured.size() == DAILY_PURCHASE_THRESHOLDS.size(), "每日首充档位数量");
            for (int index = 0; index < configured.size(); index++) {
                var tier = configured.get(index);
                require(tier.tierId() == index + 1 && tier.requiredMinor() == DAILY_PURCHASE_THRESHOLDS.get(index),
                        "每日首充档位金额");
                validateRewards.accept(tier.rewards());
                tiers.add(new Tier(tier.tierId(), tier.requiredMinor(), List.copyOf(tier.rewards())));
            }
            var immutableTiers = List.copyOf(tiers);
            for (int turn = theme.fromTurn(); turn <= theme.throughTurn(); turn++) {
                turns.add(immutableTiers);
            }
        }
        require(turns.size() == config.turnCount(), "每日首充末轮缺失");
        return List.copyOf(turns);
    }

    /** 启动时展开轮次主题并交叉核对完整货架、等级、顺序和所有真实奖励。 */
    private Period validatePeriod(PeriodConfig config, Consumer<List<Reward>> validateRewards,
            Map<String, ProductQuote> productsById) {
        String kind = config.periodType();
        var shelf = SHELVES.get(kind);
        require(shelf != null && config.days() == shelf.days() && config.turnCount() == shelf.turns(),
                kind + " 周期天数或轮数");
        var turns = new ArrayList<List<Offer>>();
        for (int turn = 0; turn < shelf.turns(); turn++) {
            turns.add(new ArrayList<>());
        }
        var seen = new HashSet<Integer>();
        for (var product : nonempty(config.offers(), kind + " 货架")) {
            int sku = product.skuId();
            require(shelf.allowedSkus().contains(sku) && seen.add(sku), kind + " 未授权或重复 SKU " + sku);
            require(product.priceMinor() > 0 && product.priceMinor() <= MAX_PRICE_MINOR
                    && product.appearLevel() == appearLevel(sku), kind + " 价格或等级 " + sku);
            String id = PRODUCT_PREFIX + sku;
            require(productsById.putIfAbsent(id, new ProductQuote(id, sku, product.priceMinor(),
                    product.appearLevel(), kind)) == null, "现金商品 ID 重复 " + id);
            int nextTurn = firstTurn(sku);
            for (var theme : nonempty(product.themes(), id + " 主题")) {
                require(theme.fromTurn() == nextTurn && theme.throughTurn() >= nextTurn
                        && theme.throughTurn() <= shelf.turns(), id + " 轮次覆盖");
                nextTurn = theme.throughTurn() + 1;
                var offer = validateOffer(kind, id, product, theme, validateRewards);
                for (int turn = theme.fromTurn(); turn <= theme.throughTurn(); turn++) {
                    turns.get(turn - 1).add(offer);
                }
            }
            require(nextTurn == shelf.turns() + 1, id + " 末轮缺失");
        }
        require(seen.equals(shelf.allowedSkus()), kind + " 白名单货架不全");
        return new Period(config.days(), turns.stream().map(turn -> sortedOffers(kind, turn)).toList());
    }

    private Offer validateOffer(String kind, String id, ProductConfig product, OfferTheme theme,
            Consumer<List<Reward>> validateRewards) {
        boolean monthly = "MONTHLY".equals(kind);
        require(theme.sortOrder() > 0 && theme.limit() > 0
                && (!"DAILY".equals(kind) || theme.limit() == 1)
                && (monthly ? theme.discount() > 0 && theme.discount() < 100 : theme.discount() == 0),
                id + " 排序、限购或折扣");
        validateRewards.accept(theme.rewards());
        return new Offer(id, product.skuId(), theme.sortOrder(), product.appearLevel(), product.priceMinor(),
                currency, theme.limit(), monthly ? Integer.toString(theme.discount()) : "",
                monthly ? "1.5倍" : "", List.copyOf(theme.rewards()));
    }

    private static List<Offer> sortedOffers(String kind, List<Offer> offers) {
        offers.sort(Comparator.comparingInt(Offer::sortOrder));
        for (int index = 0; index < offers.size(); index++) {
            require(offers.get(index).sortOrder() == index + 1, kind + " 货架顺序缺失或重复");
        }
        return List.copyOf(offers);
    }

    private static int firstTurn(int sku) {
        return switch (sku) {
            case 210, 212, 213, 214, 215 -> 5;
            case 211 -> 4;
            case 410 -> 2;
            default -> 1;
        };
    }

    private static int appearLevel(int sku) {
        return switch (sku) {
            case 208 -> 80;
            case 210 -> 60;
            case 211 -> 100;
            default -> 1;
        };
    }

    /** 预检直接发奖以及每一种可能的开箱产物，已识别的箱子缺候选或有循环即拒绝启动。 */
    private static void validateRewards(List<Reward> plan, RewardGrantService grants, BagRandomBoxRules randomBoxes,
            BagChoiceRules choiceBoxes, Map<Integer, Integer> itemUses, Set<Integer> ancestors) {
        nonempty(plan, "发奖计划");
        grants.requireSupportedPlan(plan);
        for (var reward : plan) {
            int itemId = reward.itemId();
            var useType = itemUses.get(itemId);
            require(useType != null, "奖励道具缺失 " + itemId);
            if (useType != RANDOM_USE_TYPE && useType != CHOICE_USE_TYPE) {
                continue;
            }
            require(ancestors.add(itemId), "开箱产物循环 " + itemId);
            var options = useType == RANDOM_USE_TYPE ? randomBoxes.rewardOptions(itemId) : choiceBoxes.rewardOptions(itemId);
            for (var option : nonempty(options, "箱子缺少可兑换产物 " + itemId)) {
                validateRewards(option, grants, randomBoxes, choiceBoxes, itemUses, ancestors);
            }
            ancestors.remove(itemId);
        }
    }

    /** 复用发奖服务同源物品表识别使用类型，防止能入库但没有兑换路由的箱子通过。 */
    private static Map<Integer, Integer> loadItemUses(ObjectMapper mapper) {
        var resource = new ClassPathResource("gameplay/item.json");
        try (var input = resource.getInputStream()) {
            var result = new HashMap<Integer, Integer>();
            for (var row : mapper.readTree(input).path("rows")) {
                result.put(row.path("idx").asInt(), row.path("use_type").asInt());
            }
            require(!result.isEmpty(), "共享物品表缺失");
            return Map.copyOf(result);
        } catch (IOException error) {
            throw new IllegalStateException("礼包配置无法加载共享物品表", error);
        }
    }

    private static Configuration read(ObjectMapper mapper, Resource resource) {
        try (var input = resource.getInputStream()) {
            return mapper.readerFor(Configuration.class).without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).readValue(input);
        } catch (IOException error) {
            throw new IllegalStateException("礼包配置无法读取", error);
        }
    }

    private static <T> List<T> nonempty(List<T> items, String description) {
        require(items != null && !items.isEmpty() && items.stream().noneMatch(item -> item == null), description);
        return items;
    }

    private static void require(boolean valid, String description) {
        if (!valid) {
            throw new IllegalStateException("礼包配置无效：" + description);
        }
    }
}
