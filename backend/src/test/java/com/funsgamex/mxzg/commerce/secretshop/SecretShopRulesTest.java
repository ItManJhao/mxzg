/** 秘境商城启动测试，按日服工作簿顺序复核货号，用真实发奖、背包和初星规则拒绝坏配置。 */
package com.funsgamex.mxzg.commerce.secretshop;

import com.funsgamex.mxzg.commerce.secretshop.SecretShopRules.Offer;
import com.funsgamex.mxzg.hero.HeroBattleElementRules;
import com.funsgamex.mxzg.hero.HeroFragmentRules;
import com.funsgamex.mxzg.hero.HeroGrantService;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.reward.RewardGrantService;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class SecretShopRulesTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final HeroGrantService HEROES = new HeroGrantService(
            null, null, new HeroGrowthRules(MAPPER), null, null, null, null, MAPPER, null);
    private static final RewardGrantService GRANTS = new RewardGrantService(
            null, null, null, null, null, null, null, null, MAPPER, HEROES, null);
    private static final HeroFragmentRules FRAGMENTS = new HeroFragmentRules(MAPPER, GRANTS);
    private static final HeroBattleElementRules ELEMENTS = new HeroBattleElementRules(MAPPER);
    private static final SecretShopRules RULES = new SecretShopRules(MAPPER, GRANTS, FRAGMENTS, HEROES, ELEMENTS,
            new ClassPathResource("gameplay/secret-shop-rules.json"));

    /** 日服货号连续且只读，14 到 15 正好从三系跨入光暗。完整清单另由购买与合成联测逐项核对。 */
    @Test
    void keepsSourceIdsAcrossBothPriceBands() {
        assertEquals(30, RULES.offers().size());
        assertEquals(new Offer(1, 20105015, 50, 901817, 35, 0), RULES.offers().getFirst());
        assertEquals(new Offer(14, 20305021, 50, 901817, 35, 0), RULES.find(14));
        assertEquals(new Offer(15, 20405015, 50, 901817, 70, 0), RULES.find(15));
        assertEquals(new Offer(30, 20505016, 50, 901817, 70, 0), RULES.offers().getLast());
        assertNull(RULES.find(0));
        assertNull(RULES.find(31));
        assertThrows(UnsupportedOperationException.class, () -> RULES.offers().clear());
    }

    /** 末项同样经过校验，拒绝缺行、重复、非连续、错币、错价和非永久报价。 */
    @Test
    void rejectsIncompleteAndInconsistentPrices() {
        var offers = copyOffers();
        offers.remove(29);
        assertThrows(IllegalStateException.class, () -> load(offers));
        for (int productId : new int[] {0, 29, 31}) {
            rejects("productId", productId);
        }
        rejects("itemId", 20505014);
        rejects("costItemId", 900002);
        rejects("costQuantity", 35);
        rejects("costQuantity", 50);
        rejects("quantity", 49);
        rejects("buyLimit", 1);
    }

    /** 普通道具、低星碎片和随机池都不能当作指定五星碎片出售。 */
    @Test
    void rejectsUnsupportedItemsAndBrokenRecipes() {
        rejects("itemId", 901817);
        rejects("itemId", 20505008);
        rejects("itemId", 20505000);
        var offers = copyOffers();
        ((ObjectNode) offers.get(29)).put("itemId", Integer.MAX_VALUE);
        assertThrows(IllegalArgumentException.class, () -> load(offers));
    }

    /** 不得将缺失的限购解释为不限购，也不能把非整数强制转换为合法货号。 */
    @Test
    void rejectsMissingLimitAndCoercedProductId() {
        var missing = copyOffers();
        ((ObjectNode) missing.get(0)).remove("buyLimit");
        assertThrows(JacksonException.class, () -> load(missing));
        var fractional = copyOffers();
        ((ObjectNode) fractional.get(0)).put("productId", 1.9);
        assertThrows(JacksonException.class, () -> load(fractional));
    }

    private static ArrayNode copyOffers() {
        return MAPPER.valueToTree(RULES.offers());
    }

    private static void rejects(String field, int value) {
        var offers = copyOffers();
        ((ObjectNode) offers.get(29)).put(field, value);
        assertThrows(IllegalStateException.class, () -> load(offers));
    }

    private static SecretShopRules load(ArrayNode offers) {
        var source = new ByteArrayResource(MAPPER.writeValueAsBytes(Map.of("offers", offers)));
        return new SecretShopRules(MAPPER, GRANTS, FRAGMENTS, HEROES, ELEMENTS, source);
    }
}
