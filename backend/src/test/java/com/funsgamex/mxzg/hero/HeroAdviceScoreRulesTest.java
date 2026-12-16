/** 锁定英雄推荐旧服取整、分项、职业科技阶梯及长整型边界。 */
package com.funsgamex.mxzg.hero;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.funsgamex.mxzg.guild.GuildTechnologyRules.Progress;
import com.funsgamex.mxzg.hero.HeroAdviceScoreRules.Score;
import com.funsgamex.mxzg.spirit.SpiritRules;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class HeroAdviceScoreRulesTest {
    @Test
    void totalsZeroAndEachIndependentComponentExactlyOnce() {
        assertEquals(new Score(0, 0, 0, 0, 0, 0, 0, 0), Score.of(0, 0, 0, 0, 0, 0, 0));
        for (int i = 0; i < 7; i++) {
            long[] parts = new long[7];
            parts[i] = 10L + i;
            var score = Score.of(parts[0], parts[1], parts[2], parts[3], parts[4], parts[5], parts[6]);
            assertEquals(new Score(parts[i], parts[0], parts[1], parts[2], parts[3], parts[4], parts[5], parts[6]), score);
        }
    }

    @Test
    void usesActualLevelPlusOneAndPromotesBeforeMultiplication() {
        assertEquals(new Score(300, 100, 0, 100, 100, 0, 0, 0),
                HeroAdviceScoreRules.score(1, 1, 0, 100, 0, null, 0));
        var large = HeroAdviceScoreRules.score(Integer.MAX_VALUE, Integer.MAX_VALUE, 0, 0, 0, null, 0);
        assertEquals(107_374_182_400L, large.levelScore());
        assertEquals(214_748_364_700L, large.starScore());
        assertEquals(322_122_547_100L, large.totalScore());
        assertThrows(ArithmeticException.class, () -> Score.of(1, Long.MAX_VALUE, 0, 0, 0, 0, 0));
    }

    @Test
    void roundsEachPieceSeparatelyWithoutPercentagesOrOtherStats() {
        var mapper = new ObjectMapper();
        var weights = new HeroPowerRules(mapper);
        assertEquals(0, HeroAdviceScoreRules.equipment(Map.of(), weights));
        assertEquals(14, HeroAdviceScoreRules.equipment(Map.of(220, 3L, 223, 138L, 224, 1L, 222, 510L), weights));
        var equipment = new HeroEquipmentRules(mapper, weights);
        var weapon = equipment.require(1001017, 1);
        assertEquals(3780, weapon.adviceScore());
        assertEquals(4137, weapon.score());
        assertEquals(25, equipment.require(1002001, 2).adviceScore() + equipment.require(1003001, 3).adviceScore());
        assertEquals(24, HeroAdviceScoreRules.equipment(Map.of(223, 138L + 214L), weights));
    }

    @Test
    void technologyCountsOnlyUnlockedFirstSecondAndFifthNodes() {
        assertEquals(0, HeroAdviceScoreRules.guild(null));
        assertEquals(0, HeroAdviceScoreRules.guild(new Progress(1, 0)));
        long[] first = {0, 1, 7, 7, 7, 26, 26};
        for (int step = 1; step <= 6; step++) {
            assertEquals(first[step], HeroAdviceScoreRules.guild(new Progress(1, step)));
            assertEquals(52 + first[step], HeroAdviceScoreRules.guild(new Progress(3, step)));
        }
    }

    @Test
    void spiritUsesRunesTypeScoreAndNotCombinePoints() {
        var rules = new SpiritRules(new ObjectMapper());
        int[] expected = {1, 5, 25, 125, 625, 3125};
        for (int i = 0; i < expected.length; i++) {
            assertEquals(expected[i], rules.score(2000001 + i));
        }
        assertEquals(new Score(3576, 100, 0, 100, 100, 0, 26, 3250),
                HeroAdviceScoreRules.score(1, 1, 0, 100, 0, new Progress(1, 5),
                        rules.score(2000004) + rules.score(2000006)));
    }
}
