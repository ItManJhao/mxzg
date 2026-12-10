/**
 * 背包自选箱配置。用共享物品表的 use_value 匹配旧版运行表的选项组，保留原始选项编号。
 * 兑换事务查询可信配置和英雄席位需求，服务端发奖领域决定奖励能否实际入库。
 */
package com.funsgamex.mxzg.inventory;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
public final class BagChoiceRules {
    private static final int STACK_ITEM_TYPE = 6;
    private static final int HERO_ITEM_TYPE = 7;
    private static final int FIXED_HERO_CARD_TYPE = 9;
    private static final int CHOICE_USE_TYPE = 3;

    record Box(int group, int requiredLevel) {}

    record Option(int group, List<Reward> rewards, int heroQuantity) {}

    private final Map<Integer, Box> boxes;
    private final Map<Integer, Option> options;

    /** 装配时校验物品路由与选项结构，选项索引以旧表编号为准。 */
    public BagChoiceRules(ObjectMapper mapper) {
        var boxIndex = new HashMap<Integer, Box>();
        var itemTypes = new HashMap<Integer, Integer>();
        for (var row : rows(mapper, "/gameplay/item.json", "rows")) {
            int itemId = positiveInt(row, "idx");
            int type = positiveInt(row, "type");
            itemTypes.put(itemId, type);
            if (row.path("use_type").asInt() == CHOICE_USE_TYPE) {
                if (type != STACK_ITEM_TYPE || boxIndex.put(itemId,
                        new Box(positiveInt(row, "use_value"), positiveInt(row, "level_require"))) != null) {
                    throw new IllegalStateException("自选箱道具路由无效：" + itemId);
                }
            }
        }
        var optionIndex = new HashMap<Integer, Option>();
        for (var row : rows(mapper, "/gameplay/bag-choice-rules.json", "options")) {
            int index = positiveInt(row, "optionIndex");
            int group = positiveInt(row, "group");
            var rewards = new ArrayList<Reward>();
            int heroQuantity = 0;
            for (var entry : nonemptyArray(row.path("rewards"), "rewards")) {
                int itemId = positiveInt(entry, "itemId");
                int quantity = positiveInt(entry, "quantity");
                rewards.add(new Reward(itemId, quantity));
                int type = itemTypes.getOrDefault(itemId, 0);
                if (type == HERO_ITEM_TYPE || type == FIXED_HERO_CARD_TYPE) {
                    heroQuantity = Math.addExact(heroQuantity, quantity);
                }
            }
            if (optionIndex.put(index, new Option(group, List.copyOf(rewards), heroQuantity)) != null) {
                throw new IllegalStateException("自选箱选项编号重复：" + index);
            }
        }
        boxes = Map.copyOf(boxIndex);
        options = Map.copyOf(optionIndex);
    }

    Box box(int itemId) {
        return boxes.get(itemId);
    }

    /** 每个道具只能选择同组编号，其他自选箱的合法编号也必须拒绝。 */
    Option option(Box box, int index) {
        var option = options.get(index);
        return option != null && option.group() == box.group() ? option : null;
    }

    /** 列出该道具的全部可选奖励组合，供商品上线前核查真实发奖能力。 */
    public List<List<Reward>> rewardOptions(int itemId) {
        var box = boxes.get(itemId);
        if (box == null) {
            return List.of();
        }
        return options.entrySet().stream().sorted(Map.Entry.comparingByKey()).map(Map.Entry::getValue)
                .filter(option -> option.group() == box.group()).map(Option::rewards).toList();
    }

    /** 读取服务端随版本发布的只读策划表，空表或坏格式拒绝启动。 */
    private static JsonNode rows(ObjectMapper mapper, String path, String key) {
        try (var input = BagChoiceRules.class.getResourceAsStream(path)) {
            if (input == null) {
                throw new IllegalStateException("缺少自选箱配置：" + path);
            }
            return nonemptyArray(mapper.readTree(input).path(key), path);
        } catch (IOException error) {
            throw new IllegalStateException("读取自选箱配置失败：" + path, error);
        }
    }

    private static JsonNode nonemptyArray(JsonNode array, String name) {
        if (!array.isArray() || array.isEmpty()) {
            throw new IllegalStateException("自选箱配置数组无效：" + name);
        }
        return array;
    }

    private static int positiveInt(JsonNode row, String key) {
        var value = row.path(key);
        if (!value.isIntegralNumber() || !value.canConvertToInt() || value.asInt() < 1) {
            throw new IllegalStateException("自选箱配置数值无效：" + key);
        }
        return value.asInt();
    }
}
