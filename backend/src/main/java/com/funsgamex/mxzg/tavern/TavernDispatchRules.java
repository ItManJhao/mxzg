/**
 * 酒馆派遣固定规则与刷新选池。策划表生成的配置在启动时校验，刷新只接受角色锁内的持久计数。
 */
package com.funsgamex.mxzg.tavern;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.ToIntFunction;
import java.util.random.RandomGenerator;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public class TavernDispatchRules {
    /** 单个英雄谓词。零表示该维没有限制，非零星级为最小值，元素与职业使用策划代码。 */
    public record Requirement(int minStar, int element, int profession) {}

    /** 单个可派遣任务的完整策划定义，权重及特殊刷新限制留在服务端。 */
    public record TaskRule(int id, int stars, int durationSeconds, int pointCost, int heroLimit,
                           List<Requirement> requirements, List<Reward> rewards,
                           int weight, int minRefresh, int maxRefresh, int maxDaily) {
        /** 限定显示的任务才参与刷新等待次数跟踪。 */
        private boolean special() {
            return minRefresh > 0 || maxRefresh > 0;
        }
    }

    /** 星级权重、单次同星上限和每日第几次刷新必出。 */
    private record Chance(int stars, int weight, int perRefreshLimit, int every) {
        /** 零表示不限制同星数量。 */
        private boolean allows(Map<Integer, Integer> stars) {
            return perRefreshLimit == 0 || stars.getOrDefault(this.stars, 0) < perRefreshLimit;
        }
    }

    /** 同一策划源导出的全部刷新和派遣规则。 */
    private record Configuration(int minimumLevel, int taskCount, int freeRefreshes, int refreshItemId,
                                 int refreshGemCost, List<Integer> initialTasks, List<Chance> chances,
                                 List<TaskRule> tasks, List<Integer> deferredTaskIds) {}

    /** 一次刷新保存新任务以及跨日等待次数和当日吐出次数。 */
    record Refresh(List<TaskRule> tasks, Map<Integer, Integer> history, Map<Integer, Integer> daily) {}

    /** 开放门槛、价格、初始任务、任务表及刷新概率。 */
    private final Configuration config;
    /** 任务 ID 到规则的索引，服务重启后用同一键解释历史任务。 */
    private final Map<Integer, TaskRule> byId;

    /** 安装服务端策划投影，结构异常立即中止启动。 */
    TavernDispatchRules(ObjectMapper mapper) throws IOException {
        try (var input = TavernDispatchRules.class.getResourceAsStream("/gameplay/tavern-dispatch-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("缺少酒馆派遣配置");
            }
            config = mapper.readValue(input, Configuration.class);
        }
        byId = config.tasks().stream().collect(Collectors.toUnmodifiableMap(TaskRule::id, row -> row));
        validate();
    }

    /** 角色级开放门槛。 */
    public int minimumLevel() {
        return config.minimumLevel();
    }

    /** 每个自然日可免费刷新次数。 */
    int freeRefreshes() {
        return config.freeRefreshes();
    }

    /** 免费次数耗尽时优先消费一张此券。 */
    int refreshItemId() {
        return config.refreshItemId();
    }

    /** 免费次数和持有券均耗尽时的固定钻石价格。 */
    int refreshGemCost() {
        return config.refreshGemCost();
    }

    /** 新角色第一次打开时送出的原版固定任务。 */
    List<TaskRule> initialTasks() {
        return config.initialTasks().stream().map(this::task).toList();
    }

    /** 所有可生成任务的奖励配置 ID，供发奖服务在玩法装配时核验。 */
    List<Integer> rewardIds() {
        return config.tasks().stream().flatMap(task -> task.rewards().stream()).map(Reward::itemId)
                .distinct().toList();
    }

    /** 通过策划主键读取已经发给角色的任务，缺失须中止后续扣点或领奖。 */
    TaskRule task(int id) {
        var row = byId.get(id);
        if (row == null) {
            throw new IllegalStateException("酒馆任务配置缺失：" + id);
        }
        return row;
    }

    /** 特权和普通保底各自预留星级名额，剩余任务按原权重和同星上限抽取。 */
    Refresh draw(int sequence, Map<Integer, Integer> previousHistory, Map<Integer, Integer> previousDaily,
                 boolean guaranteeFour, boolean guaranteeFive, RandomGenerator random) {
        Map<Integer, Integer> stars = new HashMap<>();
        for (var chance : config.chances()) {
            boolean privilege = (chance.stars() == 4 && guaranteeFour) || (chance.stars() == 5 && guaranteeFive);
            if (privilege) {
                stars.put(chance.stars(), 1);
            }
            if (chance.every() > 0 && sequence % chance.every() == 0 && chance.allows(stars)) {
                stars.merge(chance.stars(), 1, Integer::sum);
            }
        }
        for (int i = stars.values().stream().mapToInt(Integer::intValue).sum(); i < config.taskCount(); i++) {
            var candidates = config.chances().stream().filter(chance -> chance.allows(stars)).toList();
            stars.merge(pick(candidates, Chance::weight, random).stars(), 1, Integer::sum);
        }
        Map<Integer, Integer> history = new HashMap<>(previousHistory);
        Map<Integer, Integer> daily = new HashMap<>(previousDaily);
        Set<Integer> refreshed = new HashSet<>();
        var selected = new ArrayList<TaskRule>();
        for (var chance : config.chances()) {
            for (int i = 0; i < stars.getOrDefault(chance.stars(), 0); i++) {
                var row = drawTask(chance.stars(), history, daily, random);
                selected.add(row);
                if (row.special()) {
                    history.put(row.id(), 0);
                    refreshed.add(row.id());
                }
                if (row.maxDaily() > 0) {
                    daily.merge(row.id(), 1, Integer::sum);
                }
            }
        }
        for (var row : config.tasks()) {
            if (row.special() && !refreshed.contains(row.id())) {
                int limit = Math.max(row.minRefresh(), row.maxRefresh());
                history.compute(row.id(), (id, value) -> value == null ? 1 : Math.min(value + 1, limit));
            }
        }
        return new Refresh(List.copyOf(selected), Map.copyOf(history), Map.copyOf(daily));
    }

    /** 先检查必出阈值，再按权重抽取。特殊任务的当日上限为零时沿原服务端规则不入池。 */
    private TaskRule drawTask(int stars, Map<Integer, Integer> history, Map<Integer, Integer> daily,
                              RandomGenerator random) {
        var candidates = new ArrayList<TaskRule>();
        for (var row : config.tasks()) {
            if (row.stars() != stars || (row.special() && daily.getOrDefault(row.id(), 0) >= row.maxDaily())) {
                continue;
            }
            int priorCount = history.getOrDefault(row.id(), 0);
            if (row.maxRefresh() > 0 && priorCount >= row.maxRefresh()) {
                return row;
            }
            if (priorCount >= row.minRefresh()) {
                candidates.add(row);
            }
        }
        return pick(candidates, TaskRule::weight, random);
    }

    /** 从正权重候选池精确抽样，空池报错并由外层回滚刷新。 */
    private static <T> T pick(List<T> candidates, ToIntFunction<T> weight, RandomGenerator random) {
        int draw = random.nextInt(candidates.stream().mapToInt(weight).sum());
        for (var row : candidates) {
            draw -= weight.applyAsInt(row);
            if (draw < 0) {
                return row;
            }
        }
        throw new IllegalStateException("酒馆刷新权重池为空");
    }

    /** 验证工程上线所需的基本池、刷新参数、奖励与队伍限制。 */
    private void validate() {
        if (config.minimumLevel() <= 0 || config.taskCount() <= 0 || config.freeRefreshes() < 0
                || config.refreshItemId() <= 0 || config.refreshGemCost() <= 0
                || config.initialTasks().size() != config.taskCount() || config.chances().isEmpty()) {
            throw new IllegalStateException("酒馆参数或初始任务无效");
        }
        initialTasks();
        if (config.deferredTaskIds().stream().anyMatch(byId::containsKey)) {
            throw new IllegalStateException("未接通的酒馆任务混入启用任务池");
        }
        if (config.chances().stream().map(Chance::stars).distinct().count() != config.chances().size()) {
            throw new IllegalStateException("酒馆星级重复");
        }
        for (var chance : config.chances()) {
            if (chance.stars() <= 0 || chance.weight() <= 0 || chance.perRefreshLimit() < 0 || chance.every() < 0
                    || config.tasks().stream().noneMatch(row -> row.stars() == chance.stars() && !row.special()
                    && row.maxDaily() == 0 && row.weight() > 0)) {
                throw new IllegalStateException("酒馆星级缺少常规任务池");
            }
        }
        for (var row : config.tasks()) {
            if (row.id() <= 0 || row.durationSeconds() <= 0 || row.pointCost() <= 0 || row.heroLimit() <= 0
                    || row.weight() < 0 || row.minRefresh() < 0 || row.maxRefresh() < 0 || row.maxDaily() < 0
                    || config.chances().stream().noneMatch(chance -> chance.stars() == row.stars())
                    || row.rewards().isEmpty() || row.requirements().isEmpty()
                    || row.rewards().stream().anyMatch(reward -> reward.quantity() <= 0 || reward.itemId() <= 0)) {
                throw new IllegalStateException("酒馆派遣任务结构异常：" + row.id());
            }
        }
    }
}
