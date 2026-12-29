/** 服务端羁绊幻化规则，供激活、熔炼、任务奖励和全英雄属性共用。 */
package com.funsgamex.mxzg.goddess;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public final class GoddessFashionRules {
    /** type 是穿戴与解锁编号，fashionId 才是战报外观。任务款无物品消耗。 */
    public record Fashion(int type, int fashionId, int unlockType, int costItemId, int costQuantity,
                          Map<Integer, Long> attributes) {
        public Fashion {
            attributes = Map.copyOf(attributes);
        }
    }

    public record Recipe(int recipeId, int costItemId, int costQuantity, int rewardItemId, int rewardQuantity) {}
    public record Task(int taskId, int target, int rewardItemId, int rewardQuantity) {}

    private record Config(int minimumLevel, int minimumWorldLevel, int requiredAllGoddessVip,
                          List<Fashion> fashions, Recipe recipe, List<Task> tasks) {
        private Config {
            fashions = List.copyOf(fashions);
            tasks = List.copyOf(tasks);
        }
    }

    private static final List<Fashion> APPROVED_FASHIONS = List.of(
            new Fashion(1, 10601, 1, 0, 0, Map.of(201, 100L, 102, 100L)),
            new Fashion(2, 10701, 2, 902037, 6000, Map.of(201, 300L, 102, 300L)),
            new Fashion(3, 10801, 2, 902037, 10000, Map.of(201, 500L, 102, 500L)));

    private final Config config;

    /** 启动时核对两档灵力报价、常驻属性和单服替代任务，拒绝旧客户端价格。 */
    public GoddessFashionRules(ObjectMapper mapper) {
        try (var input = getClass().getResourceAsStream("/gameplay/goddess-fashion-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("缺少羁绊幻化配置");
            }
            config = mapper.readValue(input, Config.class);
        } catch (IOException error) {
            throw new IllegalStateException("羁绊幻化配置读取失败", error);
        }
        if (minimumLevel() != 60 || minimumWorldLevel() != 1 || requiredAllGoddessVip() != 13
                || !new Recipe(1, 902036, 1, 902037, 100).equals(recipe())) {
            throw new IllegalStateException("羁绊幻化开放条件或熔炼配方已变化");
        }
        if (!fashions().equals(APPROVED_FASHIONS)) {
            throw new IllegalStateException("幻化解锁、外观或常驻属性已变化");
        }
        if (!tasks().equals(List.of(new Task(100100, 70, 900002, 50), new Task(100200, 100, 900002, 50),
                new Task(100300, 2, 900002, 50), new Task(100400, 20, 900002, 50)))) {
            throw new IllegalStateException("幻化任务目标或奖励已变化");
        }
    }

    public int minimumLevel() { return config.minimumLevel(); }
    public int minimumWorldLevel() { return config.minimumWorldLevel(); }
    public int requiredAllGoddessVip() { return config.requiredAllGoddessVip(); }
    public List<Fashion> fashions() { return config.fashions(); }
    public Recipe recipe() { return config.recipe(); }
    public List<Task> tasks() { return config.tasks(); }

    /** 战报只读校验沿用启动校验的外观编号，不读取角色当前穿戴。 */
    public static boolean validAppearance(int id) {
        return APPROVED_FASHIONS.stream().anyMatch(row -> row.fashionId() == id);
    }

    /** 未穿戴和非法编号都没有对应外观。 */
    public Fashion fashion(int type) {
        return type >= 1 && type <= fashions().size() ? fashions().get(type - 1) : null;
    }

    /** 查找首款解锁任务，未登记的编号返回 null。 */
    public Task task(int taskId) {
        return tasks().stream().filter(row -> row.taskId() == taskId).findFirst().orElse(null);
    }
}
