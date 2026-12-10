/**
 * 核对触发礼包发布规则的白名单、实付报价、触发阈值和开服日上限。
 * 被篡改的资源通过正式加载入口验证启动门禁。
 */
package com.funsgamex.mxzg.commerce.triggergift;

import com.funsgamex.mxzg.commerce.triggergift.TriggerGiftRules.Rule;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class TriggerGiftRulesTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final ClassPathResource RELEASE = new ClassPathResource("gameplay/commerce-trigger-gift-rules.json");

    /** 核对 31 档价格和触发事实，711 的等级只取触发阈值。 */
    @Test
    void acceptsApprovedPricesAndTriggers() {
        var rules = new TriggerGiftRules(MAPPER);
        assertEquals(31, rules.rules().size());
        assertEquals(5, rules.unlockLevel());
        assertEquals("CNY", rules.currency());
        assertEquals(List.of(3000L, 3000L, 6800L, 6800L, 12800L, 32800L, 32800L, 32800L, 32800L, 32800L, 32800L,
                        6800L, 12800L, 12800L, 32800L, 32800L, 3000L, 3000L, 6800L, 3000L, 19800L,
                        3000L, 6800L, 12800L, 32800L, 32800L, 32800L, 32800L, 32800L, 32800L, 32800L),
                rules.rules().stream().map(Rule::priceMinor).toList());
        assertEquals(List.of(5, 5, 5, 6, 7, 8, 9, 10, 11, 12, 13, 78, 108, 118, 128, 138, 18, 38, 58, 48, 65,
                        75, 125, 175, 225, 275, 325, 375, 425, 475, 525),
                rules.rules().stream().map(Rule::threshold).toList());
        assertTrue(rules.find("trigger_gift_102").rewards().contains(new Reward(905303, 1)));
        assertTrue(rules.find("trigger_gift_103").rewards().contains(new Reward(905304, 1)));
        assertTrue(rules.find("trigger_gift_104").rewards().contains(new Reward(900002, 860)));
        assertEquals(rules.find(708).sortOrder(), rules.find(709).sortOrder());
    }

    /** D4 起复用日限，展示上限仍保留日服独立配置。 */
    @Test
    void distinguishesOpenDayPurchaseAndDisplayLimits() {
        var rules = new TriggerGiftRules(MAPPER);
        var days = List.of(1, 2, 3, 4, 80);
        assertEquals(List.of(6, 5, 4, 3, 3), days.stream().map(rules.find(101)::buyMax).toList());
        assertEquals(List.of(5, 5, 5, 3, 3), days.stream().map(rules.find(101)::showMax).toList());
        for (int sku : List.of(102, 103)) {
            assertEquals(List.of(3, 2, 2, 2, 2), days.stream().map(rules.find(sku)::buyMax).toList());
            assertEquals(List.of(3, 3, 3, 2, 2), days.stream().map(rules.find(sku)::showMax).toList());
        }
        assertEquals(99, rules.find(104).buyMax(4));
        assertEquals(99, rules.find(111).showMax(80));
        assertEquals(1, rules.find(711).buyMax(1));
        assertEquals(1, rules.find(810).showMax(80));
    }

    /** 克隆已知档的全部字段也不能注册排除在本期之外的 SKU。 */
    @ParameterizedTest
    @MethodSource("excludedSkus")
    void rejectsReservedSkuAtStartup(int sku) throws IOException {
        assertNull(new TriggerGiftRules(MAPPER).find(sku));
        var source = config();
        ((ObjectNode) rows(source).get(0)).put("skuId", sku);
        assertRejected(source, "SKU 未获上架授权 " + sku);
    }

    private static IntStream excludedSkus() {
        return IntStream.concat(IntStream.of(710), IntStream.rangeClosed(901, 918));
    }

    /** 已上架 SKU 也不能通过更换奖励偷渡诸神遗迹专属箱。 */
    @Test
    void rejectsBlockedRewardAtStartup() throws IOException {
        var source = config();
        var reward = (ObjectNode) rows(source).get(0).path("rewards").get(0);
        reward.put("itemId", 905216);
        assertRejected(source, "奖励字段无效 101");
    }

    @Test
    void rejectsMissingOrDuplicateApprovedSku() throws IOException {
        var missing = config();
        rows(missing).remove(0);
        assertRejected(missing, "上架白名单有缺档");

        var duplicate = config();
        var products = rows(duplicate);
        products.add(products.get(0));
        assertRejected(duplicate, "重复 SKU 101");
    }

    private static ObjectNode config() throws IOException {
        try (var input = RELEASE.getInputStream()) {
            return (ObjectNode) MAPPER.readTree(input);
        }
    }

    private static ArrayNode rows(ObjectNode config) {
        return (ArrayNode) config.get("rules");
    }

    private static void assertRejected(ObjectNode source, String expected) {
        var resource = new ByteArrayResource(MAPPER.writeValueAsBytes(source));
        var failure = assertThrows(IllegalStateException.class, () -> new TriggerGiftRules(MAPPER, resource));
        assertTrue(failure.getMessage().contains(expected), failure.getMessage());
    }
}
