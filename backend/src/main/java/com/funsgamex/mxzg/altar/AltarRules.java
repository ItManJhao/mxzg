/**
 * 祭坛生效配置与养成返还公式。角色事务传入已验证的英雄和 VIP 档位。
 */
package com.funsgamex.mxzg.altar;

import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
class AltarRules {
    static final int MINIMUM_LEVEL = 20;
    static final int REBORN_LEVEL = 30;
    static final int MAX_BATCH = 10;
    private static final int SOUL_SHARDS = 900801;
    private static final int GOLD = 900001;
    private static final int HERO_EXPERIENCE = 900101;
    private static final int ADVANCE_STONE = 900102;
    private static final int REBORN_LEAF = 901804;

    record Product(int productId, int itemId, long quantity, long price, int limit) {}
    record Shop(int shopType, int currencyItemId, long refreshCost, int maxRefreshCount, List<Product> products) {}
    record Reborn(int templateId, int star, List<Reward> cost, List<Reward> rewards) {}
    private record RebornKey(int templateId, int star) {}
    private record Star(int star, List<Reward> sacrificeItemRefund, List<Reward> upstarCost, List<Reward> needItem) {}
    private record Configuration(Shop shop, List<Reborn> reborn, List<Star> stars, Map<Integer, Integer> vipBonuses) {}

    private final Shop shop;
    private final Map<Integer, Product> products;
    private final Map<RebornKey, Reborn> reborn;
    private final Map<Integer, Star> stars;
    private final Map<Integer, Integer> vipBonuses;
    private final HeroGrowthRules growth;

    /** 从策划导出读取唯一档位、星级和重生配方，启动时核对真实奖励类型。 */
    AltarRules(ObjectMapper mapper, HeroGrowthRules growth, RewardGrantService grants) {
        this.growth = growth;
        var config = load(mapper);
        var sourceShop = config.shop();
        if (sourceShop.shopType() != 100400 || sourceShop.currencyItemId() != SOUL_SHARDS
                || sourceShop.refreshCost() <= 0 || sourceShop.maxRefreshCount() <= 0
                || sourceShop.products().size() != 11) {
            throw new IllegalStateException("祭坛商店配置无效");
        }
        shop = new Shop(sourceShop.shopType(), sourceShop.currencyItemId(), sourceShop.refreshCost(),
                sourceShop.maxRefreshCount(), List.copyOf(sourceShop.products()));
        products = new HashMap<>();
        for (var product : shop.products()) {
            if (product.productId() <= 0 || product.itemId() <= 0 || product.quantity() <= 0
                    || product.price() <= 0 || product.limit() <= 0
                    || products.putIfAbsent(product.productId(), product) != null) {
                throw new IllegalStateException("祭坛商店档位无效：" + product.productId());
            }
        }
        reborn = new HashMap<>();
        for (var row : config.reborn()) {
            if (!isRebornStar(row.star()) || row.templateId() <= 0 || row.cost().isEmpty() || row.rewards().isEmpty()
                    || row.cost().stream().anyMatch(item -> item.itemId() != REBORN_LEAF || item.quantity() <= 0)
                    || reborn.putIfAbsent(new RebornKey(row.templateId(), row.star()), row) != null) {
                throw new IllegalStateException("祭坛重生配方无效：" + row.templateId() + "/" + row.star());
            }
        }
        stars = new HashMap<>();
        for (var row : config.stars()) {
            if (row.star() < 1 || stars.putIfAbsent(row.star(), row) != null) {
                throw new IllegalStateException("祭坛星级规则无效：" + row.star());
            }
        }
        vipBonuses = Map.copyOf(config.vipBonuses());
        var starRewards = stars.values().stream()
                .flatMap(row -> Stream.of(row.sacrificeItemRefund(), row.upstarCost(), row.needItem()))
                .flatMap(List::stream);
        var rebornRewards = reborn.values().stream().flatMap(row -> row.rewards().stream());
        grants.requireSupported(Stream.concat(
                Stream.concat(starRewards, rebornRewards).map(Reward::itemId),
                Stream.concat(Stream.of(GOLD, HERO_EXPERIENCE, ADVANCE_STONE), shop.products().stream().map(Product::itemId))
        ).distinct().toList());
    }

    private Configuration load(ObjectMapper mapper) {
        try (var input = getClass().getResourceAsStream("/gameplay/altar-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("祭坛配置缺失");
            }
            return mapper.readValue(input, Configuration.class);
        } catch (IOException error) {
            throw new IllegalStateException("祭坛配置读取失败", error);
        }
    }

    Shop shop() { return shop; }

    Product product(int id) { return products.get(id); }

    /** 严格限定本期开放的星级，并使用工作簿配方判定模板是否支持。 */
    Reborn reborn(HeroProfile hero) {
        return isRebornStar(hero.star()) ? reborn.get(new RebornKey(hero.templateId(), hero.star())) : null;
    }

    /** 按整批合并的碎片数量计算 VIP 向下取整加成，其他物品按原数量返还。 */
    List<Reward> sacrificeRefund(List<HeroProfile> heroes, int vipLevel) {
        Map<Integer, Long> refund = new TreeMap<>();
        for (var hero : heroes) {
            addAll(refund, starRule(hero.star()).sacrificeItemRefund());
            addGrowth(refund, hero, false);
        }
        long bonus = Math.multiplyExact(refund.getOrDefault(SOUL_SHARDS, 0L),
                vipBonuses.getOrDefault(vipLevel, 0)) / 100;
        add(refund, SOUL_SHARDS, bonus);
        return rewards(refund);
    }

    /** 重生返还本体和随机碎片及成长资源，升星部分仅返还该阶段实际用过的进阶石。 */
    List<Reward> rebornRefund(HeroProfile hero, Reborn recipe) {
        Map<Integer, Long> refund = new TreeMap<>();
        addAll(refund, recipe.rewards());
        addGrowth(refund, hero, true);
        return rewards(refund);
    }

    private void addGrowth(Map<Integer, Long> refund, HeroProfile hero, boolean rebirth) {
        var levels = growth.costBetween(1, hero.rawLevel());
        add(refund, GOLD, levels.gold());
        add(refund, HERO_EXPERIENCE, levels.experience());
        for (int stage = 0; stage < hero.rawStage(); stage++) {
            var requirement = growth.stageRequirement(stage);
            add(refund, GOLD, requirement.gold());
            add(refund, ADVANCE_STONE, requirement.stone());
        }
        for (int star = 6; star < hero.star(); star++) {
            var rule = starRule(star);
            if (rebirth) {
                rule.upstarCost().stream().filter(item -> item.itemId() == ADVANCE_STONE)
                        .forEach(item -> add(refund, item.itemId(), item.quantity()));
            } else {
                addAll(refund, rule.upstarCost());
                addAll(refund, rule.needItem());
            }
        }
    }

    private Star starRule(int star) {
        var row = stars.get(star);
        if (row == null) {
            throw new IllegalStateException("祭坛星级规则缺失：" + star);
        }
        return row;
    }

    private static boolean isRebornStar(int star) {
        return star == 7 || star == 8;
    }

    private static List<Reward> rewards(Map<Integer, Long> quantities) {
        return quantities.entrySet().stream().map(row -> new Reward(row.getKey(), row.getValue())).toList();
    }

    private static void addAll(Map<Integer, Long> quantities, List<Reward> items) {
        items.forEach(item -> add(quantities, item.itemId(), item.quantity()));
    }

    private static void add(Map<Integer, Long> quantities, int itemId, long count) {
        if (count > 0) {
            quantities.merge(itemId, count, Math::addExact);
        }
    }
}
