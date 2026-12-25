/**
 * 幻境之塔原表整线预检。直接读取服务端装配的配置并走战斗守军的成长、技能和光环装配链。
 */
package com.funsgamex.mxzg.tower;

import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroPowerRules;
import java.util.HashSet;
import java.util.Set;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

class TowerRulesTest {
    /** 每层按原六人编队计算，不能只校验模板去重后的单个等级。 */
    @Test
    void checksEveryConfiguredEnemyAndOriginalMilestone() {
        var mapper = new ObjectMapper();
        var config = new TowerRules(mapper).config();
        var battles = new HeroLineupBattleService(null, mapper);
        var powers = new HeroPowerRules(mapper);
        var growth = new HeroGrowthRules(mapper);
        var templates = new HashSet<Integer>();
        var rewards = new HashSet<Integer>();
        var ids = new HashSet<Integer>();
        int maximumStar = 0;
        for (var floor : config.floors()) {
            floor.firstRewards().forEach(item -> rewards.add(item.itemId()));
            floor.sweepRewards().forEach(item -> rewards.add(item.itemId()));
            for (var guard : floor.enemies()) {
                assertTrue(ids.add(guard.configId()));
                templates.add(guard.template());
                maximumStar = Math.max(maximumStar, guard.star());
                var stats = growth.stats(guard.template(), guard.star(), guard.level(), growth.npcStage(guard.level()));
                assertTrue(stats.hp() > 0 && stats.atk() > 0 && stats.def() > 0 && stats.spd() > 0);
            }
            // configuredPower 逐个调用 configuredEnemy(true)，连同真实技能预检后再计算队伍战力。
            assertTrue(battles.configuredPower(floor.enemies(), powers) > 0, "第 " + floor.floor() + " 层");
        }
        assertEquals(1300, config.floors().size());
        assertEquals(7800, ids.size());
        assertEquals(60, templates.size());
        assertEquals(11, maximumStar);
        assertEquals(Set.of(900001, 900101, 900102, 908001), rewards);
        var skipped = Set.of(300, 330, 390, 450, 510, 570, 630, 690, 750, 810, 870, 930);
        assertEquals(IntStream.rangeClosed(1, 130).map(i -> i * 10).filter(i -> !skipped.contains(i)).boxed().toList(),
                config.milestones().stream().map(TowerRules.Milestone::floor).toList());
        System.out.printf("[TOWER-V130] floors=%d guards=%d templates=%d maxStar=%d milestones=%d%n",
                config.floors().size(), ids.size(), templates.size(), maximumStar, config.milestones().size());
    }
}
