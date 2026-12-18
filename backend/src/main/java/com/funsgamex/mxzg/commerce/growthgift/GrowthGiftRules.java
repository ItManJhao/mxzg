/** 成长礼包 101 规则。购买与至尊月卡日奖共用累计充值分档，零档仅参与日奖。 */
package com.funsgamex.mxzg.commerce.growthgift;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.LinkedHashSet;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.ObjectMapper;

@Component
public final class GrowthGiftRules {
    private static final long[] NEED = {0, 99, 499, 1500, 3000, 5000, 7800, 11000, 15000, 25000,
            30000, 45000, 78000, 110000, 150000, 250000, 500000, 780000, 1150000, 1500000};
    private static final long[] COST = {0, 238, 588, 888, 1588, 2088, 2288, 3188, 3888, 4188,
            4688, 5388, 6888, 8888, 12880, 15880, 18880, 20880, 22880, 23880};

    /** 两个门槛单位均为 CNY 分，packCost 单位为钻石。 */
    public record Tier(int tierId, long needRecharge, long showNeedRecharge, long packCost,
                       List<Reward> gemPack, List<Reward> dailyRewards) {
        public Tier {
            gemPack = List.copyOf(gemPack);
            dailyRewards = List.copyOf(dailyRewards);
        }
    }

    private record Configuration(List<Tier> tiers) {}

    private final List<Tier> tiers;

    /** 启动时核对 43A 数值，分别检查全部物品的发放能力与各单组合数量上限。 */
    public GrowthGiftRules(ObjectMapper mapper, RewardGrantService grants,
            @Value("classpath:gameplay/growth-gift-rules.json") Resource source) {
        tiers = read(mapper, source);
        var ids = new LinkedHashSet<Integer>();
        for (int i = 0; i < tiers.size(); i++) {
            var tier = tiers.get(i);
            long visibleAt = i < 15 ? 0 : i < 17 ? 150000 : 500000;
            if (tier.tierId() != i || tier.needRecharge() != NEED[i] || tier.showNeedRecharge() != visibleAt
                    || tier.packCost() != COST[i] || tier.gemPack().isEmpty() != (i == 0)
                    || tier.dailyRewards().isEmpty()) {
                throw new IllegalStateException("成长礼包门槛、价格或奖励不符，档位 " + i);
            }
            tier.gemPack().forEach(item -> ids.add(item.itemId()));
            tier.dailyRewards().forEach(item -> ids.add(item.itemId()));
        }
        if (!tiers.getFirst().dailyRewards().equals(List.of(new Reward(900002, 20), new Reward(900701, 1)))) {
            throw new IllegalStateException("成长礼包零档每日额外奖不符");
        }
        grants.requireSupported(ids);
        for (var tier : tiers) {
            if (tier.tierId() > 0) {
                grants.requireSupportedPlan(tier.gemPack());
            }
            grants.requireSupportedPlan(tier.dailyRewards());
        }
    }

    /** 查询单档定义，越界无此档。 */
    public Tier tier(int tierId) {
        return tierId >= 0 && tierId < tiers.size() ? tiers.get(tierId) : null;
    }

    /** 返回当前累充已达到的最高档，首次充值前可领零档日奖。 */
    public Tier current(long totalRecharge) {
        for (int i = tiers.size() - 1; i > 0; i--) {
            if (totalRecharge >= tiers.get(i).needRecharge()) {
                return tiers.get(i);
            }
        }
        return tiers.getFirst();
    }

    /** 缺失零值与明确配置为零意义不同，禁用缺字段默认值和数值强转。 */
    private static List<Tier> read(ObjectMapper mapper, Resource source) {
        try (var input = source.getInputStream()) {
            Configuration config = mapper.rebuild().disable(MapperFeature.ALLOW_COERCION_OF_SCALARS).build()
                    .readerFor(Configuration.class)
                    .without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .with(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES,
                            DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES,
                            DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES,
                            DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readValue(input);
            if (config == null || config.tiers() == null || config.tiers().size() != NEED.length) {
                throw new IllegalStateException("成长礼包需要 0–19 共 20 档");
            }
            return List.copyOf(config.tiers());
        } catch (IOException error) {
            throw new IllegalStateException("无法读取成长礼包规则", error);
        }
    }
}
