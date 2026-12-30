/**
 * 黑市页签和货品配置，按现有策划表导入固定货架、刷新方式和成交条件。
 * 服务端使用同一份配置决定玩家可见的商品及可操作的摊位。
 */
package com.funsgamex.mxzg.blackmarket;

import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
final class BlackMarketRules {
    /** 道具摊位也是旧版每日任务的实际商店类型。 */
    static final int STALL = 100800;
    /** 英雄货架仅在本服日礼包开放时兑换，商品永久有效。 */
    static final int HERO = 101000;
    /** 黑市第三签和树内商店共用的永久货架。 */
    static final int PROPHECY = 100300;
    /** 竞技场货架必须沿用竞技场的商店数据和限购记录。 */
    static final int ARENA = 100500;
    /** 体验券独立日限购，不套用永久皮肤店的等级和开服日。 */
    static final int FASHION = 101500;
    /** 浮空战令兑换常驻开放，不随每周挑战排期关闭。 */
    static final int FLOATING = 102200;
    private static final int FLOATING_TOKEN = 902034;
    /** 通天塔货架只按表中 80 级开放，周一刷新与 95 级时空魔塔挑战互相独立。 */
    static final int TIME_TOWER = 102300;
    private static final int TIME_TOWER_COIN = 902035;
    private static final int FRAGMENTS = 906201;
    /** 道具摊位唯一用于真实扣费的钱包货币。 */
    private static final int DIAMONDS = 900002;
    private static final int HERO_PROOF = 901802;
    private static final int PROPHECY_DUST = 900603;

    /** 原策划的页面准入等级和页签顺序。 */
    record Config(int minimumLevel, List<Catalog> tabs) {}

    /** 页面原配置；刷新方式分别为无、每日、每周和每月。 */
    record Catalog(int shopType, String name, int minimumLevel, int refreshMode, int currencyItemId,
                   boolean showRefreshTime, List<Product> products) {

        /** 角色达到页签等级后，英雄货架还取决于本服 020 日礼包周期。 */
        boolean available(boolean dailyPacksOpen) {
            return shopType == STALL || shopType == ARENA || shopType == PROPHECY || shopType == FASHION
                    || shopType == FLOATING || shopType == TIME_TOWER || (shopType == HERO && dailyPacksOpen);
        }
    }

    /** 一件在售商品的显示及报价规则；购买数量上限为 0 表示原表不限购。 */
    record Product(int id, int minimumLevel, int requiredClergy, int itemId, long quantity,
                   int costItemId, long costQuantity, int purchaseLimit, int discount) {}

    /** 游戏进程内只读的全部黑市规则，启动时验证。 */
    private final Config config;

    /** 读取原策划产物并校验已开放货架的目录、币种和刷新方式。 */
    BlackMarketRules(ObjectMapper mapper) {
        try (var input = getClass().getResourceAsStream("/gameplay/black-market-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("缺少黑市配置");
            }
            config = mapper.readValue(input, Config.class);
        } catch (IOException failure) {
            throw new IllegalStateException("黑市配置读取失败", failure);
        }
        var catalogIds = new HashSet<Integer>();
        for (var catalog : config.tabs()) {
            if (catalog.shopType() <= 0 || !catalogIds.add(catalog.shopType()) || catalog.name().isBlank()
                    || catalog.minimumLevel() < config.minimumLevel() || catalog.currencyItemId() <= 0
                    || catalog.refreshMode() < 0 || catalog.refreshMode() > 3
                    || catalog.products().isEmpty() != (catalog.shopType() == ARENA)) {
                throw new IllegalStateException("黑市摊位配置不合法：" + catalog.shopType());
            }
            validateProducts(catalog);
        }
        if (config.minimumLevel() <= 0
                || !catalogIds.containsAll(List.of(STALL, HERO, ARENA, PROPHECY, FASHION, FLOATING, TIME_TOWER))) {
            throw new IllegalStateException("黑市入口或基础摊位配置不合法");
        }
        var stall = catalog(STALL).products();
        if (stall.size() != 23 || !stall.get(15).equals(new Product(16, 100, 0, 901903, 1, DIAMONDS, 200, 10, 100))
                || !stall.get(16).equals(new Product(17, 100, 0, 902054, 1, DIAMONDS, 500, 5, 100))
                || !stall.get(17).equals(new Product(18, 32, 0, 901807, 1, DIAMONDS, 200, 2, 100))
                || !stall.get(18).equals(new Product(19, 1, 0, FRAGMENTS, 1, DIAMONDS, 100, 2, 100))
                || !stall.get(19).equals(new Product(20, 110, 0, 902047, 100, DIAMONDS, 100, 5, 100))
                || !stall.get(20).equals(new Product(21, 60, 0, 902036, 2, DIAMONDS, 200, 5, 100))
                || !stall.get(21).equals(new Product(22, 140, 0, 901826, 1, DIAMONDS, 100, 6, 100))
                || !stall.get(22).equals(new Product(23, 140, 0, 901827, 1, DIAMONDS, 100, 6, 100))) {
            throw new IllegalStateException("单服材料货架与批准的日限购价格不一致");
        }
        var fashion = catalog(FASHION);
        if (fashion.minimumLevel() != 1 || fashion.refreshMode() != 1 || !fashion.showRefreshTime()
                || fashion.currencyItemId() != FRAGMENTS || !fashion.products().equals(List.of(
                        trial(1, 906203), trial(2, 906232), trial(3, 906292), trial(4, 906212)))) {
            throw new IllegalStateException("黑市皮肤摊位门槛、货币、券或限购不合法");
        }
        var floating = catalog(FLOATING);
        if (floating.minimumLevel() != 80 || floating.refreshMode() != 0 || floating.showRefreshTime()
                || floating.currencyItemId() != FLOATING_TOKEN || floating.products().size() != 8) {
            throw new IllegalStateException("浮空货架等级、刷新、币种或商品数不合法");
        }
        var tower = catalog(TIME_TOWER);
        if (tower.minimumLevel() != 80 || tower.refreshMode() != 2 || !tower.showRefreshTime()
                || tower.currencyItemId() != TIME_TOWER_COIN || !tower.products().equals(List.of(
                        towerOffer(1, 1001009), towerOffer(2, 1002009), towerOffer(3, 1003009), towerOffer(4, 1004009),
                        towerOffer(5, 20105021), towerOffer(6, 20205014), towerOffer(7, 20305023)))) {
            throw new IllegalStateException("黑市通天塔货架门槛、周刷新或报价不合法");
        }
        var prophecy = catalog(PROPHECY);
        if (prophecy.minimumLevel() != 1 || prophecy.refreshMode() != 0 || prophecy.showRefreshTime()
                || prophecy.currencyItemId() != PROPHECY_DUST || prophecy.products().size() != 90) {
            throw new IllegalStateException("先知货架等级、刷新、币种或商品数不合法");
        }
        if (catalog(STALL).refreshMode() != 1 || catalog(STALL).currencyItemId() != DIAMONDS
                || catalog(HERO).refreshMode() != 0 || catalog(HERO).currencyItemId() != HERO_PROOF
                || catalog(HERO).showRefreshTime()
                || catalog(ARENA).refreshMode() != 2 || catalog(ARENA).currencyItemId() != 900901) {
            throw new IllegalStateException("黑市货架的期次与币种不合法");
        }
    }

    /** 日服覆盖表只保留前四件单品和三款 50 份礼包，全部不限购。 */
    private static Product towerOffer(int id, int itemId) {
        return new Product(id, 1, 0, itemId, id <= 4 ? 1 : 50, TIME_TOWER_COIN, id <= 4 ? 3000 : 8000, 0, 100);
    }

    /** 原表体验券每款每日一件，不与道具摊的碎片增量混算。 */
    private static Product trial(int id, int itemId) {
        return new Product(id, 1, 0, itemId, 1, FRAGMENTS, 20, 1, 100);
    }

    /** 商品 ID 只在各自货架内唯一。先知和浮空商品永久不限购，不能写入道具和英雄限购表。 */
    private void validateProducts(Catalog catalog) {
        var ids = new HashSet<Integer>();
        for (var product : catalog.products()) {
            if (product.id() <= 0 || !ids.add(product.id()) || product.minimumLevel() <= 0
                    || product.itemId() <= 0 || product.quantity() <= 0
                    || product.costItemId() <= 0 || product.costQuantity() <= 0
                    || product.requiredClergy() < 0 || product.purchaseLimit() < 0
                    || product.discount() <= 0 || product.discount() > 100
                    || (catalog.shopType() == STALL && (product.costItemId() != DIAMONDS || product.purchaseLimit() == 0))
                    || (catalog.shopType() == HERO && product.costItemId() != HERO_PROOF)
                    || ((catalog.shopType() == PROPHECY || catalog.shopType() == FLOATING)
                        && (product.costItemId() != catalog.currencyItemId() || product.purchaseLimit() != 0
                            || product.minimumLevel() != 1 || product.requiredClergy() != 0))) {
                throw new IllegalStateException("黑市货品配置不合法：" + catalog.shopType() + "/" + product.id());
            }
        }
    }

    /** 返回整个入口至少需要的角色等级。 */
    int minimumLevel() {
        return config.minimumLevel();
    }

    /** 按策划页签顺序返回玩家等级可显示的货架。 */
    List<Catalog> visibleTabs(int level) {
        return config.tabs().stream().filter(tab -> level >= tab.minimumLevel()).toList();
    }

    /** 使用原商店类型查找对应货架，未登记时返回 null。 */
    Catalog catalog(int shopType) {
        return config.tabs().stream().filter(tab -> tab.shopType() == shopType).findFirst().orElse(null);
    }
}
