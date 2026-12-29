/** 验证冥域生效目录、共享扫荡档位和启动期拒收异常配置。 */
package com.funsgamex.mxzg.hades;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;

class HadesRulesTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final ClassPathResource source = new ClassPathResource("gameplay/hades-rules.json");

    /** 首通按原表最后一层单独升为五级宝石，扫荡两种附箱各累加六层。 */
    @Test
    void catalogSeparatesDifficultyFromActualFloorAndMergesRewards() {
        var rules = new HadesRules(mapper, source);
        assertEquals(140, rules.requiredRoleLevel());
        assertEquals(1, rules.requiredWorldLevel());
        assertEquals(30, rules.roundLimit());
        assertEquals(12, rules.maxFloor());
        assertEquals(6, rules.maxSweepCount());
        var tickets = List.of(new Reward(901826, 1), new Reward(901827, 1));
        var paid = List.of(tickets.getFirst(), tickets.getLast(), new Reward(900002, 500));
        for (int n = 1; n <= 6; n++) {
            assertEquals(n <= 3 ? tickets : paid, rules.sweepCost(n));
        }
        for (int domain : List.of(1, 2)) {
            assertEquals(6, rules.floor(domain, 6).showFloor());
            assertEquals(1, rules.floor(domain, 7).showFloor());
            assertEquals(2, rules.floor(domain, 7).difficulty());
            assertEquals(1031004, rules.floor(domain, 11).firstReward().get(1).itemId());
            assertEquals(1031005, rules.floor(domain, 12).firstReward().get(1).itemId());
            var cleared = rules.sweepRewards(domain, 12);
            assertEquals(15, cleared.size());
            assertEquals(new Reward(1031001, 12), cleared.getFirst());
            assertEquals(new Reward(904200 + domain, 6), cleared.get(2));
            assertEquals(new Reward(904202 + domain, 6), cleared.get(9));
        }
        assertThrows(IllegalArgumentException.class, () -> rules.floor(1, 13));
        assertThrows(IllegalArgumentException.class, () -> rules.floor(2, 0));
        assertThrows(IllegalArgumentException.class, () -> rules.sweepRewards(3, 1));
        assertThrows(IllegalArgumentException.class, () -> rules.sweepCost(0));
    }

    /** 数值类型、倍率、售票数量、任务奖励与扫荡费用任何一项错位均阻止启动。 */
    @Test
    void rejectsCorruptedRulesBeforeServingRequests() throws IOException {
        var text = source.getContentAsString(StandardCharsets.UTF_8);
        for (String[] pair : List.of(
                new String[]{"\"requiredRoleLevel\":140", "\"requiredRoleLevel\":\"140\""},
                new String[]{"\"floor\":1,", "\"floor\":1.5,"},
                new String[]{"\"hpRate\":500000", "\"hpRate\":500001"},
                new String[]{"\"itemId\":901826", "\"itemId\":901827"},
                new String[]{"\"itemId\":1031005", "\"itemId\":1031004"},
                new String[]{"\"itemId\":904204", "\"itemId\":904203"},
                new String[]{"\"quantity\":500", "\"quantity\":499"})) {
            String bad = text.replaceFirst(pair[0], pair[1]);
            var changed = new ByteArrayResource(bad.getBytes(StandardCharsets.UTF_8));
            assertThrows(IllegalStateException.class, () -> new HadesRules(mapper, changed), pair[0]);
        }
    }
}
