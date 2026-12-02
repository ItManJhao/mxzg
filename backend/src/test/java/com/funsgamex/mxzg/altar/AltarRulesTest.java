/**
 * 使用生效规则验证祭坛公式的计算顺序、成长区间和重生星级。
 */
package com.funsgamex.mxzg.altar;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;

import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class AltarRulesTest {
    private final JsonMapper mapper = JsonMapper.builder().build();
    private final HeroGrowthRules growth = new HeroGrowthRules(mapper);
    private final AltarRules rules = new AltarRules(mapper, growth, mock(RewardGrantService.class));

    /** 25 + 25 的批次先合并再计 VIP 加成，其他资源保持原值。 */
    @Test
    void vipBonusOnlyAppliesToAggregatedSoulShards() {
        var heroes = List.of(hero(10204004, 4, 1, 0), hero(10204004, 4, 1, 0));
        assertEquals(List.of(new Reward(900101, 3000), new Reward(900102, 60), new Reward(900801, 50)),
                rules.sacrificeRefund(heroes, 0));
        assertEquals(List.of(new Reward(900101, 3000), new Reward(900102, 60), new Reward(900801, 55)),
                rules.sacrificeRefund(heroes, 12));
        assertEquals(List.of(new Reward(900101, 3000), new Reward(900102, 60), new Reward(900801, 60)),
                rules.sacrificeRefund(heroes, 13));
    }

    /** 14 星返回原升星附加物与全部已消耗等级、进阶成本。 */
    @Test
    void highStarReturnsAllGrowthAndAdditionalStarItems() {
        var hero = hero(10105010, 14, 21, 1);
        var refund = rules.sacrificeRefund(List.of(hero), 12);
        var levels = growth.costBetween(1, 21);
        var advance = growth.stageRequirement(0);
        assertEquals(List.of(new Reward(900001, levels.gold() + advance.gold()),
                new Reward(900101, 825000 + levels.experience()),
                new Reward(900102, 82500 + 107000 + advance.stone()), new Reward(900801, 45650),
                new Reward(901902, 20), new Reward(901903, 40), new Reward(902054, 10)), refund);
    }

    /** 光系特例按表使用 10 片叶，重生只返成长进阶石与配置碎片。 */
    @Test
    void rebirthUsesExactRecipeAndRejectsHistoricalSixStar() {
        var hero = hero(10205019, 7, 21, 1);
        var recipe = rules.reborn(hero);
        assertEquals(List.of(new Reward(901804, 10)), recipe.cost());
        var levels = growth.costBetween(1, 21);
        var advance = growth.stageRequirement(0);
        assertEquals(List.of(new Reward(900001, levels.gold() + advance.gold()),
                new Reward(900101, levels.experience()), new Reward(900102, 1000 + advance.stone()),
                new Reward(20005000, 50), new Reward(20205019, 100), new Reward(20405000, 400)),
                rules.rebornRefund(hero, recipe));
        assertNull(rules.reborn(hero(10105010, 6, 1, 0)));
        assertNull(rules.reborn(hero(10405021, 7, 1, 0)));
    }

    private static HeroProfile hero(int template, int star, int level, int stage) {
        return new HeroProfile("unit", template, level, star, false, false, stage, null);
    }
}
