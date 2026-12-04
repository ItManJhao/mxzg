/** 验证发行区规则替换和启动失败边界，使用真实物品类型索引校验奖励。 */
package com.funsgamex.mxzg.commerce.firstrecharge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.funsgamex.mxzg.inventory.TimedItemRules;
import com.funsgamex.mxzg.reward.RewardGrantService;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

class FirstRechargeRulesTest {
    private static final String REGIONAL_RULES = """
            {
              "tiers": [
                {"tierId":1,"requiredRecharge":500,"minLevel":1,"days":[
                  {"day":1,"rewards":[{"itemId":900202,"quantity":1}]},
                  {"day":2,"rewards":[{"itemId":900202,"quantity":2}]},
                  {"day":3,"rewards":[{"itemId":900202,"quantity":3}]}
                ]},
                {"tierId":2,"requiredRecharge":5000,"minLevel":1,"days":[
                  {"day":1,"rewards":[{"itemId":900601,"quantity":1}]},
                  {"day":2,"rewards":[{"itemId":900601,"quantity":2}]},
                  {"day":3,"rewards":[{"itemId":900601,"quantity":3}]}
                ]}
              ]
            }
            """;

    private final ObjectMapper mapper = new ObjectMapper();
    private final RewardGrantService grants = new RewardGrantService(
            null, null, null, new TimedItemRules(mapper), null, null, null, null, mapper);

    /** 替换区服资源可独立调整门槛和奖励。 */
    @Test
    void loadsRegionalThresholdsAndRewards() {
        var rules = load(REGIONAL_RULES);
        assertEquals(List.of(500L, 5000L), rules.tiers().stream().map(FirstRechargeRules.Tier::requiredRecharge).toList());
        assertEquals(new RewardGrantService.Reward(900601, 2), rules.tier(2).days().get(1).rewards().getFirst());
    }

    /** 金额必须是真正的整数，拼接 JSON 或误拼字段也在启动时拒绝。 */
    @Test
    void rejectsCoercedNumbersUnknownPropertiesAndTrailingTokens() {
        assertThrows(JacksonException.class, () -> load(REGIONAL_RULES.replace("500,", "500.5,")));
        assertThrows(JacksonException.class, () -> load(REGIONAL_RULES.replace("500,", "\"500\",")));
        assertThrows(JacksonException.class, () -> load(REGIONAL_RULES.replace("\"days\"", "\"rewardDays\"")));
        assertThrows(JacksonException.class, () -> load(REGIONAL_RULES + "{}"));
    }

    /** 门槛保持严格递增，档位与日序服从终身两档三日的约定。 */
    @Test
    void rejectsInvalidThresholdLevelAndDay() {
        assertThrows(IllegalStateException.class, () -> load(REGIONAL_RULES.replace("5000,", "500,")));
        assertThrows(IllegalStateException.class, () -> load(REGIONAL_RULES.replace("\"minLevel\":1", "\"minLevel\":2")));
        assertThrows(IllegalStateException.class, () -> load(REGIONAL_RULES.replace("\"day\":3", "\"day\":2")));
    }

    /** 每项物品必须支持发放，三日合并不得越过协议精确数值上限。 */
    @Test
    void rejectsUnsupportedItemsAndUnsafeMergedQuantity() {
        assertThrows(IllegalArgumentException.class, () -> load(REGIONAL_RULES.replace("900202", "2147483647")));
        assertThrows(IllegalStateException.class, () -> load(REGIONAL_RULES.replace(
                "\"quantity\":3", "\"quantity\":9007199254740991")));
    }

    /** 单日有效的期限道具数量合并后不能超过发奖入口的静态批量上限。 */
    @Test
    void rejectsTimedQuantityBeyondCombinedGrantLimit() {
        String excess = REGIONAL_RULES
                .replace("\"itemId\":900202,\"quantity\":1", "\"itemId\":902025,\"quantity\":500")
                .replace("\"itemId\":900202,\"quantity\":2", "\"itemId\":902025,\"quantity\":501");
        assertThrows(IllegalArgumentException.class, () -> load(excess));
        assertEquals(500, load(excess.replace("\"quantity\":501", "\"quantity\":500"))
                .tier(1).days().get(1).rewards().getFirst().quantity());
    }

    private FirstRechargeRules load(String json) {
        return new FirstRechargeRules(mapper, grants, new ByteArrayResource(json.getBytes(StandardCharsets.UTF_8)));
    }
}
