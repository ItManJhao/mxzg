/** 基金发行配置，启动时检查等级档、逐日奖励及 V99 补信模板。 */
package com.funsgamex.mxzg.commerce.fund;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.ObjectMapper;

@Component
class FundRules {
    static final String GROWTH = "growth_fund";
    static final String MONTH_STANDARD = "month_fund_21";
    static final String MONTH_ADVANCED = "month_fund_22";
    static final int GROWTH_LEVEL = 6;
    static final int MONTH_LEVEL = 10;
    static final int MONTH_DAYS = 30;
    static final int DIAMOND_ID = 900002;
    static final long WINDOW_MS = 345_600_000L;
    static final long COOLDOWN_MS = 259_200_000L;
    private static final int GROWTH_TIERS = 18;

    record GrowthTier(int tierId, int level, List<Reward> rewards) {}

    record Day(int day, List<Reward> rewards) {}

    record MonthProduct(String productId, int titleLangId, int contentLangId, List<Day> days) {}

    private record Configuration(List<GrowthTier> growthTiers, List<MonthProduct> monthProducts) {}

    private final List<GrowthTier> growthTiers;
    private final Map<String, MonthProduct> monthProducts;
    private final Map<Integer, String> mailText;

    /** 奖励包检查通过后以固定消费顺序提供给领域，缺失或非法模板会拒绝启动。 */
    FundRules(ObjectMapper mapper, RewardGrantService grants,
              @Value("${mxzg.commerce.fund.rules-location:classpath:gameplay/fund-rules.json}") Resource resource) {
        var config = read(mapper, resource);
        growthTiers = validateGrowth(config.growthTiers(), grants);
        monthProducts = validateMonth(config.monthProducts(), grants);
        mailText = readTemplates(mapper, monthProducts.values().stream().toList());
    }

    List<GrowthTier> growthTiers() {
        return growthTiers;
    }

    GrowthTier growthTier(int tierId) {
        return tierId > 0 && tierId <= growthTiers.size() ? growthTiers.get(tierId - 1) : null;
    }

    List<MonthProduct> monthProducts() {
        return List.of(monthProducts.get(MONTH_STANDARD), monthProducts.get(MONTH_ADVANCED));
    }

    MonthProduct monthProduct(String productId) {
        return productId == null ? null : monthProducts.get(productId);
    }

    String mailText(int key) {
        return mailText.get(key);
    }

    /** 合并同物品的连续日档，保留首次出现顺序。fromDay 和 throughDay 均包含在计划内。 */
    static List<Reward> monthRewards(MonthProduct product, int fromDay, int throughDay) {
        var totals = new LinkedHashMap<Integer, Long>();
        for (var day : product.days().subList(fromDay, throughDay + 1)) {
            day.rewards().forEach(reward -> totals.merge(reward.itemId(), reward.quantity(), Math::addExact));
        }
        return totals.entrySet().stream().map(entry -> new Reward(entry.getKey(), entry.getValue())).toList();
    }

    private static List<GrowthTier> validateGrowth(List<GrowthTier> tiers, RewardGrantService grants) {
        if (tiers == null || tiers.size() != GROWTH_TIERS) {
            throw new IllegalStateException("成长基金必须配置 18 个等级档");
        }
        int level = GROWTH_LEVEL;
        for (int index = 0; index < tiers.size(); index++) {
            var tier = tiers.get(index);
            if (tier == null || tier.tierId() != index + 1 || tier.level() <= level
                    || tier.rewards() == null || tier.rewards().size() != 1
                    || tier.rewards().getFirst().itemId() != DIAMOND_ID) {
                throw new IllegalStateException("成长基金等级或奖励无效，档位=" + (index + 1));
            }
            grants.requireSupportedPlan(tier.rewards());
            level = tier.level();
        }
        return tiers.stream().map(tier -> new GrowthTier(tier.tierId(), tier.level(), List.copyOf(tier.rewards()))).toList();
    }

    private static Map<String, MonthProduct> validateMonth(List<MonthProduct> products, RewardGrantService grants) {
        if (products == null || products.size() != 2) {
            throw new IllegalStateException("月度基金必须配置普通与高级两档");
        }
        var result = new HashMap<String, MonthProduct>();
        for (var product : products) {
            if (product == null || !List.of(MONTH_STANDARD, MONTH_ADVANCED).contains(product.productId())
                    || result.containsKey(product.productId()) || product.days() == null
                    || product.days().size() != MONTH_DAYS + 1
                    || product.titleLangId() == product.contentLangId()) {
                throw new IllegalStateException("月度基金档位、天数或模板无效：" + product);
            }
            for (int index = 0; index <= MONTH_DAYS; index++) {
                var day = product.days().get(index);
                if (day == null || day.day() != index || day.rewards() == null || day.rewards().isEmpty()) {
                    throw new IllegalStateException("月度基金日档无效：" + product.productId() + "，天=" + index);
                }
                grants.requireSupportedPlan(day.rewards());
            }
            var d0 = product.days().getFirst().rewards();
            if (d0.size() != 1 || d0.getFirst().itemId() != DIAMOND_ID) {
                throw new IllegalStateException("月度基金 D0 必须是首发钻石");
            }
            grants.requireSupportedPlan(monthRewards(product, 1, MONTH_DAYS));
            var days = product.days().stream().map(day -> new Day(day.day(), List.copyOf(day.rewards()))).toList();
            result.put(product.productId(), new MonthProduct(product.productId(), product.titleLangId(),
                    product.contentLangId(), days));
        }
        return Map.copyOf(result);
    }

    private static Configuration read(ObjectMapper mapper, Resource resource) {
        try (var input = resource.getInputStream()) {
            return mapper.rebuild().disable(MapperFeature.ALLOW_COERCION_OF_SCALARS).build()
                    .readerFor(Configuration.class)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .without(DeserializationFeature.ACCEPT_FLOAT_AS_INT).readValue(input);
        } catch (IOException error) {
            throw new IllegalStateException("基金规则读取失败", error);
        }
    }

    /** V99 客户端按语言键翻译，服务端用共享简中文案填充持久邮件的回退文本。 */
    private static Map<Integer, String> readTemplates(ObjectMapper mapper, List<MonthProduct> products) {
        var lengths = new HashMap<Integer, Integer>();
        for (var product : products) {
            lengths.put(product.titleLangId(), 96);
            lengths.put(product.contentLangId(), 8192);
        }
        try (var input = FundRules.class.getResourceAsStream("/gameplay/language.json")) {
            if (input == null) {
                throw new IllegalStateException("找不到基金补信语言表");
            }
            var texts = new HashMap<Integer, String>();
            for (var row : mapper.readTree(input).path("rows")) {
                int key = row.path("key").asInt(0);
                String text = row.path("value").asString("");
                if (lengths.containsKey(key) && !text.isBlank() && text.length() <= lengths.get(key)) {
                    texts.put(key, text);
                }
            }
            if (!texts.keySet().equals(lengths.keySet())) {
                throw new IllegalStateException("基金补信语言键不完整");
            }
            return Map.copyOf(texts);
        } catch (IOException error) {
            throw new IllegalStateException("基金补信语言表读取失败", error);
        }
    }
}
