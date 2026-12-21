/**
 * 星盘规则启动专项。直接读取随包规则和物品表，独立篡改内存副本验证拒绝启动。
 * 覆盖两页属性、技能与材料边界，角色的点亮、扣费和重置由服务测试负责。
 */
package com.funsgamex.mxzg.astrolabe;

import com.funsgamex.mxzg.astrolabe.HeroAstrolabeRules.Attribute;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class HeroAstrolabeRulesTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final ClassPathResource SOURCE = new ClassPathResource("gameplay/hero-astrolabe-rules.json");

    /** 五系元素各自给固定属性，三组技能分别按火水木光暗给暴击、暴伤和成长率。 */
    @Test
    void loadsAllElementAndSkillEffectsAndSupportsMaterials() {
        var rules = new HeroAstrolabeRules(MAPPER);
        var grants = new RewardGrantService(null, null, null, null, null, null, null, null, MAPPER);
        new HeroAstrolabeRules.MaterialCheck(rules, grants);
        assertEquals(30, rules.requiredLevel());
        assertEquals(new Reward(908001, 10), rules.drawCost());
        assertEquals(new Reward(908004, 20), rules.resetCost());
        for (int element = 1; element <= 5; element++) {
            assertEquals(List.of(new Attribute(element, 223, 10_000), new Attribute(element, 220, 500),
                    new Attribute(element, 101, 30)), rules.element(element));
            assertEquals(List.of(new Attribute(element, 207, 700)), rules.skill(element));
            assertEquals(List.of(new Attribute(element, 222, 1_200)), rules.skill(element + 5));
            assertEquals(List.of(new Attribute(element, 120, 500)), rules.skill(element + 10));
        }
        assertThrows(IllegalArgumentException.class, () -> rules.element(0));
        assertThrows(IllegalArgumentException.class, () -> rules.skill(16));
        assertThrows(IllegalArgumentException.class, () -> rules.node(31));
    }

    /** 跨第 15、16 点后普通点继续加比例，验证满盘增量及按当前配置返还的两项总量。 */
    @Test
    void coversBothPagesAndFullRefund() {
        var rules = new HeroAstrolabeRules(MAPPER);
        int[] stars = {25, 27, 29, 31, 33, 35, 37, 39, 42, 45, 48, 51, 54, 57, 60,
                61, 62, 63, 65, 67, 70, 72, 74, 77, 79, 81, 84, 86, 88, 91};
        var global = new HashMap<Integer, Long>();
        var refund = new HashMap<Integer, Long>();
        for (int index = 1; index <= 30; index++) {
            var node = rules.node(index);
            assertEquals(index, node.nodeIndex());
            assertEquals(stars[index - 1], node.requiredStar());
            if (index % 3 != 0) {
                assertNull(node.cost());
                assertEquals(List.of(), node.skillIds());
                var attr = node.attributes().getFirst();
                assertEquals(0, attr.element());
                global.merge(attr.type(), attr.value(), Long::sum);
                continue;
            }
            assertEquals(List.of(), node.attributes());
            var options = switch (index) {
                case 6, 21 -> List.of(1, 2, 3, 4, 5);
                case 9, 24 -> List.of(6, 7, 8, 9, 10);
                default -> List.of(11, 12, 13, 14, 15);
            };
            assertEquals(options, node.skillIds());
            refund.merge(node.cost().itemId(), node.cost().quantity(), Long::sum);
        }
        assertEquals(Map.of(220, 500L, 223, 10_000L, 201, 2_700L, 102, 2_700L), global);
        assertEquals(Map.of(908002, 120L, 908003, 30L), refund);
    }

    /** 错误等级、消耗、元素归属和技能属性都必须阻止启动。 */
    @Test
    void rejectsGateMaterialAndElementDrift() throws IOException {
        reject("", row -> row.put("requiredLevel", 29));
        reject("", row -> row.put("requiredLevel", "30"));
        reject("/drawCost", row -> row.put("quantity", 10.0));
        reject("/resetCost", row -> row.put("itemId", 908001));
        reject("", row -> ((ArrayNode) row.get("elements")).remove(4));
        reject("/elements/0", row -> row.put("element", 2));
        reject("/elements/2/attributes/0", row -> row.put("element", 0));
        reject("/elements/4/attributes/2", row -> row.put("value", 31));
        reject("", row -> ((ArrayNode) row.get("skills")).remove(1));
        reject("/skills/4", row -> row.put("skillId", 6));
        reject("/skills/5/attributes/0", row -> row.put("type", 207));
        reject("/skills/10/attributes/0", row -> row.put("value", 499));
        reject("/skills/14/attributes/0", row -> row.put("element", 1));
    }

    /** 普通点不得带消耗或技能，技能点不能改组、缺项、换材料或混入固定属性。 */
    @Test
    void rejectsNodeSequenceChoiceAndCostDrift() throws IOException {
        reject("", row -> ((ArrayNode) row.get("nodes")).remove(29));
        reject("/nodes/1", row -> row.put("nodeIndex", 1));
        reject("/nodes/15", row -> row.put("requiredStar", 60));
        reject("/nodes/0/attributes/0", row -> row.put("type", 201));
        reject("/nodes/15/attributes/0", row -> row.put("value", 301));
        reject("/nodes/1", row -> row.putObject("cost").put("itemId", 908002).put("quantity", 10));
        reject("/nodes/3", row -> ((ArrayNode) row.get("skillIds")).add(1));
        reject("/nodes/2", row -> ((ArrayNode) row.get("attributes")).addObject());
        reject("/nodes/5", row -> ((ArrayNode) row.get("skillIds")).remove(4));
        reject("/nodes/8", row -> ((ArrayNode) row.get("skillIds")).set(2, 7));
        reject("/nodes/20", row -> ((ArrayNode) row.get("skillIds")).set(0, 11));
        reject("/nodes/14/cost", row -> row.put("itemId", 908002));
        reject("/nodes/17/cost", row -> row.put("quantity", 10));
        reject("/nodes/29", row -> row.remove("cost"));
    }

    /** 一次只修改一处，避免未能识别的配置错误被另一处异常掩盖。 */
    private static void reject(String path, Consumer<ObjectNode> mutate) throws IOException {
        var root = MAPPER.readTree(SOURCE.getContentAsByteArray());
        mutate.accept((ObjectNode) root.at(path));
        var corrupt = new ByteArrayResource(MAPPER.writeValueAsBytes(root));
        assertThrows(IllegalStateException.class, () -> new HeroAstrolabeRules(MAPPER, corrupt), path);
    }
}
