/**
 * 礼包配置启动校验。使用发布资源和真实发奖预检，对照轮次、道具、等级与违规货架的拒绝结果。
 */
package com.funsgamex.mxzg.commerce;

import com.funsgamex.mxzg.hero.HeroGrantService;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.inventory.BagChoiceRules;
import com.funsgamex.mxzg.inventory.BagRandomBoxRules;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

class CommercePackRulesTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static RewardGrantService grants;
    private static BagChoiceRules choiceBoxes;
    private static BagRandomBoxRules randomBoxes;
    private static CommercePackRules rules;
    private static String source;

    /** 使用正式物品、成长、开箱配置与实际发奖预检。测试只读，因此无需事务或角色仓储。 */
    @BeforeAll
    static void loadRules() throws IOException {
        var heroes = new HeroGrantService(null, null, new HeroGrowthRules(MAPPER), null, null, null, null, MAPPER, null);
        grants = new RewardGrantService(null, null, null, null, null, null, null, null, MAPPER, heroes, null);
        choiceBoxes = new BagChoiceRules(MAPPER);
        randomBoxes = new BagRandomBoxRules(MAPPER);
        var resource = new ClassPathResource("gameplay/commerce-pack-rules.json");
        source = resource.getContentAsString(StandardCharsets.UTF_8);
        rules = new CommercePackRules(MAPPER, resource, grants, randomBoxes, choiceBoxes);
    }

    /** 021 固定门槛和主题切换，超出尾轮时沿用对应奖励主题。 */
    @Test
    void dailyPurchaseKeepsApprovedThresholdsAndThemes() {
        assertEquals(10, rules.dailyPurchaseUnlockLevel());
        assertEquals(150, rules.dailyPurchaseTurnCount());
        assertEquals("CNY", rules.currency());
        assertEquals(List.of(600L, 3000L, 6800L), rules.tiers(1).stream()
                .map(CommercePackRules.Tier::requiredMinor).toList());
        for (int index = 0; index < 3; index++) {
            int quantity = index + 1;
            assertEquals(new Reward(901502, quantity), rules.tiers(7).get(index).rewards().getFirst());
            assertEquals(new Reward(901811, quantity), rules.tiers(8).get(index).rewards().getFirst());
        }
        assertEquals(rules.tiers(150), rules.tiers(151));
        assertEquals(List.of(new Reward(900701, 1)), rules.freeGiftRewards());
    }

    /** 日服第 15、22 轮等奖励边界保留，周/月货架按真实在售轮次开放。 */
    @Test
    void shelvesUseJapanRewardBoundariesAndApprovedSku() {
        assertEquals(23, rules.products().size());
        assertEquals(1, rules.periodDays("DAILY"));
        assertEquals(7, rules.periodDays("WEEKLY"));
        assertEquals(30, rules.periodDays("MONTHLY"));
        assertEquals(90, rules.turnCount("DAILY"));
        assertEquals(5, rules.turnCount("WEEKLY"));
        assertEquals(3, rules.turnCount("MONTHLY"));
        assertEquals(120, quantity(offer("DAILY", 14, 32), 900002));
        assertEquals(240, quantity(offer("DAILY", 15, 32), 900002));
        assertEquals(120, quantity(offer("DAILY", 16, 32), 900002));
        assertEquals(1, quantity(offer("DAILY", 1, 33), 905211));
        assertEquals(8, quantity(offer("DAILY", 21, 34), 901505));
        assertEquals(2, quantity(offer("DAILY", 22, 34), 901506));
        assertEquals(1, quantity(offer("DAILY", 22, 35), 901904));
        assertEquals(List.of(201, 212, 202, 203, 213, 204, 207, 208, 214, 215, 210, 211),
                rules.offers("WEEKLY", 5).stream().map(CommercePackRules.Offer::skuId).toList());
        var weekly = offer("WEEKLY", 5, 210);
        assertEquals(64800, weekly.priceMinor());
        assertEquals(60, weekly.appearLevel());
        assertEquals(80, offer("WEEKLY", 1, 208).appearLevel());
        assertEquals(100, offer("WEEKLY", 4, 211).appearLevel());
        assertEquals(1, quantity(weekly, 905311));
        assertEquals(40, quantity(weekly, 900202));
        assertEquals("9", offer("MONTHLY", 1, 401).discountTag());
        assertEquals("8", offer("MONTHLY", 2, 401).discountTag());
        assertEquals("1.5倍", offer("MONTHLY", 2, 401).bonusMultiplierText());
        assertEquals(64800, offer("MONTHLY", 2, 410).priceMinor());
        for (var period : List.of("DAILY", "WEEKLY", "MONTHLY")) {
            int last = rules.turnCount(period);
            assertEquals(rules.offers(period, last), rules.offers(period, last + 1));
        }
    }

    /** 配置即使伪装为完整合法奖励，禁售 SKU 也必须在启动阶段硬拒绝。 */
    @ParameterizedTest
    @ValueSource(ints = {206, 209, 216, 405, 408, 409})
    void disallowedSkuCannotBeActivatedByEditingRuntimeConfig(int sku) {
        int allowed = sku < 400 ? 201 : 401;
        assertTrue(rules.products().stream().noneMatch(product -> product.skuId() == sku));
        String changed = source.replace("\"skuId\":" + allowed, "\"skuId\":" + sku);
        var result = assertThrows(IllegalStateException.class,
                () -> new CommercePackRules(MAPPER, edited(changed), grants, randomBoxes, choiceBoxes));
        assertTrue(result.getMessage().contains("未授权或重复 SKU " + sku), result.getMessage());
    }

    /** 明确已上架的随机箱没有候选，或者自选箱中任一奖品不支持发放时整份配置被拦。 */
    @Test
    void prizeBoxCannotStartWithoutAllDeliverableOptions() {
        var missingRandom = assertThrows(IllegalStateException.class,
                () -> new CommercePackRules(MAPPER, edited(source), grants, mock(BagRandomBoxRules.class), choiceBoxes));
        assertTrue(missingRandom.getMessage().contains("905211"));

        String unsupportedChoice = source.replace("\"itemId\":905215", "\"itemId\":905307");
        var missingChoice = assertThrows(IllegalArgumentException.class,
                () -> new CommercePackRules(MAPPER, edited(unsupportedChoice), grants, randomBoxes, choiceBoxes));
        assertTrue(missingChoice.getMessage().contains("type=12"));
    }

    private static CommercePackRules.Offer offer(String kind, int turn, int sku) {
        return rules.offers(kind, turn).stream().filter(offer -> offer.skuId() == sku).findFirst().orElseThrow();
    }

    private static long quantity(CommercePackRules.Offer offer, int itemId) {
        return offer.rewards().stream().filter(reward -> reward.itemId() == itemId).findFirst().orElseThrow().quantity();
    }

    private static ByteArrayResource edited(String content) {
        return new ByteArrayResource(content.getBytes(StandardCharsets.UTF_8));
    }
}
