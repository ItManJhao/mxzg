/** 首充发行区规则的启动入口。档位与日奖励校验后只读，角色资格和领取进度由首充服务持有。 */
package com.funsgamex.mxzg.commerce.firstrecharge;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.ObjectMapper;

@Component
class FirstRechargeRules {
    private static final int TIER_COUNT = 2;
    private static final int DAY_COUNT = 3;
    private static final int OPEN_LEVEL = 1;
    private static final long MAX_WIRE_INTEGER = 9_007_199_254_740_991L;

    private record Configuration(List<Tier> tiers) {}

    record Tier(int tierId, long requiredRecharge, int minLevel, List<Day> days) {}

    record Day(int day, List<Reward> rewards) {}

    private final List<Tier> tiers;

    /** 发行区可替换金额和奖励资源，档位顺序、开放等级和领取天数由玩法固定。 */
    FirstRechargeRules(ObjectMapper mapper, RewardGrantService grants,
            @Value("${mxzg.commerce.first-recharge.rules-location:classpath:gameplay/first-recharge-rules.json}")
            Resource resource) {
        var configuration = read(mapper, resource);
        if (configuration == null || configuration.tiers() == null || configuration.tiers().size() != TIER_COUNT) {
            throw new IllegalStateException("首充规则必须配置两个档位");
        }
        var validated = new ArrayList<Tier>(TIER_COUNT);
        long previousThreshold = 0;
        for (var tier : configuration.tiers()) {
            int tierId = validated.size() + 1;
            if (tier == null || tier.tierId() != tierId || tier.requiredRecharge() <= previousThreshold
                    || tier.requiredRecharge() > MAX_WIRE_INTEGER || tier.minLevel() != OPEN_LEVEL
                    || tier.days() == null || tier.days().size() != DAY_COUNT) {
                throw new IllegalStateException("首充档位配置无效：" + tierId);
            }
            validated.add(validateRewards(tier, grants));
            previousThreshold = tier.requiredRecharge();
        }
        tiers = List.copyOf(validated);
    }

    List<Tier> tiers() {
        return tiers;
    }

    /** 档位按连续编号排序，未配置的档位由调用方拒绝。 */
    Tier tier(int tierId) {
        return tierId >= 1 && tierId <= tiers.size() ? tiers.get(tierId - 1) : null;
    }

    private static Configuration read(ObjectMapper mapper, Resource resource) {
        try (var input = resource.getInputStream()) {
            return mapper.rebuild().disable(MapperFeature.ALLOW_COERCION_OF_SCALARS).build()
                    .readerFor(Configuration.class)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                    .with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .readValue(input);
        } catch (IOException error) {
            throw new IllegalStateException("首充规则读取失败", error);
        }
    }

    /** 逐日校验奖品，整档一次补领时同物品合计也须能用协议精确交付。 */
    private static Tier validateRewards(Tier tier, RewardGrantService grants) {
        var days = new ArrayList<Day>(DAY_COUNT);
        var totals = new HashMap<Integer, Long>();
        for (var day : tier.days()) {
            int dayNumber = days.size() + 1;
            String dayKey = tier.tierId() + "/" + dayNumber;
            if (day == null || day.day() != dayNumber || day.rewards() == null || day.rewards().isEmpty()) {
                throw new IllegalStateException("首充日奖配置无效：" + dayKey);
            }
            var itemIds = new HashSet<Integer>();
            for (var reward : day.rewards()) {
                if (reward == null || reward.itemId() <= 0 || reward.quantity() <= 0
                        || reward.quantity() > MAX_WIRE_INTEGER || !itemIds.add(reward.itemId())) {
                    throw new IllegalStateException("首充奖励配置无效：" + dayKey);
                }
                long total = totals.merge(reward.itemId(), reward.quantity(), Long::sum);
                if (total > MAX_WIRE_INTEGER) {
                    throw new IllegalStateException("首充档位补领奖励数量超限：" + dayKey + "/" + reward.itemId());
                }
            }
            days.add(new Day(dayNumber, List.copyOf(day.rewards())));
        }
        var combined = totals.entrySet().stream()
                .map(entry -> new Reward(entry.getKey(), entry.getValue())).toList();
        grants.requireSupportedPlan(combined);
        return new Tier(tier.tierId(), tier.requiredRecharge(), tier.minLevel(), List.copyOf(days));
    }
}
