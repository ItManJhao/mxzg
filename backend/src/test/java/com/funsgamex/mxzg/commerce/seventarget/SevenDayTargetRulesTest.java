/**
 * 使用正式物品、英雄与神装配置验证 018 启动预检，内存修改的错误规则不得进入活动服务。
 */
package com.funsgamex.mxzg.commerce.seventarget;

import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetRules.Box;
import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetRules.Metric;
import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.hero.GodEquipmentRules;
import com.funsgamex.mxzg.hero.HeroGrantService;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.EnumSet;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

class SevenDayTargetRulesTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final RewardGrantService GRANTS = grants();

    /** 不访问角色，真实预检 952 项和 32 箱并核对跨轮 ID、零充上限与展示字段。 */
    @Test
    void preflightsEveryRewardUsingTheSharedGrantService() {
        var grants = spy(GRANTS);
        var rules = new SevenDayTargetRules(MAPPER, grants);
        verify(grants, times(984)).requireSupported(anyList());
        verify(grants, times(984)).requireSupportedPlan(anyList());
        assertEquals(8, rules.totalRounds());
        assertEquals(13, rules.unlockLevel());
        assertEquals("CNY", rules.currency());
        var metrics = EnumSet.noneOf(Metric.class);
        for (int round = 1; round <= 8; round++) {
            var tasks = rules.tasks(round);
            assertEquals(119, tasks.size());
            assertEquals(98, tasks.stream().filter(task -> task.kind() == 1).count());
            assertEquals(105, tasks.stream().filter(task -> task.metric() != Metric.TOTAL_RECHARGE).count());
            assertEquals(7, tasks.stream().filter(task -> task.kind() == 2 && task.diamondCost() == 0).count());
            assertEquals(List.of(20, 50, 70, 100), rules.boxes(round).stream().map(Box::requiredScore).toList());
            assertEquals(7, rules.icons(round).size());
            tasks.forEach(task -> metrics.add(task.metric()));
        }
        assertEquals(27, metrics.size());
        assertEquals(EnumSet.allOf(Metric.class), metrics);
        assertEquals(2801, rules.task(1, 2).tabTitleKey());
        assertEquals(53259, rules.task(1, 2).descKey());
        assertEquals("act_recharge", rules.task(1, 2).jumpArg());
        assertEquals(1, rules.task(1, 2).jumpType());
        assertEquals(99, rules.task(1, 16).target());
        assertEquals(150, rules.task(1, 16).diamondCost());
        assertEquals(3000, rules.task(1, 84).target());
        assertEquals(2500, rules.task(1, 84).diamondCost());
        assertEquals(List.of(new Reward(2000004, 1)), rules.task(1, 84).rewards());
        assertEquals(1, rules.task(1, 93).target());
        assertEquals(15000, rules.task(8, 951).target());
        assertEquals(5000, rules.task(8, 951).diamondCost());
        assertEquals(List.of(new Reward(20505009, 50)), rules.task(8, 951).rewards());
        assertEquals(100, rules.box(8, 32).requiredScore());
        assertNull(rules.box(7, 32));
        assertNull(rules.task(1, 951));
        assertThrows(UnsupportedOperationException.class, () -> rules.task(1, 1).rewards().clear());
    }

    /** 错误整卡、末轮未知物品和零数量组合奖励均须定位到具体任务或宝箱。 */
    @Test
    void rejectsHeroBatchesAndBrokenFinalBox() throws IOException {
        var config = readConfig();
        var first = (ObjectNode) config.path("rounds").get(0).path("tasks").get(0).path("rewards").get(0);
        first.put("itemId", 10505009);
        assertRejected(config, "任务 1 禁止批量整卡");

        config = readConfig();
        var last = (ObjectNode) config.path("rounds").get(7).path("boxes").get(3).path("rewards").get(1);
        last.put("itemId", 30404012);
        assertRejected(config, "宝箱 32 禁止批量整卡");
        last.put("itemId", 99999999);
        assertRejected(config, "奖励无效：宝箱 32");
        last.put("itemId", 20105015);
        last.put("quantity", 0);
        assertRejected(config, "奖励无效：宝箱 32");
    }

    /** 其他地区门槛、错位的巨惠与回退到原整卡都会在启动时拒绝。 */
    @Test
    void rejectsOverlaysAndInvalidDealSlots() throws IOException {
        var config = readConfig();
        var task = (ObjectNode) config.path("rounds").get(7).path("tasks").get(117);
        task.put("target", 2000000);
        assertRejected(config, "任务 951 CNY 分门槛");
        task.put("target", 15000);
        task.put("diamondCost", 0);
        assertRejected(config, "任务 951 钻石价格");
        task.put("diamondCost", 5000);
        ((ObjectNode) task.path("rewards").get(0)).put("itemId", 10505009);
        assertRejected(config, "任务 951 金属大师碎片");
    }

    private static RewardGrantService grants() {
        var heroes = new HeroGrantService(null, null, new HeroGrowthRules(MAPPER), null, null, null, null, MAPPER, null);
        var equipment = new GodEquipmentRepository(null, new GodEquipmentRules(MAPPER));
        return new RewardGrantService(null, null, null, null, null, null, null, null, MAPPER, heroes, equipment, null);
    }

    private static ObjectNode readConfig() throws IOException {
        try (var input = new ClassPathResource("gameplay/commerce-seven-day-target-rules.json").getInputStream()) {
            return (ObjectNode) MAPPER.readTree(input);
        }
    }

    private static void assertRejected(ObjectNode config, String label) {
        var resource = new ByteArrayResource(MAPPER.writeValueAsBytes(config));
        var failure = assertThrows(IllegalStateException.class, () -> new SevenDayTargetRules(MAPPER, GRANTS, resource));
        assertTrue(failure.getMessage().contains(label), failure::getMessage);
    }
}
