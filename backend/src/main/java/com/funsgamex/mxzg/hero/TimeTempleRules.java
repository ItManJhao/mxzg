/** 时光神殿静态规则。加载同源英雄表，预览和结算共用唯一的回退清单计算。 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.hero.TimeTempleRepository.Candidate;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
final class TimeTempleRules {
    static final int WATCH = 901807;
    static final int MAX_MATERIALS = 11;
    private record Template(int templateId, int element, int fragmentId) {}
    private record Switch(int element, int star, int watchCost, int count, List<Integer> targets) {}
    private record Rollback(int element, int star, int evolutionLevel, int watchCost, long fragments,
                            List<Reward> rewards) {}
    private record StarCost(int star, long stones) {}
    private record Config(int minimumLevel, int worldLevel, List<Template> templates, List<Switch> switches,
                          List<Rollback> rollbacks, List<StarCost> starCosts) {}
    private record Key(int element, int star, int evolution) {}
    record Plan(int templateId, int star, int level, int watchCost, List<Reward> rewards) {}

    private final Map<Integer, Template> templates = new HashMap<>();
    private final Map<Key, Switch> switches = new HashMap<>();
    private final Map<Key, Rollback> rollbacks = new HashMap<>();
    private final Map<Integer, Long> stones = new HashMap<>();
    private final int minimumLevel;
    private final int worldLevel;
    private final HeroGrowthRules growth;
    private final HeroEvolutionRules evolutions;

    /** 启动时核对 V131 模板、实际可达星级、元素和奖励发放能力，缺行或重复均不开放。 */
    TimeTempleRules(ObjectMapper mapper, HeroGrowthRules growth, HeroEvolutionRules evolutions,
                    HeroStarRules stars, HeroBattleElementRules elements, RewardGrantService grants) {
        this.growth = growth;
        this.evolutions = evolutions;
        try (var input = getClass().getResourceAsStream("/gameplay/time-temple-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("缺少时光神殿配置");
            }
            var config = mapper.readValue(input, Config.class);
            minimumLevel = config.minimumLevel();
            worldLevel = config.worldLevel();
            require(minimumLevel == 32 && worldLevel == 1);
            for (var row : config.templates()) {
                require(HeroAwakenRules.supports(row.templateId()) && row.element() == elements.element(row.templateId())
                        && templates.put(row.templateId(), row) == null);
                for (int star = 10; star <= 13; star++) {
                    require(stars.find(row.templateId(), star - 1) != null);
                }
            }
            grants.requireSupported(templates.values().stream().map(Template::fragmentId).toList());
            for (var row : config.switches()) {
                require(row.count() > 0 && row.count() <= MAX_MATERIALS && row.watchCost() > 0
                        && row.targets().equals(row.element() <= 3 ? List.of(1, 2, 3) : List.of(4, 5))
                        && switches.put(new Key(row.element(), row.star(), 0), row) == null);
            }
            for (var row : config.rollbacks()) {
                require(row.fragments() > 0 && row.watchCost() > 0
                        && rollbacks.put(new Key(row.element(), row.star(), row.evolutionLevel()), row) == null);
                grants.requireSupportedPlan(row.rewards());
            }
            for (var row : config.starCosts()) {
                require(row.star() >= 9 && row.star() <= 11 && row.stones() > 0
                        && stones.put(row.star(), row.stones()) == null);
            }
            require(templates.size() == 58 && switches.size() == 20 && rollbacks.size() == 60 && stones.size() == 3);
            for (int element = 1; element <= 5; element++) {
                for (int star = 10; star <= 13; star++) {
                    require(switches.containsKey(new Key(element, star, 0)));
                    for (int evolution = 0; star <= 12 && evolution <= 3; evolution++) {
                        require(rollbacks.containsKey(new Key(element, star, evolution)));
                    }
                }
            }
        } catch (IOException error) {
            throw new IllegalStateException("读取时光神殿配置失败", error);
        }
    }

    private static void require(boolean valid) {
        if (!valid) {
            throw new IllegalStateException("时光神殿配置与英雄表不一致");
        }
    }

    boolean open(int level, int world) {
        return level >= minimumLevel && world >= worldLevel;
    }

    /** 空串表示可选。手锁和玩法占用分开提示，进化回退还须能解析原有进化分支。 */
    String blocked(Candidate hero, boolean rollback, boolean occupied) {
        if (hero.star() < 10 || hero.star() > (rollback ? 12 : 13)) {
            return "TIME_TEMPLE_STAR";
        }
        if (!templates.containsKey(hero.templateId())) {
            return "TIME_TEMPLE_TEMPLATE";
        }
        if (hero.awakened()) {
            return "TIME_TEMPLE_AWAKEN";
        }
        if (hero.evolutionLevel() != 0 || hero.evolutionType() != 0) {
            if (!rollback || hero.evolutionLevel() > 3) {
                return "TIME_TEMPLE_EVOLVED";
            }
            try {
                evolutions.resolve(hero.templateId(), hero.evolutionType(), hero.evolutionLevel());
            } catch (IllegalArgumentException invalid) {
                return "TIME_TEMPLE_EVOLVED";
            }
        }
        if (hero.locked()) {
            return "TIME_TEMPLE_HERO_LOCKED";
        }
        return occupied ? "TIME_TEMPLE_OCCUPIED" : "";
    }

    /** 只允许从未培养的正式五星。归属由角色过滤保证，锁定与占用另行复核。 */
    boolean pure(Candidate hero) {
        return hero.star() == 5 && hero.level() == 1 && hero.stage() == 0 && templates.containsKey(hero.templateId())
                && hero.evolutionType() == 0 && hero.evolutionLevel() == 0 && !hero.awakened() && !hero.invested();
    }

    /** 使用当前星级的元素组和材料数，确认目标模板也能按原等级和等阶构造属性。 */
    Plan exchange(Candidate source, int targetId, int count) {
        var target = templates.get(targetId);
        var row = switches.get(new Key(templates.get(source.templateId()).element(), source.star(), 0));
        if (target == null || targetId == source.templateId() || !row.targets().contains(target.element())) {
            throw rejected("TIME_TEMPLE_TEMPLATE");
        }
        if (row.count() != count) {
            throw rejected("TIME_TEMPLE_MATERIAL");
        }
        growth.stats(targetId, source.star(), source.level(), source.stage());
        return new Plan(targetId, source.star(), source.level(), row.watchCost(), List.of());
    }

    /** 只返高于九星上限的升级投入。进阶保留，升星只退 upstar_cost，不重复合并 need_item。 */
    Plan rollback(Candidate source) {
        var template = templates.get(source.templateId());
        var row = rollbacks.get(new Key(template.element(), source.star(), source.evolutionLevel()));
        var amounts = new TreeMap<Integer, Long>();
        amounts.put(template.fragmentId(), row.fragments());
        for (var reward : row.rewards()) {
            amounts.merge(reward.itemId(), reward.quantity(), Math::addExact);
        }
        int level = Math.min(200, source.level());
        if (source.level() > level) {
            var cost = growth.costBetween(level, source.level());
            amounts.merge(900001, cost.gold(), Math::addExact);
            amounts.merge(900101, cost.experience(), Math::addExact);
        }
        for (int star = 9; star < source.star(); star++) {
            amounts.merge(900102, stones.get(star), Math::addExact);
        }
        var rewards = amounts.entrySet().stream().map(e -> new Reward(e.getKey(), e.getValue())).toList();
        return new Plan(source.templateId(), 9, level, row.watchCost(), rewards);
    }
}
