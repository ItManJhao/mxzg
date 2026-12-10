/**
 * 触发礼包的只读上架规则。目录读取报价，礼包服务读取触发门槛、限额和发奖计划。
 * 活跃窗口、角色购买次数和历史订单快照由礼包服务持久化。
 */
package com.funsgamex.mxzg.commerce.triggergift;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;

@Component
public final class TriggerGiftRules {
    public static final int KIND_HERO_STAR = 4;
    public static final int KIND_ROLE_LEVEL = 12;
    public static final int KIND_MAIN_CHAPTER = 13;

    private static final String RULES_PATH = "gameplay/commerce-trigger-gift-rules.json";
    private static final String PRODUCT_PREFIX = "trigger_gift_";
    private static final long TWO_HOURS_MS = 7_200_000L;

    private record Shelf(int tabGroup, Set<Integer> skus) {}

    /** 仅认可完成首批发奖验收的 SKU，规则配置无法扩张上架范围。 */
    private static final Map<Integer, Shelf> SHELVES = Map.of(
            KIND_HERO_STAR, new Shelf(200, Set.of(101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111)),
            KIND_ROLE_LEVEL, new Shelf(201, Set.of(701, 702, 703, 704, 705, 706, 707, 708, 709, 711)),
            KIND_MAIN_CHAPTER, new Shelf(202, Set.of(801, 802, 803, 804, 805, 806, 807, 808, 809, 810)));

    private static final Map<Integer, Integer> TAB_GROUP_OVERRIDES = Map.of(102, 203, 103, 204);

    private record Configuration(String version, String currency, int unlockLevel, List<RuleConfig> rules) {}

    private record RuleConfig(int skuId, int kind, int tabGroup, int sortOrder, int threshold, long durationMs,
                              long priceMinor, boolean once, List<Integer> buyMaxByDay, List<Integer> showMaxByDay,
                              List<Reward> rewards) {}

    public record Rule(String productId, int skuId, int kind, int tabGroup, int sortOrder, long priceMinor,
                       String currency, int threshold, long durationMs, boolean once, List<Integer> buyMaxByDay,
                       List<Integer> showMaxByDay, List<Reward> rewards) {
        /** 开服自然日从 1 开始，D4 起复用末档日购上限。 */
        public int buyMax(int serverDay) {
            return limit(buyMaxByDay, serverDay);
        }

        /** 返回同一有效窗口的可叠加份数上限，日购余额由礼包服务另行校验。 */
        public int showMax(int serverDay) {
            return limit(showMaxByDay, serverDay);
        }

        private static int limit(List<Integer> limits, int serverDay) {
            if (serverDay < 1) {
                throw new IllegalArgumentException("触发礼包需要有效的开服自然日");
            }
            return limits.get(Math.min(serverDay, limits.size()) - 1);
        }
    }

    private final String version;
    private final int unlockLevel;
    private final String currency;
    private final List<Rule> rules;
    private final Map<Integer, Rule> bySku;
    private final Map<String, Rule> byProduct;

    /** 启动时载入单一规则产物，拒绝未知或者缺漏档位和无效奖励条目。 */
    @Autowired
    public TriggerGiftRules(ObjectMapper mapper) {
        this(mapper, new ClassPathResource(RULES_PATH));
    }

    /** 使用独立资源验证配置被篡改时无法装配商品目录。 */
    TriggerGiftRules(ObjectMapper mapper, Resource resource) {
        var config = read(mapper, resource);
        require(config != null && config.version() != null && config.version().matches("v106-[0-9a-f]{16}")
                && "CNY".equals(config.currency()) && config.unlockLevel() == 5, "版本、币种或开放等级");
        require(config.rules() != null, "缺少礼包规则");

        var skuIndex = new HashMap<Integer, Rule>();
        var productIndex = new HashMap<String, Rule>();
        var loaded = new ArrayList<Rule>();
        for (var row : config.rules()) {
            var rule = validate(row, config.currency());
            require(skuIndex.putIfAbsent(rule.skuId(), rule) == null, "重复 SKU " + rule.skuId());
            productIndex.put(rule.productId(), rule);
            loaded.add(rule);
        }
        require(SHELVES.values().stream().allMatch(shelf -> skuIndex.keySet().containsAll(shelf.skus())),
                "上架白名单有缺档");

        version = config.version();
        unlockLevel = config.unlockLevel();
        currency = config.currency();
        rules = List.copyOf(loaded);
        bySku = Map.copyOf(skuIndex);
        byProduct = Map.copyOf(productIndex);
    }

    public String version() {
        return version;
    }

    public int unlockLevel() {
        return unlockLevel;
    }

    public String currency() {
        return currency;
    }

    /** 返回全部允许上架的商品和触发规则。 */
    public List<Rule> rules() {
        return rules;
    }

    /** 查询已注册产品，未知产品返回 null。 */
    public Rule find(String productId) {
        return productId == null ? null : byProduct.get(productId);
    }

    /** 查询已上架 SKU，未知 SKU 返回 null。 */
    public Rule find(int skuId) {
        return bySku.get(skuId);
    }

    private static Rule validate(RuleConfig row, String currency) {
        require(row != null, "礼包规则为空");
        var shelf = SHELVES.get(row.kind());
        int sku = row.skuId();
        require(shelf != null && shelf.skus().contains(sku), "SKU 未获上架授权 " + sku);
        boolean byStar = row.kind() == KIND_HERO_STAR;
        long expectedDuration = byStar && sku >= 104 ? 2 * TWO_HOURS_MS : TWO_HOURS_MS;
        // 页签沿用旧商品 icon 的展示路由，102 和 103 各有独立面板。
        int expectedTabGroup = TAB_GROUP_OVERRIDES.getOrDefault(sku, shelf.tabGroup());
        require(row.tabGroup() == expectedTabGroup && row.sortOrder() >= 0 && row.threshold() > 0
                && row.durationMs() == expectedDuration && row.priceMinor() > 0 && row.once() != byStar,
                "礼包触发或报价字段 " + sku);
        require(!byStar || row.threshold() == Math.max(5, sku - 98), "英雄星级门槛 " + sku);
        require(validLimits(row.buyMaxByDay(), row.once()) && validLimits(row.showMaxByDay(), row.once()),
                "礼包限购字段 " + sku);
        validateRewards(sku, row.rewards());
        return new Rule(PRODUCT_PREFIX + sku, sku, row.kind(), row.tabGroup(), row.sortOrder(), row.priceMinor(),
                currency, row.threshold(), row.durationMs(), row.once(), List.copyOf(row.buyMaxByDay()),
                List.copyOf(row.showMaxByDay()), List.copyOf(row.rewards()));
    }

    private static boolean validLimits(List<Integer> limits, boolean once) {
        return limits != null && limits.size() == 4 && limits.stream()
                .allMatch(limit -> limit != null && limit > 0 && limit <= (once ? 1 : 99));
    }

    /** 将禁发物品和两个已批准自选箱的 SKU 归属一并锁在启动门禁。 */
    private static void validateRewards(int sku, List<Reward> rewards) {
        require(rewards != null && !rewards.isEmpty(), "奖励缺失 " + sku);
        var itemIds = new HashSet<Integer>();
        for (var reward : rewards) {
            require(reward != null && reward.itemId() > 0 && reward.quantity() > 0
                    && itemIds.add(reward.itemId()) && reward.itemId() != 905216, "奖励字段无效 " + sku);
            require((reward.itemId() != 905303 || sku == 102 && reward.quantity() == 1)
                    && (reward.itemId() != 905304 || sku == 103 && reward.quantity() == 1),
                    "英雄自选箱归属无效 " + sku);
        }
        require(sku != 102 || itemIds.contains(905303), "缺少三系英雄自选箱 " + sku);
        require(sku != 103 || itemIds.contains(905304), "缺少光暗英雄自选箱 " + sku);
    }

    private static Configuration read(ObjectMapper mapper, Resource resource) {
        try (var input = resource.getInputStream()) {
            return mapper.readerFor(Configuration.class)
                    .without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readValue(input);
        } catch (IOException error) {
            throw new IllegalStateException("触发礼包规则无法读取", error);
        }
    }

    private static void require(boolean valid, String description) {
        if (!valid) {
            throw new IllegalStateException("触发礼包规则无效：" + description);
        }
    }
}
