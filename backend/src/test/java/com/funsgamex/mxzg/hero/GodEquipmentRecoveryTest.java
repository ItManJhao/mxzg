/** 从已核对的 45 组固定返还独立验证全部神装模板，防止把导出结果本身作为期望。 */
package com.funsgamex.mxzg.hero;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.funsgamex.mxzg.hero.GodEquipmentRepository.Item;
import com.funsgamex.mxzg.hero.GodEquipmentRules.Cost;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class GodEquipmentRecoveryTest {
    // 每行对应一档星级。按品质 2/3/4、套装 1–4/5–8/10–13 排列，三列为洗练石、精魄、升星石。
    private static final int[][][] BASE = {
        {{4,0,0}, {6,0,0}, {7,0,0}, {7,0,0}, {9,0,0}, {10,0,0}, {9,0,0}, {12,0,0}, {14,0,0}},
        {{6,1,5}, {10,2,10}, {13,3,15}, {12,2,10}, {16,4,20}, {19,6,30}, {18,4,20}, {23,8,40}, {27,12,80}},
        {{10,2,11}, {14,4,20}, {19,6,28}, {17,3,22}, {23,6,36}, {28,9,49}, {27,5,38}, {34,10,63}, {40,15,107}},
        {{14,3,21}, {18,6,34}, {25,9,47}, {22,4,39}, {30,8,59}, {37,12,77}, {36,6,65}, {45,12,97}, {53,18,147}},
        {{18,4,35}, {22,8,52}, {31,12,72}, {27,5,61}, {37,10,89}, {46,15,114}, {45,7,101}, {56,14,142}, {66,21,200}}
    };

    /** V110 回执只写生效词条，缺少 V127 四项时沿用未洗、未锁的初值。 */
    @Test
    void oldUpgradeResultStillDeserializesWithoutWashFields() {
        var legacy = """
                {"instanceId":"c559d70a-ff87-4b96-9922-4bbeaa11a2bd","templateId":1051101,"slot":1,
                 "heroId":null,"modifiers":[{"type":220,"level":4}],"attributes":[{"type":220,"value":641}],
                 "star":2,"quality":3}
                """;
        var item = new ObjectMapper().readValue(legacy, Item.class);
        assertEquals(List.of(new GodEquipmentRepository.Modifier(220, 4, false)), item.modifiers());
        assertEquals(0, item.washNum());
        assertEquals(0, item.candidateRevision());
        assertEquals(List.of(), item.washModifiers());
    }

    /** 单件返还等于当前模板基础数和本件已付洗次的基础成本，禁止额外返钻或碎片。 */
    @Test
    void allTemplatesMatchTheAuditedMatrixAndRefundOnlyBaseWashCost() {
        var rules = new GodEquipmentRules(new ObjectMapper());
        int checked = 0;
        for (int star = 1; star <= 5; star++) {
            for (int quality = 2; quality <= 4; quality++) {
                for (int set : List.of(1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13)) {
                    int group = set <= 4 ? 0 : set <= 8 ? 1 : 2;
                    var base = BASE[star - 1][(quality - 2) * 3 + group];
                    for (int slot = 1; slot <= 4; slot++) {
                        int template = 1_030_000 + star * 10_000 + (quality - 2) * 1_000 + slot * 100 + set;
                        var definition = rules.require(template);
                        assertEquals(set, definition.setType());
                        for (int washes : quality == 2 ? List.of(0) : List.of(0, 3, 20)) {
                            var item = new Item("fixture", template, slot, null, List.of(), List.of(), star, quality,
                                    washes, washes, List.of());
                            var actual = rules.recover(item).stream().collect(Collectors.toMap(Cost::itemId, Cost::quantity));
                            assertEquals(expected(base, quality, washes), actual, template + " / " + washes);
                        }
                        checked++;
                    }
                }
            }
        }
        assertEquals(720, checked);
    }

    private static Map<Integer, Long> expected(int[] base, int quality, int washes) {
        var amounts = new HashMap<Integer, Long>();
        amounts.put(901814, base[0] + washes * (quality == 3 ? 2L : 4L));
        if (base[1] > 0) {
            amounts.put(901813, (long) base[1]);
        }
        if (base[2] > 0) {
            amounts.put(901816, (long) base[2]);
        }
        if (washes > 0) {
            amounts.put(900001, washes * (quality == 3 ? 50_000L : 100_000L));
        }
        return amounts;
    }
}
