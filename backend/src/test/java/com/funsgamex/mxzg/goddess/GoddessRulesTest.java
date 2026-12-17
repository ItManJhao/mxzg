/** 女神同源表与重置报价回归，使用实际导出规则，不修改角色或库存。 */
package com.funsgamex.mxzg.goddess;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.goddess.GoddessRepository.Progress;
import com.funsgamex.mxzg.goddess.GoddessService.Cost;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class GoddessRulesTest {
    private final ObjectMapper mapper = new ObjectMapper();

    /** 铸魂按基础等级读上限，洗炼到达该级的单步增量与累计属性分开读取。 */
    @Test
    void readsSoulAndWashBoundaries() throws IOException {
        var rules = new GoddessRules(mapper);
        assertEquals(30, rules.soul(1).limit());
        assertEquals(130, rules.soul(2).limit());
        assertEquals(4930, rules.soul(50).limit());
        assertEquals(Map.of(223, 500L, 220, 50L), rules.soul(50).attributes());
        assertEquals(List.of(new Cost(901811, 1)), rules.soul(50).costs());
        assertEquals(2, rules.wash(0).requiredLevel());
        assertEquals(List.of(new Cost(901506, 1), new Cost(901505, 4)), rules.wash(0).costs());
        assertTrue(rules.wash(0).attributes().values().stream().allMatch(value -> value == 0));
        assertEquals(Map.of(201, 100L), rules.wash(1).addAttributes());
        assertEquals(Map.of(102, 100L), rules.wash(2).addAttributes());
        assertEquals(100L, rules.wash(2).attributes().get(201));
        assertEquals(100L, rules.wash(2).attributes().get(102));
        assertEquals(200, rules.washMaxLevel());
        assertTrue(rules.wash(200).costs().isEmpty());
        assertEquals(160L, rules.wash(200).attributes().get(101));
        assertEquals(4000L, rules.wash(200).attributes().get(222));
    }

    /** 重置次数超过原表末档仍按最后一档计费。 */
    @Test
    void quotesResetByNextOrdinal() throws IOException {
        var rules = new GoddessRules(mapper);
        for (int ordinal : List.of(1, 5, 6, 10, 11, 99999, 100000, Integer.MAX_VALUE)) {
            long diamonds = ordinal <= 5 ? 100 : ordinal <= 10 ? 200 : 500;
            assertEquals(List.of(new Cost(900002, diamonds)), rules.resetCosts(ordinal));
        }
    }

    /** 三级已满、四级两次培养，再加各一次突破、技能、精炼与七魂。洗炼进度无返还。 */
    @Test
    void refundsCompletedStepsAndPartialExperienceOnce() throws IOException {
        var rules = new GoddessRules(mapper);
        assertEquals(List.of(new Cost(900001, 892820), new Cost(901501, 212), new Cost(901502, 1),
                        new Cost(901503, 10), new Cost(901504, 50000), new Cost(901811, 7)),
                rules.refunds(new Progress(13, 1, 4, 20, 2, 1, 1, 7, 2, 0)));
        assertEquals(List.of(new Cost(901811, 30)),
                rules.refunds(new Progress(13, 1, 1, 0, 1, 0, 0, 30, 200, 0)));
        assertTrue(rules.refunds(new Progress(13, 1, 1, 0, 1, 0, 0, 0, 200, 1)).isEmpty());
    }

    /** 满级已付金币超过 32 位整数上限，不能在汇总时截断。 */
    @Test
    void refundsFullTrainingWithoutNarrowingGold() throws IOException {
        var rules = new GoddessRules(mapper);
        assertEquals(List.of(new Cost(900001, 11_166_086_860L), new Cost(901501, 1_006_678),
                        new Cost(901502, 2068), new Cost(901503, 940), new Cost(901504, 4_250_000),
                        new Cost(901811, 4930)),
                rules.refunds(new Progress(13, 1, 50, 0, 12, 60, 25, 4930, 200, 0)));
    }

    /** 分别破坏经验整除、魂材、洗炼增量和重置连续性，验证启动阶段逐项拒绝。 */
    @Test
    void rejectsBrokenTrainingTables() throws IOException {
        try (var input = getClass().getResourceAsStream("/gameplay/goddess-rules.json")) {
            var source = mapper.readValue(input, GoddessRules.Source.class);
            var level = source.levels().getFirst();
            source.levels().set(0, new GoddessRules.Level(1, 476, 56, 108, 13, 3, 70, level.costs()));
            assertThrows(IllegalStateException.class, () -> GoddessRules.validate(source));
            source.levels().set(0, level);

            var soul = source.souls().getFirst();
            source.souls().set(0, new GoddessRules.Soul(1, 30, List.of(new Cost(901811, 2)), soul.attributes()));
            assertThrows(IllegalStateException.class, () -> GoddessRules.validate(source));
            source.souls().set(0, soul);

            var wash = source.washes().get(1);
            source.washes().set(1, new GoddessRules.Wash(1, 2, wash.costs(), Map.of(102, 100L), wash.attributes()));
            assertThrows(IllegalStateException.class, () -> GoddessRules.validate(source));
            source.washes().set(1, wash);

            source.resets().removeFirst();
            assertThrows(IllegalStateException.class, () -> GoddessRules.validate(source));
        }
    }
}
