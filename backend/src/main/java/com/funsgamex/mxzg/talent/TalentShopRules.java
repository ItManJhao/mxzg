/** 技能店 101400 的报价和无放回抽样。抽取单位为配置行，同一魔石的双价货可同时出现。 */
package com.funsgamex.mxzg.talent;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.random.RandomGenerator;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
final class TalentShopRules {
    static final int MANA = 901401;
    static final int DIAMONDS = 900002;

    record Offer(int configId, int itemId, int quantity, Reward price, int discount, int weight, int buyLimit) {}
    record Config(int shopType, int requiredLevel, int shelfSize, int autoRefreshMode, int freeRefreshLimit,
                  int freeRefreshSeconds, int paidRefreshLimit, Reward paidRefreshCost, List<Offer> offers) {
        Config {
            offers = List.copyOf(offers);
        }
    }

    private final Config config;

    /** 启动时验证商店模式、双价货号、权重和全部天赋道具的发放能力。 */
    TalentShopRules(ObjectMapper mapper, RewardGrantService grants,
                    @Value("classpath:gameplay/talent-shop-rules.json") Resource source) {
        config = HeroTalentRules.read(mapper, source, Config.class);
        if (config.shopType() != 101400 || config.requiredLevel() != 1 || config.shelfSize() != 6
                || config.autoRefreshMode() != 4 || config.freeRefreshLimit() != 3
                || config.freeRefreshSeconds() != 28800 || config.paidRefreshLimit() != 20
                || !new Reward(MANA, 200).equals(config.paidRefreshCost()) || config.offers().size() != 98) {
            throw new IllegalStateException("技能店开放条件、刷新规则或货号数量错误");
        }
        var items = new HashSet<>(List.of(MANA, DIAMONDS));
        var weights = new HashMap<Integer, Integer>();
        for (int id = 1; id <= config.offers().size(); id++) {
            var offer = offer(id);
            validateOffer(id, offer);
            items.add(offer.itemId());
            weights.merge(offer.weight(), 1, Integer::sum);
        }
        if (!weights.equals(Map.of(125, 5, 250, 20, 500, 53, 1000, 20))) {
            throw new IllegalStateException("技能店权重分布错误");
        }
        grants.requireSupported(items);
    }

    private void validateOffer(int id, Offer offer) {
        boolean mana = id <= 40 || id >= 81 && id <= 89;
        var price = mana ? new Reward(MANA, 2500) : new Reward(DIAMONDS, 1600);
        int offset = id <= 40 ? 0 : id <= 89 ? 40 : 49;
        if (offer.configId() != id || offer.itemId() != 920000 + id - offset || offer.quantity() != 1
                || offer.buyLimit() != 1 || !price.equals(offer.price()) || offer.discount() != (mana ? 100 : 80)
                || id >= 41 && id <= 80 && offer.weight() * 2L != offer(id - 40).weight()
                || id > 80 && offer.weight() != 500) {
            throw new IllegalStateException("技能店商品配置错误，货号 " + id);
        }
    }

    Config config() {
        return config;
    }

    Offer offer(int configId) {
        return config.offers().get(configId - 1);
    }

    /** 每抽一格先扣除命中行的权重，下一格在剩余权重中重新取票。 */
    List<Offer> draw(RandomGenerator random) {
        var pool = new ArrayList<>(config.offers());
        int remaining = pool.stream().mapToInt(Offer::weight).sum();
        var selected = new ArrayList<Offer>(config.shelfSize());
        while (selected.size() < config.shelfSize()) {
            int ticket = random.nextInt(remaining);
            int index = 0;
            while (ticket >= pool.get(index).weight()) {
                ticket -= pool.get(index++).weight();
            }
            var offer = pool.remove(index);
            remaining -= offer.weight();
            selected.add(offer);
        }
        return selected;
    }
}
