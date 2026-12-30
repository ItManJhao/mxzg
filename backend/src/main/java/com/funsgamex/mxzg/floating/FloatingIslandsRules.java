/** 浮空岛单服规则。启动期核实守军、排期及发奖范围，挑战和结算共用只读数据。 */
package com.funsgamex.mxzg.floating;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.ObjectMapper;

@Component
public final class FloatingIslandsRules {
    record Boss(int position, int templateId, int level, int star, long hpRate, int attackRate,
                long maxHp, List<Integer> skillIds, List<Integer> anecdotes) {}

    private record Rank(int first, int last, boolean payable, List<Reward> rewards) {}

    private record Damage(long minimum, List<Reward> rewards) {}

    private record Config(int requiredRoleLevel, int requiredWorldLevel, int shopLevel, int roundLimit,
                          String map, List<Integer> eventDays, int startHour, int endHour, Boss boss,
                          int freeAttempts, List<Integer> buyPrices, List<Reward> challengeRewards,
                          List<Rank> rankPrizes, List<Damage> damagePrizes) {}

    private final Config config;

    /** 启动时拒绝缺字段、未知字段和类型强转，避免读错奖励或倍率后仍允许交易。 */
    public FloatingIslandsRules(ObjectMapper mapper, @Value("classpath:gameplay/floating-islands-rules.json") Resource source) {
        try (var input = source.getInputStream()) {
            config = mapper.rebuild().disable(MapperFeature.ALLOW_COERCION_OF_SCALARS).build()
                    .readerFor(Config.class).without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .with(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES,
                            DeserializationFeature.FAIL_ON_NULL_CREATOR_PROPERTIES,
                            DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES,
                            DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES,
                            DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readValue(input);
        } catch (IOException | JacksonException error) {
            throw new IllegalStateException("无法读取浮空岛规则", error);
        }
        validate();
    }

    public int requiredRoleLevel() { return config.requiredRoleLevel(); }

    public int requiredWorldLevel() { return config.requiredWorldLevel(); }

    public int roundLimit() { return config.roundLimit(); }

    public int freeAttempts() { return config.freeAttempts(); }

    public int maxBuyCount() { return config.buyPrices().size(); }

    public LocalTime startTime() { return LocalTime.of(config.startHour(), 0); }

    public LocalTime endTime() { return LocalTime.of(config.endHour(), 0); }

    Boss boss() { return config.boss(); }

    /** 传入上海自然日，周一编号 1。 */
    public boolean isEventDay(LocalDate date) {
        return config.eventDays().contains(date.getDayOfWeek().getValue());
    }

    /** 本场购买序号从 1 开始，不能复用旧的 system 上限 3。 */
    public int buyPrice(int number) {
        if (number < 1 || number > maxBuyCount()) {
            throw new IllegalArgumentException("浮空岛购买序号越界");
        }
        return config.buyPrices().get(number - 1);
    }

    /** 每次有效挑战均发，不区分胜负。 */
    public List<Reward> challengeRewards() {
        return List.copyOf(config.challengeRewards());
    }

    /** 501 名及更低两档在原表有展示，单服结算不派发。 */
    public List<Reward> rankRewards(int rank) {
        for (var prize : config.rankPrizes()) {
            if (prize.payable() && rank >= prize.first() && rank <= prize.last()) {
                return List.copyOf(prize.rewards());
            }
        }
        return List.of();
    }

    /** 邮件模板按达标档位显示门槛，未达标返回零。 */
    public long damageThreshold(long totalDamage) {
        var prize = tier(totalDamage);
        return prize == null ? 0 : prize.minimum();
    }

    /** 本服只发最高达标档，不累加低档奖励。 */
    public List<Reward> damageRewards(long totalDamage) {
        var prize = tier(totalDamage);
        return prize == null ? List.of() : List.copyOf(prize.rewards());
    }

    private Damage tier(long totalDamage) {
        for (var prize : config.damagePrizes().reversed()) {
            if (totalDamage >= prize.minimum()) {
                return prize;
            }
        }
        return null;
    }

    /** 目录若与同源结构或单服边界不符，在启动时停止而不是发放部分奖励。 */
    private void validate() {
        require(requiredRoleLevel() == 85 && requiredWorldLevel() == 1 && config.shopLevel() == 80
                && config.eventDays().equals(List.of(2, 4, 6)) && config.startHour() == 10 && config.endHour() == 22
                && roundLimit() == 15 && "map55".equals(config.map()), "门槛、排期或战场");
        var boss = boss();
        require(boss.position() == 6 && boss.templateId() == 10701001 && boss.level() == 250 && boss.star() == 12
                && boss.hpRate() == 990_000_000_000L && boss.attackRate() == 12_000
                && boss.maxHp() == 43_718_499_000_000L
                && boss.skillIds().equals(List.of(107010010, 107010011, 107010012, 107010013, 107010014))
                && boss.anecdotes().size() == 6, "首领");
        require(freeAttempts() == 3 && maxBuyCount() == 10
                && challengeRewards().equals(List.of(new Reward(902034, 500))), "挑战");
        for (int n = 1; n <= maxBuyCount(); n++) {
            require(buyPrice(n) == (n <= 5 ? 100 : 200), "购买档位");
        }
        require(config.rankPrizes().size() == 12 && config.damagePrizes().size() == 12, "奖励档数");
        int next = 1;
        for (var row : config.rankPrizes()) {
            require(row.first() == next && row.last() >= next && row.payable() == (row.last() <= 500)
                    && (row.payable() || row.first() > 500), "排名边界");
            validateReward(row.rewards(), 900002);
            next = Math.incrementExact(row.last());
        }
        require(next == 1_000_000, "展示档");
        for (int n = 1; n <= config.damagePrizes().size(); n++) {
            var row = config.damagePrizes().get(n - 1);
            require(row.minimum() == (n == 12 ? 14 : n) * 5_000_000_000L, "总伤门槛");
            validateReward(row.rewards(), 900001);
        }
    }

    private static void validateReward(List<Reward> rewards, int currency) {
        require(rewards.size() == 2 && rewards.getFirst().itemId() == 902034
                && rewards.getLast().itemId() == currency && rewards.stream().allMatch(r -> r.quantity() > 0), "奖励");
    }

    private static void require(boolean valid, String reason) {
        if (!valid) {
            throw new IllegalStateException("浮空岛规则异常：" + reason);
        }
    }
}
