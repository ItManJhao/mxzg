/** 对照在线奖励工作簿逐档验证边界、整卡和月卡二领。只使用规则与发奖预检，不依赖角色或数据库。 */
package com.funsgamex.mxzg.onlinereward;

import com.funsgamex.mxzg.hero.HeroGrantService;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.onlinereward.OnlineRewardRules.Tier;
import com.funsgamex.mxzg.reward.RewardGrantService;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OnlineRewardRulesTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final HeroGrantService HEROES = new HeroGrantService(
            null, null, new HeroGrowthRules(MAPPER), null, null, null, null, MAPPER, null);
    private static final RewardGrantService GRANTS = new RewardGrantService(
            null, null, null, null, null, null, null, null, MAPPER, HEROES, null);
    private static final OnlineRewardRules RULES = new OnlineRewardRules(MAPPER, GRANTS);

    /** 每档单独按累计时长判断，恰好相等和少一秒均不可领。 */
    @Test
    void opensEveryTierOnlyOneSecondPastItsCumulativeThreshold() {
        int[] seconds = {60, 120, 180, 490, 800, 1640, 2360, 3560, 5240, 7040, 10640, 14240};
        assertEquals(seconds.length, RULES.tiers().size());
        for (int i = 0; i < seconds.length; i++) {
            Tier tier = RULES.tier(100100 + i * 100);
            assertEquals(tier, RULES.tiers().get(i));
            assertEquals(seconds[i], tier.requiredSeconds());
            assertEquals(seconds[i] - (i == 0 ? 0 : seconds[i - 1]), tier.incrementSeconds());
            assertFalse(tier.unlocked(seconds[i] - 1));
            assertFalse(tier.unlocked(seconds[i]));
            assertTrue(tier.unlocked(seconds[i] + 1));
        }
        assertNull(RULES.tier(100101));
        assertNull(RULES.tier(101300));
    }

    @Test
    void reservesTwoHeroSlotsAndOnlyThreeDiamondBonuses() {
        List<Tier> tiers = RULES.tiers();
        assertEquals(List.of(900002, 900001, 900101, 10104005, 900002, 900001,
                900101, 10404002, 900002, 900001, 900101, 900202), tiers.stream().map(Tier::rewardItemId).toList());
        assertEquals(List.of(50, 50000, 50000, 1, 100, 150000, 150000, 1, 200, 300000, 300000, 10),
                tiers.stream().map(Tier::rewardCount).toList());
        assertEquals(List.of(100400, 100800), tiers.stream().filter(Tier::grantsHero).map(Tier::tierId).toList());
        var bonuses = tiers.stream().filter(Tier::doubleEligible).toList();
        assertEquals(List.of(100100, 100500, 100900), bonuses.stream().map(Tier::tierId).toList());
        assertEquals(350, bonuses.stream().mapToInt(Tier::rewardCount).sum());
    }

    @Test
    void rejectsCorruptedCumulativeSecondsAndCrossTrackRewards() {
        var source = MAPPER.createObjectNode();
        source.set("tiers", MAPPER.valueToTree(RULES.tiers()));
        var first = (ObjectNode) source.get("tiers").get(0);
        first.put("requiredSeconds", 61);
        assertInvalid(source);
        first.put("requiredSeconds", 60).put("doubleEligible", false);
        assertInvalid(source);
        first.put("doubleEligible", true).put("rewardItemId", 900001);
        assertInvalid(source);
    }

    private static void assertInvalid(ObjectNode source) {
        var resource = new ByteArrayResource(MAPPER.writeValueAsBytes(source));
        assertThrows(IllegalStateException.class, () -> new OnlineRewardRules(MAPPER, GRANTS, resource));
    }
}
