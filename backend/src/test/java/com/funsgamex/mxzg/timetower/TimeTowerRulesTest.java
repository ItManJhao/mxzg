/** 时空魔塔在有效表全量验证守军、门槛及跨层跳关，不依赖开发服数据。 */
package com.funsgamex.mxzg.timetower;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.time.LocalTime;
import java.util.HashSet;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

class TimeTowerRulesTest {
    private static final TimeTowerRules RULES = new TimeTowerRules(new ObjectMapper(),
            new ClassPathResource("gameplay/time-tower-rules.json"));

    @Test
    void allMissionsKeepIndividualGuardsAndRealCurrency() {
        assertEquals(95, RULES.requiredRoleLevel());
        assertEquals(1, RULES.requiredWorldLevel());
        assertEquals(3, RULES.maxHearts());
        assertEquals(LocalTime.of(23, 30), RULES.closingTime());
        assertEquals(1000, RULES.limit());
        var ids = new HashSet<Integer>();
        int coinMissions = 0;
        int bosses = 0;
        long coins = 0;
        for (int mission = 1; mission <= RULES.limit(); mission++) {
            assertEquals(mission >= 722 ? 25 : 0, RULES.requiredJewelStars(mission));
            var positions = new HashSet<Integer>();
            for (var unit : RULES.guards(mission)) {
                assertTrue(ids.add(unit.id()));
                assertTrue(unit.position() >= 1 && unit.position() <= 8 && positions.add(unit.position()));
            }
            assertEquals(6, positions.size());
            var actual = RULES.rewards(mission);
            assertFalse(actual.isEmpty());
            assertTrue(actual.stream().noneMatch(r -> r.itemId() == 901903));
            if (actual.contains(new Reward(902035, 50))) {
                coinMissions++;
            }
            coins += amount(actual, 902035);
            var step = RULES.advance(mission, 1, List.of());
            if (mission % 7 == 0) {
                assertEquals(0, step.mark());
                assertEquals(0, step.jumpedCount());
                bosses++;
            } else {
                assertEquals(1, step.mark());
                assertEquals(Math.min(1000, mission + 6 - mission % 7), step.jumpedToMission());
            }
        }
        assertEquals(142, bosses);
        assertEquals(6000, ids.size());
        assertEquals(898, coinMissions);
        assertEquals(44_900, coins);
        assertEquals(List.of(10, 10, 10, 11, 11, 11), stars(19));
        assertEquals(List.of(12, 12, 12, 13, 13, 13), stars(56));
        assertEquals(0, RULES.requiredJewelStars(1001));
        assertThrows(IllegalArgumentException.class, () -> RULES.guards(1001));
    }

    private static List<Integer> stars(int mission) {
        return RULES.guards(mission).stream().map(TimeTowerRules.Guard::star).toList();
    }

    private static long amount(List<Reward> rewards, int itemId) {
        return rewards.stream().filter(r -> r.itemId() == itemId).mapToLong(Reward::quantity).sum();
    }

    @Test
    void marksAndJumpRespectBossGatesAndLastGroup() {
        var expected = List.of(1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5, 5, 5, 5);
        for (int round = 1; round <= 15; round++) {
            var step = RULES.advance(1, round, List.of());
            assertEquals(expected.get(round - 1), step.mark());
            assertEquals(round <= 3 ? 5 : 0, step.jumpedCount());
        }
        var jump = RULES.advance(1, 3, List.of());
        assertEquals(RULES.rewards(1), jump.rewards());
        assertEquals(250, amount(jump.jumpRewards(), 902035));
        assertEquals(300, amount(jump.totalRewards(), 902035));
        assertEquals(2, amount(jump.totalRewards(), 1001008));
        assertTrue(jump.marks().isEmpty());
        assertEquals(List.of(5, 4), RULES.advance(2, 9, List.of(5)).marks());
        assertTrue(RULES.advance(3, 9, List.of(5, 4)).marks().isEmpty());
        assertEquals(720, RULES.advance(715, 3, List.of()).jumpedToMission());
        assertEquals(721, RULES.advance(721, 1, List.of()).jumpedToMission());
        var last = RULES.advance(999, 1, List.of(2));
        assertEquals(1000, last.jumpedToMission());
        assertEquals(List.of(2, 1), last.marks());
        assertEquals(RULES.rewards(1000), last.jumpRewards());
        assertEquals(List.of(5), RULES.advance(1000, 15, List.of()).marks());
        assertThrows(IllegalArgumentException.class, () -> RULES.advance(1, 0, List.of()));
        assertThrows(IllegalArgumentException.class, () -> RULES.advance(1, 16, List.of()));
    }

    @Test
    void weeklyRewardUsesTenBandsIncludingJoinAndUnboundedRank() {
        assertEquals(990000621, RULES.titleLangId());
        assertEquals(990000622, RULES.contentLangId());
        int[] last = {1, 2, 3, 10, 20, 50, 100, 300, 1000, 1001};
        int[] coins = {2000, 1500, 1000, 1000, 800, 700, 600, 500, 400, 300};
        for (int i = 0; i < last.length; i++) {
            var prizes = RULES.rankRewards(last[i]);
            assertEquals(coins[i], amount(prizes, 902035));
            assertEquals(1, amount(prizes, i < 3 ? 1011003 : 1011002));
            assertEquals(1, amount(prizes, i < 3 ? 1021003 : 1021002));
            assertEquals(prizes, RULES.rankRewards(i == 0 ? 1 : last[i - 1] + 1));
        }
        assertEquals(RULES.rankRewards(1001), RULES.rankRewards(100001));
        assertThrows(IllegalArgumentException.class, () -> RULES.rankRewards(0));
    }
}
