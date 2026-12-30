/** 浮空岛开场规则、经济表边界和损坏配置的拒收回归。 */
package com.funsgamex.mxzg.floating;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

class FloatingIslandsRulesTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final ClassPathResource source = new ClassPathResource("gameplay/floating-islands-rules.json");

    /** 跨年一整周按上海活动日取值，购买次数不读 system 表过时上限。 */
    @Test
    void scheduleAndPrices() {
        var rules = new FloatingIslandsRules(mapper, source);
        var monday = LocalDate.of(2026, 12, 28);
        for (int offset = 0; offset < 7; offset++) {
            assertEquals(List.of(1, 3, 5).contains(offset), rules.isEventDay(monday.plusDays(offset)));
        }
        assertEquals(85, rules.requiredRoleLevel());
        assertEquals(1, rules.requiredWorldLevel());
        assertEquals(LocalTime.of(10, 0), rules.startTime());
        assertEquals(LocalTime.of(22, 0), rules.endTime());
        assertEquals(3, rules.freeAttempts());
        assertEquals(List.of(new Reward(902034, 500)), rules.challengeRewards());
        assertEquals(10, rules.maxBuyCount());
        int cost = 0;
        for (int number = 1; number <= rules.maxBuyCount(); number++) {
            assertEquals(number <= 5 ? 100 : 200, rules.buyPrice(number));
            cost += rules.buyPrice(number);
        }
        assertEquals(1500, cost);
        assertThrows(IllegalArgumentException.class, () -> rules.buyPrice(0));
        assertThrows(IllegalArgumentException.class, () -> rules.buyPrice(11));
    }

    /** 排名奖励截止第 500 名。比较临界点前一单位和临界点，两个档位之间只返回旧档。 */
    @Test
    void allCutoffs() {
        var rules = new FloatingIslandsRules(mapper, source);
        assertTrue(rules.rankRewards(0).isEmpty());
        for (int i = 1; i <= 500; i++) {
            assertEquals(2, rules.rankRewards(i).size());
        }
        assertEquals(List.of(new Reward(902034, 600), new Reward(900002, 60)), rules.rankRewards(50));
        assertEquals(List.of(new Reward(902034, 480), new Reward(900002, 42)), rules.rankRewards(51));
        assertEquals(List.of(new Reward(902034, 240), new Reward(900002, 24)), rules.rankRewards(500));
        assertTrue(rules.rankRewards(501).isEmpty());
        assertTrue(rules.rankRewards(1001).isEmpty());
        assertTrue(rules.damageRewards(4_999_999_999L).isEmpty());
        long previous = 0;
        for (int n = 1; n <= 12; n++) {
            long threshold = (n < 12 ? n : 14) * 5_000_000_000L;
            assertEquals(previous, rules.damageThreshold(threshold - 1));
            assertEquals(threshold, rules.damageThreshold(threshold));
            assertEquals(new Reward(902034, 200 + 300L * (n - 1)), rules.damageRewards(threshold).getFirst());
            previous = threshold;
        }
        assertEquals(List.of(new Reward(902034, 3500), new Reward(900001, 1_000_000)),
                rules.damageRewards(Long.MAX_VALUE));
    }

    /** 非整数、比例损坏、排名缺口、越界结算及字段漂移均阻止启动。 */
    @Test
    void invalidCatalogRejected() throws IOException {
        var data = source.getContentAsString(StandardCharsets.UTF_8);
        for (var broken : List.of(data.replace("990000000000", "990000000001"),
                data.replace("43718499000000", "43718499000001"), data.replace("map55", "map54"),
                data.replace("2,4,6", "2,4,5"), data.replace("200,200", "200.0,200"),
                data.replace("\"first\":51,", "\"first\":52,"),
                data.replace("\"payable\":false", "\"payable\":true"), data + " {}")) {
            assertNotEquals(data, broken);
            assertThrows(IllegalStateException.class, () -> new FloatingIslandsRules(mapper,
                    new ByteArrayResource(broken.getBytes(StandardCharsets.UTF_8))));
        }
    }
}
