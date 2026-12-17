/**
 * 秘境商城 101900 的只读报价。启动时核对发奖和背包合成能力，服务按同一目录展示与扣费。
 */
package com.funsgamex.mxzg.commerce.secretshop;

import com.funsgamex.mxzg.hero.HeroBattleElementRules;
import com.funsgamex.mxzg.hero.HeroFragmentRules;
import com.funsgamex.mxzg.hero.HeroGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService;
import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.ObjectMapper;

@Component
public final class SecretShopRules {
    public static final int CURRENCY_ITEM_ID = 901817;

    /** productId 沿用日服 idx，数量与价格均按一份计算，限购为零表示永久不限购。 */
    public record Offer(int productId, int itemId, int quantity, int costItemId, int costQuantity, int buyLimit) {}

    private record Configuration(List<Offer> offers) {}

    private final List<Offer> offers;

    /** 按连续货号装配 14 件三系和 16 件光暗碎片，配置不完整或货号重复时拒绝启动。 */
    public SecretShopRules(ObjectMapper mapper, RewardGrantService grants, HeroFragmentRules fragments,
            HeroGrantService heroes, HeroBattleElementRules elements,
            @Value("classpath:gameplay/secret-shop-rules.json") Resource source) {
        offers = readOffers(mapper, source);
        var items = new HashSet<Integer>();
        for (int index = 0; index < offers.size(); index++) {
            var offer = offers.get(index);
            if (offer.productId() != index + 1 || offer.itemId() <= 0 || !items.add(offer.itemId())
                    || offer.costItemId() != CURRENCY_ITEM_ID || offer.costQuantity() != (index < 14 ? 35 : 70)
                    || offer.quantity() != 50 || offer.buyLimit() != 0) {
                throw new IllegalStateException("秘境商城商品配置无效，货号 " + offer.productId());
            }
            grants.requireSupported(List.of(offer.itemId()));
            validateRecipe(offer, fragments, heroes, elements);
        }
    }

    public List<Offer> offers() {
        return offers;
    }

    /** 购买时只查已校验的连续货号，越界返回空，由服务拒绝交易。 */
    public Offer find(int productId) {
        return productId >= 1 && productId <= offers.size() ? offers.get(productId - 1) : null;
    }

    /** 每份碎片须能从一级起确定合出一名初始五星英雄，价格与实际英雄属性一致。 */
    private static void validateRecipe(Offer offer, HeroFragmentRules fragments, HeroGrantService heroes,
            HeroBattleElementRules elements) {
        var recipe = fragments.recipe(offer.itemId());
        if (recipe == null || recipe.costPerHero() != offer.quantity() || recipe.requiredLevel() > 1
                || recipe.candidates().size() != 1) {
            throw new IllegalStateException("秘境商城碎片缺少指定英雄合成配方，物品 " + offer.itemId());
        }
        int template = recipe.candidates().getFirst().templateId();
        if (heroes.initialStar(template) != 5 || offer.costQuantity() != (elements.element(template) <= 3 ? 35 : 70)) {
            throw new IllegalStateException("秘境商城合成英雄初星或属性与报价不符，物品 " + offer.itemId());
        }
    }

    /** 缺失限购字段与明确的零值含义不同，拒绝缺字段及小数截断。 */
    private static List<Offer> readOffers(ObjectMapper mapper, Resource source) {
        try (var input = source.getInputStream()) {
            Configuration config = mapper.rebuild().disable(MapperFeature.ALLOW_COERCION_OF_SCALARS).build()
                    .readerFor(Configuration.class)
                    .without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .with(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES,
                            DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES,
                            DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES,
                            DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readValue(input);
            if (config == null || config.offers() == null || config.offers().size() != 30) {
                throw new IllegalStateException("秘境商城必须配置 30 件商品");
            }
            return List.copyOf(config.offers());
        } catch (IOException error) {
            throw new IllegalStateException("无法读取秘境商城规则", error);
        }
    }
}
