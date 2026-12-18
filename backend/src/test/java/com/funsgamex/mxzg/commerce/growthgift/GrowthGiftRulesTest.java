/** 成长礼包启动边界，使用真实物品、精灵和神装规则验证 43A 档位及可发放性。 */
package com.funsgamex.mxzg.commerce.growthgift;

import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.hero.GodEquipmentRules;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import java.util.function.Consumer;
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

class GrowthGiftRulesTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final ClassPathResource SOURCE = new ClassPathResource("gameplay/growth-gift-rules.json");
    private static final RewardGrantService GRANTS = new RewardGrantService(
            null, null, null, null, null, null, null, null, JSON, null,
            new GodEquipmentRepository(null, new GodEquipmentRules(JSON)), event -> {});

    /** 正好踩线升档，满档不再进位。重复道具原序保留到发奖时再合并。 */
    @Test
    void matchesAllRechargeBoundariesAndBothRewardLists() {
        var rules = new GrowthGiftRules(JSON, GRANTS, SOURCE);
        var ids = new HashSet<Integer>();
        for (int i = 0; i <= 19; i++) {
            var tier = rules.tier(i);
            assertEquals(i, rules.current(tier.needRecharge()).tierId());
            if (i > 0) {
                assertEquals(i - 1, rules.current(tier.needRecharge() - 1).tierId());
            }
            tier.gemPack().forEach(item -> ids.add(item.itemId()));
            tier.dailyRewards().forEach(item -> ids.add(item.itemId()));
        }
        assertEquals(44, ids.size());
        assertEquals(19, rules.current(Long.MAX_VALUE).tierId());
        assertNull(rules.tier(-1));
        assertNull(rules.tier(20));
        assertEquals(List.of(new Reward(900002, 20), new Reward(900701, 1)), rules.tier(0).dailyRewards());
        assertEquals(2, rules.tier(6).gemPack().stream().filter(r -> r.itemId() == 900601).count());
        assertEquals(2, rules.tier(17).gemPack().stream().filter(r -> r.itemId() == 1031005).count());
        assertThrows(UnsupportedOperationException.class, () -> rules.tier(1).gemPack().clear());
    }

    /** 门槛即便保持递增也不得漂移至日服金额，末档价格与零档免费礼包同样受约束。 */
    @Test
    void rejectsWrongBandsAndFreePacks() {
        reject(rows -> rows.remove(19));
        reject(rows -> tier(rows, 2).put("tierId", 1));
        reject(rows -> tier(rows, 3).put("needRecharge", 1501));
        reject(rows -> tier(rows, 15).put("showNeedRecharge", 0));
        reject(rows -> tier(rows, 19).put("packCost", 23879));
        reject(rows -> tier(rows, 0).put("packCost", 238));
        reject(rows -> tier(rows, 0).set("gemPack", tier(rows, 1).get("gemPack")));
        reject(rows -> tier(rows, 0).set("dailyRewards", tier(rows, 19).get("dailyRewards")));
        reject(rows -> tier(rows, 1).putArray("gemPack"));
        reject(rows -> tier(rows, 19).putArray("dailyRewards"));
    }

    /** 两组奖励都必须拦截无效物品、非正数量与不被领域支持的批量上限。 */
    @Test
    void rejectsUnsupportedOrInvalidRewards() {
        for (var field : List.of("gemPack", "dailyRewards")) {
            assertThrows(IllegalArgumentException.class,
                    () -> load(rows -> first(rows, 18, field).put("itemId", Integer.MAX_VALUE)));
            assertThrows(IllegalArgumentException.class,
                    () -> load(rows -> first(rows, 19, field).put("quantity", 0)));
        }
        assertThrows(IllegalArgumentException.class,
                () -> load(rows -> first(rows, 17, "gemPack").put("quantity", 1001)));
        assertThrows(JacksonException.class, () -> load(rows -> tier(rows, 0).remove("packCost")));
        assertThrows(JacksonException.class, () -> load(rows -> tier(rows, 0).put("tierId", 0.2)));
        assertThrows(JacksonException.class, () -> load(rows -> tier(rows, 1).put("packCost", "238")));
    }

    private static ObjectNode tier(ArrayNode rows, int index) {
        return (ObjectNode) rows.get(index);
    }

    private static ObjectNode first(ArrayNode rows, int index, String field) {
        return (ObjectNode) rows.get(index).get(field).get(0);
    }

    private static void reject(Consumer<ArrayNode> mutation) {
        assertThrows(IllegalStateException.class, () -> load(mutation));
    }

    private static void load(Consumer<ArrayNode> mutation) throws IOException {
        var config = JSON.readTree(SOURCE.getContentAsByteArray());
        mutation.accept((ArrayNode) config.get("tiers"));
        new GrowthGiftRules(JSON, GRANTS, new ByteArrayResource(JSON.writeValueAsBytes(config)));
    }
}
