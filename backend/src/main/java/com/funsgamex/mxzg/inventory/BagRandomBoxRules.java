/** 随机箱的物品路由、原表开奖模式和权重。发行校验与实际开箱都读取同一份候选。 */
package com.funsgamex.mxzg.inventory;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.random.RandomGenerator;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
public final class BagRandomBoxRules {
    private static final int STACK_ITEM_TYPE = 6;
    private static final int BOX_USE_TYPE = 1;
    private static final int GRANT_ALL = 1;
    private static final int DRAW_ONE = 2;

    private record WeightedReward(Reward reward, long weightEnd) {}

    private record Group(int kind, List<WeightedReward> entries, List<List<Reward>> options) {
        /** 每个箱独立开奖，权重区间左闭右开。全出箱直接按使用数量放大原计划。 */
        List<Reward> draw(int count, RandomGenerator random) {
            if (kind == GRANT_ALL) {
                return options.getFirst().stream()
                        .map(reward -> new Reward(reward.itemId(), Math.multiplyExact(reward.quantity(), count)))
                        .toList();
            }
            var totals = new LinkedHashMap<Integer, Long>();
            long totalWeight = entries.getLast().weightEnd();
            for (int index = 0; index < count; index++) {
                var reward = select(random.nextLong(totalWeight));
                totals.merge(reward.itemId(), reward.quantity(), Math::addExact);
            }
            return totals.entrySet().stream().map(row -> new Reward(row.getKey(), row.getValue())).toList();
        }

        private Reward select(long offset) {
            for (var entry : entries) {
                if (offset < entry.weightEnd()) {
                    return entry.reward();
                }
            }
            throw new IllegalStateException("随机箱抽取超出权重范围");
        }
    }

    record Box(int requiredLevel, Group group) {
        List<Reward> draw(int count, RandomGenerator random) {
            return group.draw(count, random);
        }
    }

    private final Map<Integer, Box> boxes;

    /** 启动时读取 XLSX 导出的原表，物品路由、模式或权重损坏时拒绝加载。 */
    public BagRandomBoxRules(ObjectMapper mapper) {
        var groups = new HashMap<Integer, Group>();
        for (var row : rows(mapper, "/gameplay/bag-random-box-rules.json", "groups")) {
            int groupId = positiveInt(row, "group");
            int kind = positiveInt(row, "kind");
            if ((kind != GRANT_ALL && kind != DRAW_ONE) || groups.put(groupId, readGroup(row, kind)) != null) {
                throw new IllegalStateException("随机箱组模式无效或重复：" + groupId);
            }
        }
        var indexed = new HashMap<Integer, Box>();
        for (var row : rows(mapper, "/gameplay/item.json", "rows")) {
            if (row.path("use_type").asInt() != BOX_USE_TYPE) {
                continue;
            }
            int itemId = positiveInt(row, "idx");
            var group = groups.get(positiveInt(row, "use_value"));
            if (positiveInt(row, "type") != STACK_ITEM_TYPE || group == null
                    || indexed.put(itemId, new Box(positiveInt(row, "level_require"), group)) != null) {
                throw new IllegalStateException("随机箱道具路由无效：" + itemId);
            }
        }
        if (indexed.isEmpty()) {
            throw new IllegalStateException("随机箱道具路由为空");
        }
        boxes = Map.copyOf(indexed);
    }

    Box box(int itemId) {
        return boxes.get(itemId);
    }

    /** 逐项枚举单箱全部实际开奖计划，全出箱只有一个包含全部奖励的计划。 */
    public List<List<Reward>> rewardOptions(int itemId) {
        var box = boxes.get(itemId);
        return box == null ? List.of() : box.group().options();
    }

    /** 保留重复物品的独立权重与数量，直到实际开奖后才按配置编号聚合。 */
    private static Group readGroup(JsonNode row, int kind) {
        var entries = new ArrayList<WeightedReward>();
        long weightEnd = 0;
        for (var entry : nonemptyArray(row.path("rewards"), "rewards")) {
            weightEnd = Math.addExact(weightEnd, positiveInt(entry, "weight"));
            entries.add(new WeightedReward(new Reward(positiveInt(entry, "itemId"), positiveInt(entry, "quantity")),
                    weightEnd));
        }
        List<List<Reward>> options = kind == GRANT_ALL
                ? List.of(entries.stream().map(WeightedReward::reward).toList())
                : entries.stream().map(entry -> List.of(entry.reward())).toList();
        return new Group(kind, List.copyOf(entries), options);
    }

    private static JsonNode rows(ObjectMapper mapper, String path, String key) {
        try (var input = BagRandomBoxRules.class.getResourceAsStream(path)) {
            if (input == null) {
                throw new IllegalStateException("缺少随机箱配置：" + path);
            }
            return nonemptyArray(mapper.readTree(input).path(key), path);
        } catch (IOException error) {
            throw new IllegalStateException("读取随机箱配置失败：" + path, error);
        }
    }

    private static JsonNode nonemptyArray(JsonNode value, String key) {
        if (!value.isArray() || value.isEmpty()) {
            throw new IllegalStateException("随机箱配置数组无效：" + key);
        }
        return value;
    }

    private static int positiveInt(JsonNode row, String key) {
        var value = row.path(key);
        if (!value.isIntegralNumber() || !value.canConvertToInt() || value.asInt() < 1) {
            throw new IllegalStateException("随机箱配置数值无效：" + key);
        }
        return value.asInt();
    }
}
