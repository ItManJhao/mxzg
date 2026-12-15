/**
 * 留存服务读取的七登、自然月签到和双轨积天规则。启动时预检全部奖励，角色进度与开服年月判定归服务层。
 */
package com.funsgamex.mxzg.commerce.retention;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;

@Component
public final class RetentionRules {
    private static final String RULES_PATH = "gameplay/commerce-retention-rules.json";

    private record Tier(int day, List<Reward> rewards) {
        private Tier {
            rewards = List.copyOf(rewards);
        }
    }

    private record SignDay(int day, List<Reward> regular, List<Reward> opening) {
        private SignDay {
            regular = List.copyOf(regular);
            opening = List.copyOf(opening);
        }
    }

    private record SignMonth(int month, List<SignDay> days) {}

    private record Configuration(String version, String currency, Map<String, Integer> unlockLevels,
                                 Map<String, Long> thresholdMinor, List<Tier> sevenDayLogin,
                                 List<Tier> rechargeDaysLow, List<Tier> rechargeDaysHigh,
                                 List<SignMonth> monthlySignIn) {}

    private final Configuration config;

    /** 全量校验发布的档位和发奖能力，任何月份或奖轨有误均阻止服务启动。 */
    @Autowired
    public RetentionRules(ObjectMapper mapper, RewardGrantService grants) {
        this(mapper, grants, new ClassPathResource(RULES_PATH));
    }

    RetentionRules(ObjectMapper mapper, RewardGrantService grants, Resource resource) {
        try (var input = resource.getInputStream()) {
            config = mapper.readerFor(Configuration.class)
                    .without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readValue(input);
        } catch (IOException failure) {
            throw new IllegalStateException("无法读取留存活动规则", failure);
        }
        require(config != null && config.version() != null && config.version().matches("v114-[0-9a-f]{16}"), "版本");
        require(Map.of("SEVEN_DAY_LOGIN", 7, "MONTHLY_SIGN_IN", 6, "RECHARGE_DAYS_LOW", 6, "RECHARGE_DAYS_HIGH", 13)
                .equals(config.unlockLevels()), "领取等级");
        require("CNY".equals(config.currency())
                && Map.of("RECHARGE_DAYS_LOW", 99L, "RECHARGE_DAYS_HIGH", 1499L).equals(config.thresholdMinor()),
                "积天门槛须为人民币分");
        validateTiers(grants, config.sevenDayLogin(), 7, "七登");
        validateTiers(grants, config.rechargeDaysLow(), 15, "低档积天");
        validateTiers(grants, config.rechargeDaysHigh(), 15, "高档积天");
        validateCalendar(grants);
    }

    public String version() {
        return config.version();
    }

    /** 领取等级按模块单独判定，不影响登录或实付进度的累计。 */
    public int level(String kind) {
        Integer level = config.unlockLevels().get(kind);
        if (level == null) {
            throw new IllegalArgumentException("未知留存活动：" + kind);
        }
        return level;
    }

    /** 返回每个达标日所需的人民币分，七登和签到没有积天金额门槛。 */
    public long threshold(String kind) {
        return config.thresholdMinor().getOrDefault(kind, 0L);
    }

    /** 档位从 1 起。签到按月内累计档位取奖，开服同年同月使用 E 列，当日二签沿用首签档。 */
    public List<Reward> rewards(String kind, int tier, YearMonth month, boolean openingMonth) {
        return switch (kind) {
            case "SEVEN_DAY_LOGIN" -> config.sevenDayLogin().get(tier - 1).rewards();
            case "RECHARGE_DAYS_LOW" -> config.rechargeDaysLow().get(tier - 1).rewards();
            case "RECHARGE_DAYS_HIGH" -> config.rechargeDaysHigh().get(tier - 1).rewards();
            case "MONTHLY_SIGN_IN" -> {
                SignDay day = config.monthlySignIn().get(month.getMonthValue() - 1).days().get(tier - 1);
                yield openingMonth ? day.opening() : day.regular();
            }
            default -> throw new IllegalArgumentException("未知留存活动：" + kind);
        };
    }

    private static void validateTiers(RewardGrantService grants, List<Tier> tiers, int size, String label) {
        require(tiers.size() == size, label + "档位数");
        for (int index = 0; index < size; index++) {
            Tier tier = tiers.get(index);
            require(tier.day() == index + 1, label + "档位 " + (index + 1));
            validatePlan(grants, tier.rewards(), label + "第 " + tier.day() + " 天");
        }
    }

    /** 源表每月均为 31 格，包括短月不可领取的尾档和两列相同的奖励。 */
    private void validateCalendar(RewardGrantService grants) {
        require(config.monthlySignIn().size() == 12, "签到月份数");
        for (int month = 1; month <= 12; month++) {
            SignMonth calendar = config.monthlySignIn().get(month - 1);
            require(calendar.month() == month && calendar.days().size() == 31, month + " 月签到档位数");
            for (int index = 0; index < 31; index++) {
                SignDay day = calendar.days().get(index);
                String label = month + " 月签到第 " + (index + 1) + " 档";
                require(day.day() == index + 1, label);
                validatePlan(grants, day.regular(), label + "常规月");
                validatePlan(grants, day.opening(), label + "开服月");
            }
        }
    }

    /** 物品准入和组合数量上限分别检查，不访问角色或实际发奖。 */
    private static void validatePlan(RewardGrantService grants, List<Reward> plan, String label) {
        var items = plan.stream().map(Reward::itemId).toList();
        require(!items.isEmpty() && Set.copyOf(items).size() == items.size(), label + "奖励为空或重复");
        try {
            grants.requireSupported(items);
            grants.requireSupportedPlan(plan);
        } catch (RuntimeException failure) {
            throw new IllegalStateException("留存活动奖励无效：" + label, failure);
        }
    }

    private static void require(boolean valid, String description) {
        if (!valid) {
            throw new IllegalStateException("留存活动规则无效：" + description);
        }
    }
}
