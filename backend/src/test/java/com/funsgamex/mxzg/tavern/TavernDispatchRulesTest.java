/** 酒馆刷新选池测试。使用固定最小随机值，隔离普通保底和特权保底的星级占位。 */
package com.funsgamex.mxzg.tavern;

import java.util.List;
import java.util.Map;
import java.util.random.RandomGenerator;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;

class TavernDispatchRulesTest {
    /** 固定随机数始终选择权重池第一项，常规补位只产生一星，保底可单独观察。 */
    @Test
    void privilegeGuaranteesCoexistAndKeepTheOrdinaryFourStarSlot() throws Exception {
        var rules = new TavernDispatchRules(new ObjectMapper());
        RandomGenerator lowest = () -> 0L;

        assertEquals(List.of(1, 1, 1, 1, 4), stars(rules.draw(1, Map.of(), Map.of(), true, false, lowest)));
        assertEquals(List.of(1, 1, 1, 1, 1), stars(rules.draw(2, Map.of(), Map.of(), false, false, lowest)));
        assertEquals(List.of(1, 1, 1, 1, 4), stars(rules.draw(3, Map.of(), Map.of(), false, false, lowest)));
        assertEquals(List.of(1, 1, 1, 4, 5), stars(rules.draw(3, Map.of(), Map.of(), false, true, lowest)));
    }

    private static List<Integer> stars(TavernDispatchRules.Refresh refresh) {
        return refresh.tasks().stream().map(TavernDispatchRules.TaskRule::stars).toList();
    }
}
