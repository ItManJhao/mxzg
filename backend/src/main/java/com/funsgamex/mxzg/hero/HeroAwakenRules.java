/** 由升星规则启动时加载同源后两段配方与觉醒表，排名和战斗共用名册装配后的属性。 */
package com.funsgamex.mxzg.hero;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.BiConsumer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

public final class HeroAwakenRules {
    private record Attribute(int id, long value) {}
    private record Cost(int itemId, long quantity) {}
    private record Config(List<Integer> templates, @JsonProperty("to_13_star") JsonNode to13,
                          @JsonProperty("to_14_star") JsonNode to14, List<Attribute> base,
                          List<Attribute> special, Cost cost) {}

    private static final Config RULES = load();
    private static final Set<Integer> TEMPLATES = Set.copyOf(RULES.templates());

    private HeroAwakenRules() {}

    /** 与原表下标一一对应，选项顺序、万分比和改选费用在同源导出时锁定。 */
    private static Config load() {
        try (var input = HeroAwakenRules.class.getResourceAsStream("/gameplay/hero-awaken-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("缺少英雄觉醒配置");
            }
            var config = new ObjectMapper().readValue(input, Config.class);
            if (config.templates().size() != 58 || new HashSet<>(config.templates()).size() != 58
                    || !config.to13().isArray() || config.to13().size() != 2
                    || !config.to14().isArray() || config.to14().size() != 2
                    || config.base().size() != 4 || config.special().size() != 10
                    || config.cost().itemId() != 900002 || config.cost().quantity() <= 0) {
                throw new IllegalStateException("英雄觉醒配置不完整");
            }
            return config;
        } catch (java.io.IOException failure) {
            throw new IllegalStateException("读取英雄觉醒配置失败", failure);
        }
    }

    /** 仅开放觉醒表与可达十二星正式模板的交集。 */
    public static boolean supports(int templateId) {
        return TEMPLATES.contains(templateId);
    }

    /** 由升星规则按原始材料行格式统一解析。 */
    static JsonNode materials(int nextStar) {
        return switch (nextStar) {
            case 13 -> RULES.to13();
            case 14 -> RULES.to14();
            default -> throw new IllegalArgumentException("不属于觉醒升星段：" + nextStar);
        };
    }

    /** 已选过属性后再次更换所需钻石，首选免费由事务内当前记录决定。 */
    public static long costDiamonds() {
        return RULES.cost().quantity();
    }

    /** 名册装配时只注入一次；百分比取整、特殊战斗属性和减伤上限沿用现有链路。 */
    public static void contribute(HeroProfile hero, BiConsumer<Integer, Long> add) {
        var choice = hero.awaken();
        if (choice == null || hero.star() < 14 || !supports(hero.templateId())) {
            return;
        }
        var base = RULES.base().get(choice.baseIndex());
        add.accept(base.id(), base.value());
        for (int index : choice.specialIndices()) {
            var special = RULES.special().get(index);
            add.accept(special.id(), special.value());
        }
    }
}
