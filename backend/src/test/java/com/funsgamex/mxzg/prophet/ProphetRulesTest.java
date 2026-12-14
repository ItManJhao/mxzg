/**
 * 用真实先知规则投影穷举整数权重区间。测试只替代启动发奖预检，不访问角色数据或数据库。
 */
package com.funsgamex.mxzg.prophet;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.random.RandomGenerator;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

class ProphetRulesTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final RewardGrantService grants = mock(RewardGrantService.class);
    private final ProphetRules rules = new ProphetRules(mapper, grants);

    /** 每对整数给出一次随机调用的预期上界和返回值，确保分母与除去自身后的候选一致。 */
    private static class Tickets implements RandomGenerator {
        private final int[] values;
        private int index;

        Tickets(int... values) {
            this.values = values;
        }

        @Override
        public int nextInt(int bound) {
            assertEquals(values[index++], bound);
            int ticket = values[index++];
            assertTrue(ticket >= 0 && ticket < bound);
            return ticket;
        }

        @Override
        public long nextLong() {
            throw new AssertionError("先知抽取只接受有界整数");
        }
    }

    /** 四池的每一个可能整数落点都必须匹配预览，不用抽样推测概率。 */
    @Test
    void previewMatchesEveryTicketAndPreflightsAllPositiveRewards() {
        assertEquals(20, rules.minimumLevel());
        assertEquals(new Reward(900601, 1), rules.drawCost());
        assertEquals(List.of(new Reward(900602, 30), new Reward(900603, 1)), rules.bonuses());
        int[][] totals = {{283, 12, 9000}, {276, 12, 8000}, {280, 12, 10000}, {712, 9, 10000}};
        var rewards = new HashSet<Integer>();
        var skipped = new HashSet<Integer>();
        int entries = 0;
        for (int pool = 1; pool <= 4; pool++) {
            for (int type = 1; type <= 3; type++) {
                var stage = rules.preview(pool, type);
                int total = totals[pool - 1][type - 1];
                int ticket = 0;
                assertEquals(total, stage.totalWeight());
                for (var entry : stage.entries()) {
                    entries++;
                    if (entry.weight() == 0) {
                        skipped.add(entry.id());
                        continue;
                    }
                    rewards.add(entry.reward().itemId());
                    int miss = type == 2 ? 30 : 7;
                    int expected = entry.kind() > 0 ? 0 : miss + 1;
                    for (int i = 0; i < entry.weight(); i++) {
                        var draw = rules.draw(pool, type == 3 ? 0 : 1, miss, new Tickets(total, ticket++));
                        assertEquals(new ProphetRules.Draw(type, entry.reward(), expected), draw);
                    }
                }
                assertEquals(total, ticket);
            }
        }
        assertEquals(158, entries);
        assertEquals(Set.of(57, 135), skipped);
        assertEquals(92, rewards.size());
        rewards.addAll(Set.of(900602, 900603));
        verify(grants).requireSupported(rewards);
    }

    /** 验证物品编号与实际星级、阵营不一致的条目，也保留同一种阵营碎片的不同数量。 */
    @Test
    void previewUsesWorkbookMetadataInsteadOfItemNumber() {
        var lightDark = rules.preview(4, 1).entries();
        var light = lightDark.stream().filter(entry -> entry.reward().itemId() == 20205019).findFirst().orElseThrow();
        assertEquals(4, light.element());
        assertEquals(5, light.star());
        assertEquals(10205019, light.templateId());
        var dark = lightDark.stream().filter(entry -> entry.reward().itemId() == 20505008).findFirst().orElseThrow();
        assertEquals(5, dark.element());
        assertEquals(4, dark.star());
        assertEquals(10505008, dark.templateId());
        var fire = rules.preview(1, 1).entries();
        assertEquals(List.of(15L, 20L, 25L), fire.stream().filter(row -> row.templateId() == 0)
                .map(entry -> entry.reward().quantity()).sorted().toList());
    }

    /** 火池首抽加一，连续三十次未清零后才保底。木池普通五星也可因 kind 清零。 */
    @Test
    void firstDrawAndGuaranteeFollowOnlyTotalAndSelectedPoolMiss() {
        var first = rules.draw(1, 0, 0, new Tickets(9000, 0));
        assertEquals(3, first.type());
        assertEquals(1, first.nextMiss());
        int miss = first.nextMiss();
        for (int i = 1; i < 30; i++) {
            var ordinary = rules.draw(1, i, miss, new Tickets(283, 250));
            assertEquals(1, ordinary.type());
            miss = ordinary.nextMiss();
        }
        assertEquals(30, miss);
        var guaranteed = rules.draw(1, 30, miss, new Tickets(12, 11));
        assertEquals(2, guaranteed.type());
        assertEquals(0, guaranteed.nextMiss());
        assertEquals(0, rules.draw(3, 31, 29, new Tickets(280, 250)).nextMiss());
        assertEquals(3, rules.draw(3, 0, 30, new Tickets(10000, 0)).type());
    }

    /** 原生四星升至五星仍走四星池。三系排除自身，拒绝光暗、未知模板和非法当前星级。 */
    @Test
    void swapChargesCurrentStarButKeepsInitialPool() {
        assertEquals(new Reward(900602, 20), rules.swapCost(4));
        assertEquals(new Reward(900602, 100), rules.swapCost(5));
        for (int source : List.of(10104004, 10204004, 10304004)) {
            assertTrue(rules.canSwap(source, 4));
            assertTrue(rules.canSwap(source, 5));
            assertFalse(rules.canSwap(source, 3));
            assertFalse(rules.canSwap(source, 6));
            assertEquals(source + 1, rules.swapTarget(source, new Tickets(100, 0, 400, 0)));
        }
        assertFalse(rules.canSwap(10405016, 5));
        assertFalse(rules.canSwap(10505008, 4));
        assertFalse(rules.canSwap(10205019, 5));
        assertFalse(rules.canSwap(999, 5));
        assertFalse(rules.canSwap(10204013, 4));
        assertTrue(rules.canSwap(10204013, 5));
        assertTrue(rules.canSwap(10105023, 5));
        assertEquals(10105007, rules.swapTarget(10105023, new Tickets(250, 0, 430, 0)));
    }

    /** 先抽五星彩池的 10/120/120 三段，再按组内非均匀权重抽目标，排自己不改变入组边界。 */
    @Test
    void fiveStarGroupOddsSurviveSourceExclusion() {
        assertEquals(10105008, rules.swapTarget(10105007, new Tickets(250, 0, 330, 0)));
        assertEquals(10105021, rules.swapTarget(10105007, new Tickets(250, 9, 330, 299)));
        assertEquals(10105022, rules.swapTarget(10105007, new Tickets(250, 9, 330, 300)));
        assertEquals(10105009, rules.swapTarget(10105007, new Tickets(250, 10, 300, 0)));
        assertEquals(10105015, rules.swapTarget(10105007, new Tickets(250, 129, 300, 299)));
        assertEquals(10105010, rules.swapTarget(10105007, new Tickets(250, 130, 600, 0)));
        assertEquals(10105019, rules.swapTarget(10105007, new Tickets(250, 249, 600, 599)));
        assertEquals(10205007, rules.swapTarget(10204013, new Tickets(250, 130, 400, 0)));
        assertEquals(10305010, rules.swapTarget(10305009, new Tickets(250, 10, 100, 99)));
        assertEquals(10305015, rules.swapTarget(10305021, new Tickets(250, 130, 510, 9)));
        assertEquals(10305006, rules.swapTarget(10305021, new Tickets(250, 130, 510, 10)));
    }

    /** 启动时即拒绝缺池、分母不一致、空权重阶段、排除自己后为空的置换组。 */
    @Test
    void brokenProjectionsFailBeforeAnyPlayerAction() throws IOException {
        byte[] data;
        try (var input = getClass().getResourceAsStream("/gameplay/prophet-rules.json")) {
            data = input.readAllBytes();
        }
        var missing = mapper.readTree(data);
        ((ArrayNode) missing.path("pools")).remove(3);
        assertThrows(IllegalStateException.class, () -> new ProphetRules(mapper, grants, mapper.writeValueAsBytes(missing)));

        var changed = mapper.readTree(data);
        var stage = (ObjectNode) changed.path("pools").get(1).path("stages").get(0);
        stage.put("totalWeight", 1);
        assertThrows(IllegalStateException.class, () -> new ProphetRules(mapper, grants, mapper.writeValueAsBytes(changed)));
        stage.put("totalWeight", 0);
        stage.path("entries").forEach(row -> ((ObjectNode) row).put("weight", 0));
        assertThrows(IllegalStateException.class, () -> new ProphetRules(mapper, grants, mapper.writeValueAsBytes(changed)));

        var single = mapper.readTree(data);
        var targets = single.path("swapPools").get(0).path("groups").get(0).path("targets");
        for (int i = 1; i < targets.size(); i++) {
            ((ObjectNode) targets.get(i)).put("weight", 0);
        }
        assertThrows(IllegalStateException.class, () -> new ProphetRules(mapper, grants, mapper.writeValueAsBytes(single)));
    }
}
