/** 核对冒险日记源规则布局、4A 替换及启动时的奖励校验覆盖。 */
package com.funsgamex.mxzg.commerce.adventurediary;

import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryRules.Kind;
import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryRules.Task;
import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryRules.Tier;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardPlanValidator;
import java.io.IOException;
import java.util.EnumSet;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

class AdventureDiaryRulesTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();

    /** 每日 75 XP，八轮首日先知目标和剩余 16 条替换均沿用原 ID、槽位和经验。 */
    @Test
    void keepsEveryRoundAndReplacementInItsOriginalSlot() {
        var validator = mock(RewardPlanValidator.class);
        var rules = new AdventureDiaryRules(MAPPER, validator);
        assertEquals(8, rules.totalRounds());
        assertEquals(7, rules.activeDays());
        assertEquals(13, rules.unlockLevel());
        var knownKinds = EnumSet.noneOf(Kind.class);
        for (int round = 1; round <= 8; round++) {
            int offset = (round - 1) * 49;
            assertEquals(new Task(offset + 7, Kind.PROPHECY, 0, 1, 15, 53241), rules.tasks(round, 1).get(6));
            assertEquals(new Task(offset + 14, Kind.SUMMON, 3, 3, 15, 53206), rules.tasks(round, 2).get(6));
            assertEquals(new Task(offset + 13, Kind.COMBINE_EQUIP, 0, 1, 10, 53227), rules.tasks(round, 2).get(5));
            assertEquals(new Task(offset + 34, Kind.COMBINE_EQUIP, 0, 1, 10, 53227), rules.tasks(round, 5).get(5));
            for (int day = 1; day <= 7; day++) {
                List<Task> tasks = rules.tasks(round, day);
                assertEquals(7, tasks.size());
                assertEquals(75, tasks.stream().mapToInt(Task::xp).sum());
                tasks.forEach(task -> knownKinds.add(task.kind()));
            }
            assertEquals(List.of(30L, 80L, 140L, 205L, 275L, 350L, 430L, 515L),
                    rules.levelTiers(round).stream().map(Tier::threshold).toList());
            assertEquals(List.of(1500L, 3000L, 7800L, 15000L, 30000L, 45000L, 100000L),
                    rules.rechargeTiers(round).stream().map(Tier::threshold).toList());
        }
        assertEquals(EnumSet.allOf(Kind.class), knownKinds);
        verify(validator, times(120)).requireSupported(anyList());
    }

    /** 最后一轮最后一档的箱子校验失败也会阻止服务启动。 */
    @Test
    void rejectsUnsupportedRewardInFinalRound() throws IOException {
        var config = readConfig();
        var reward = (ObjectNode) config.path("rounds").get(7).path("rechargeTiers").get(6).path("rewards").get(1);
        reward.put("itemId", 905216);
        var validator = mock(RewardPlanValidator.class);
        var rejected = new IllegalArgumentException("缺少开箱兑换分支");
        doThrow(rejected).when(validator).requireSupported(List.of(new Reward(900002, 10_000), new Reward(905216, 1)));
        var failure = assertThrows(IllegalStateException.class,
                () -> new AdventureDiaryRules(MAPPER, validator, new ByteArrayResource(MAPPER.writeValueAsBytes(config))));
        assertEquals("冒险日记奖励无效：8 轮累充奖 7", failure.getMessage());
        assertSame(rejected, failure.getCause());
    }

    private static ObjectNode readConfig() throws IOException {
        try (var input = new ClassPathResource("gameplay/commerce-adventure-diary-rules.json").getInputStream()) {
            return (ObjectNode) MAPPER.readTree(input);
        }
    }
}
