/** 圣龙权威规则。养成、战力和独立战斗单位共读导出表，调用方不得原地修改规则。 */
package com.funsgamex.mxzg.dragon;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import tools.jackson.databind.ObjectMapper;

public final class DragonRules {
    public record Level(int index, int level, int stage, int relicUnlock, int nameKey,
                        Map<Integer, Integer> ability, Map<Integer, Integer> costs) {
        public Level {
            ability = Map.copyOf(ability);
            costs = Map.copyOf(costs);
        }
    }

    public record Relic(int id, int kind, int star, int rare, int next, int skill, int iconId, int featureKey,
                        Map<Integer, Integer> ability, Map<Integer, Integer> costs, int sell) {
        public Relic {
            ability = Map.copyOf(ability);
            costs = Map.copyOf(costs);
        }
    }

    public record Room(int level, int speed, int heroes, long recharge) {}
    public record Remains(int itemId, int type, int tier, int points, int price) {}
    public record Chance(int group, int weight, int min, int max) {}
    public record Reward(int itemId, int weight) {}
    public record Shop(int itemId, int price, int limit) {}

    private record Config(String rechargeUnit, Map<Integer, Level> levels, Map<Integer, Relic> relics,
                          Map<Integer, Room> rooms, Map<Integer, Remains> remains, Map<Integer, List<Chance>> chances,
                          Map<Integer, List<Reward>> rewards, Shop shop) {}

    private static final Config RULES = load();

    private DragonRules() {}

    /** 只接纳当前 CNY 分发行区，缺表不能降级为零价或无保底。 */
    private static Config load() {
        try (var input = DragonRules.class.getResourceAsStream("/gameplay/dragon-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("未找到圣龙养成配置");
            }
            var data = new ObjectMapper().readValue(input, Config.class);
            if (!"CNY_MINOR".equals(data.rechargeUnit()) || data.levels().size() != 217 || data.relics().size() != 75
                    || data.rooms().size() != 6 || data.remains().size() != 6 || data.chances().size() != 3
                    || data.rewards().size() != 3 || !new Shop(902021, 1_800_000, 12).equals(data.shop())) {
                throw new IllegalStateException("圣龙发行区或配置规模不符");
            }
            for (int tier = 1; tier <= 3; tier++) {
                var chances = data.chances().get(tier);
                if (chances.stream().mapToInt(Chance::weight).sum() != 10_000
                        || chances.stream().filter(c -> c.max() > 0).count() != 1) {
                    throw new IllegalStateException("鉴定权重或保底不完整");
                }
                for (var chance : chances) {
                    var pool = data.rewards().get(chance.group());
                    if (pool.isEmpty() || pool.stream().anyMatch(r -> r.weight() <= 0
                            || data.relics().get(r.itemId()).star() != 1)) {
                        throw new IllegalStateException("圣物奖励组不完整");
                    }
                }
            }
            data.chances().replaceAll((key, rows) -> List.copyOf(rows));
            data.rewards().replaceAll((key, rows) -> List.copyOf(rows));
            return data;
        } catch (IOException failure) {
            throw new IllegalStateException("圣龙配置读取失败", failure);
        }
    }

    /** 以当前等级索引查属性与下一步费用，升阶时等级相同但索引不同。 */
    public static Level level(int index) {
        return RULES.levels().get(index);
    }

    /** 按圣物道具编号取规则。升星费用只含额外材料，背包本体另扣。 */
    public static Relic relic(int id) {
        return RULES.relics().get(id);
    }

    /** 按当前室级查每秒点数和升室所需累充（分）。 */
    public static Room room(int level) {
        return RULES.rooms().get(level);
    }

    /** 遗物与加速包分别为类型 1、2，统一按道具编号查找。 */
    public static Remains remains(int itemId) {
        return RULES.remains().get(itemId);
    }

    /** 先按遗物档次与保底计数抽奖励组。 */
    public static List<Chance> chances(int tier) {
        return RULES.chances().get(tier);
    }

    /** 再在命中的组内按原始权重抽一件一星圣物。 */
    public static List<Reward> rewards(int group) {
        return RULES.rewards().get(group);
    }

    /** 隐藏日商第一件商品的金币价格和每日限额。 */
    public static Shop shop() {
        return RULES.shop();
    }
}
