/** 在线奖励静态规则。启动时核对累计秒数与发奖能力，在线时长和两轨领取资格由服务层裁定。 */
package com.funsgamex.mxzg.onlinereward;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;

@Component
public final class OnlineRewardRules {
    private record Configuration(List<Tier> tiers) {}

    public record Tier(int tierId, int incrementSeconds, int requiredSeconds, int rewardItemId,
                       int rewardCount, boolean doubleEligible) {
        /** 保留旧服严格大于，达到阈值的下一秒才开放。 */
        public boolean unlocked(long seconds) {
            return seconds > requiredSeconds;
        }

        /** 两张四星整卡需要预留名册容量。 */
        public boolean grantsHero() {
            return rewardItemId == 10104005 || rewardItemId == 10404002;
        }
    }

    private final List<Tier> tiers;

    @Autowired
    public OnlineRewardRules(ObjectMapper mapper, RewardGrantService grants) {
        this(mapper, grants, new ClassPathResource("gameplay/online-reward-rules.json"));
    }

    OnlineRewardRules(ObjectMapper mapper, RewardGrantService grants, Resource source) {
        try (var input = source.getInputStream()) {
            Configuration config = mapper.readerFor(Configuration.class)
                    .without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, DeserializationFeature.FAIL_ON_TRAILING_TOKENS,
                            DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES)
                    .readValue(input);
            tiers = List.copyOf(config.tiers());
        } catch (IOException failure) {
            throw new IllegalStateException("无法读取在线奖励规则", failure);
        }
        validate(grants);
    }

    public List<Tier> tiers() {
        return tiers;
    }

    /** 仅按精确档位 ID 匹配，未知 ID 交由服务层拒绝。 */
    public Tier tier(int id) {
        return tiers.stream().filter(tier -> tier.tierId() == id).findFirst().orElse(null);
    }

    /** 末档补信只允许合并钻石，英雄整卡与普通堆叠物不能互换。 */
    private void validate(RewardGrantService grants) {
        if (tiers.size() != 12) {
            throw new IllegalStateException("在线奖励应为 12 档");
        }
        int seconds = 0;
        for (int i = 0; i < tiers.size(); i++) {
            Tier tier = tiers.get(i);
            int id = 100100 + 100 * i;
            int item = switch (id) {
                case 100100, 100500, 100900 -> 900002;
                case 100200, 100600, 101000 -> 900001;
                case 100300, 100700, 101100 -> 900101;
                case 100400 -> 10104005;
                case 100800 -> 10404002;
                default -> 900202;
            };
            seconds = Math.addExact(seconds, tier.incrementSeconds());
            if (tier.tierId() != id || tier.incrementSeconds() <= 0 || tier.requiredSeconds() != seconds
                    || tier.rewardItemId() != item || tier.doubleEligible() != (item == 900002)
                    || tier.rewardCount() <= 0 || tier.grantsHero() && tier.rewardCount() != 1) {
                throw new IllegalStateException("在线奖励档位配置无效：" + id);
            }
            grants.requireSupportedPlan(List.of(new Reward(item, tier.rewardCount())));
        }
    }
}
