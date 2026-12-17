/**
 * 高级召唤祈愿的三系抽选规则。启动时核对每条碎片的真实发奖与合成配方，
 * 保留同一碎片的多个权重区间，预览层合并不改变服务端抽选顺序。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.reward.RewardGrantService;
import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import java.util.random.RandomGenerator;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public final class HeroPrayerRules {
    public static final int FRAGMENTS = 50;

    private record Rules(int cost, int durationDays, List<Pool> pools) {}
    private record Entry(int itemId, int quantity, Integer weight) {}
    private record Pool(int element, int groupId, int totalWeight, List<Entry> entries) {}

    private final Rules rules;

    /** 校验完整权重分母，含零权重行在内的每种碎片必须能在一级合成对应的初始五星英雄。 */
    public HeroPrayerRules(ObjectMapper mapper, HeroFragmentRules fragments, RewardGrantService grants,
            HeroGrantService heroes, HeroBattleElementRules elements) {
        try (var input = HeroPrayerRules.class.getResourceAsStream("/gameplay/hero-prayer-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("召唤祈愿配置缺失");
            }
            rules = mapper.readValue(input, Rules.class);
        } catch (IOException error) {
            throw new IllegalStateException("无法读取召唤祈愿配置", error);
        }
        int[] totals = {355, 321, 375};
        if (cost() != 30 || durationDays() != 30 || rules.pools().size() != totals.length) {
            throw new IllegalStateException("召唤祈愿消耗、期限或奖组数有误");
        }
        var items = new HashSet<Integer>();
        int count = 0;
        for (int i = 0; i < totals.length; i++) {
            Pool pool = rules.pools().get(i);
            int total = 0;
            for (Entry entry : pool.entries()) {
                int item = entry.itemId();
                var recipe = fragments.recipe(item);
                if (entry.weight() == null || entry.weight() < 0 || entry.quantity() != FRAGMENTS
                        || recipe == null || recipe.costPerHero() != FRAGMENTS
                        || recipe.requiredLevel() > 1 || recipe.candidates().size() != 1) {
                    throw new IllegalStateException("召唤祈愿碎片或权重无效：" + item);
                }
                int template = recipe.candidates().getFirst().templateId();
                if (heroes.initialStar(template) != 5 || elements.element(template) != pool.element()) {
                    throw new IllegalStateException("召唤祈愿英雄星级或属性不符：" + item);
                }
                items.add(item);
                count++;
                total = Math.addExact(total, entry.weight());
            }
            if (pool.element() != i + 1 || pool.groupId() != 1051 + i
                    || total != totals[i] || pool.totalWeight() != total) {
                throw new IllegalStateException("召唤祈愿奖组或分母错误：" + pool.groupId());
            }
        }
        if (count != 26 || items.size() != 25) {
            throw new IllegalStateException("召唤祈愿奖组条目不完整");
        }
        grants.requireSupportedPlan(items.stream().map(id -> new RewardGrantService.Reward(id, FRAGMENTS)).toList());
    }

    public int cost() {
        return rules.cost();
    }

    public int durationDays() {
        return rules.durationDays();
    }

    /** 在扣点成功后调用，单次只抽一个整数落点。 */
    public int draw(int element) {
        return draw(element, ThreadLocalRandom.current());
    }

    /** 半开区间 [0, totalWeight)，权重为零的碎片没有可命中区间。 */
    int draw(int element, RandomGenerator random) {
        if (element < 1 || element > rules.pools().size()) {
            throw new IllegalArgumentException("无效祈愿属性：" + element);
        }
        Pool pool = rules.pools().get(element - 1);
        int ticket = random.nextInt(pool.totalWeight());
        for (Entry entry : pool.entries()) {
            if (ticket < entry.weight()) {
                return entry.itemId();
            }
            ticket -= entry.weight();
        }
        throw new IllegalStateException("召唤祈愿权重区间不完整");
    }
}
