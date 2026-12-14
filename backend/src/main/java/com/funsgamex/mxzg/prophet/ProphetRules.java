/**
 * 先知之树的只读规则，由 ProphetService 在角色事务内传入当前进度和随机源。
 * 召唤预览与结算共享整数权重，置换按初星选组、当前星级收费；本类不保存玩家状态。
 */
package com.funsgamex.mxzg.prophet;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.random.RandomGenerator;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
final class ProphetRules {
    private static final int NORMAL = 1;
    private static final int GUARANTEED = 2;
    private static final int FIRST = 3;

    /** 本次实际命中的阶段、主产物和所选池的新幸运值。 */
    record Draw(int type, Reward reward, int nextMiss) {}

    private interface Weighted {
        int weight();
    }

    /** 预览逐项保留碎片数量、真实阵营和星级。阵营碎片没有唯一模板，templateId 为 0。 */
    record Entry(int id, Reward reward, int weight, int kind, int element, int star, int templateId)
            implements Weighted {}

    /** weight / totalWeight 是本阶段的精确单项概率，零权重原表行只供核对。 */
    record Stage(int type, int totalWeight, List<Entry> entries) {
        Stage {
            entries = List.copyOf(entries);
        }
    }

    private record Pool(int pool, int guarantee, List<Stage> stages) {}
    private record Target(int templateId, int weight) implements Weighted {}
    private record Group(int id, int weight, List<Target> targets) implements Weighted {}
    private record SwapPool(int element, int initialStar, List<Integer> sources, List<Group> groups) {}
    private record Config(int minimumLevel, Reward drawCost, List<Reward> bonuses, List<Pool> pools,
                          Map<Integer, Reward> swapCosts, List<SwapPool> swapPools) {}

    private final Config config;
    private final Map<Integer, Pool> pools = new HashMap<>();
    private final Map<Integer, SwapPool> swaps = new HashMap<>();

    /** 启动时先校验全部抽选路径和奖励支持能力，避免玩家付款后才发现空池。 */
    @Autowired
    ProphetRules(ObjectMapper mapper, RewardGrantService grants) {
        this(mapper, grants, readContent());
    }

    /** 仅从构建产物读取，缺失时禁止使用默认池或手写概率。 */
    private static byte[] readContent() {
        try (var input = ProphetRules.class.getResourceAsStream("/gameplay/prophet-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("缺少先知之树规则");
            }
            return input.readAllBytes();
        } catch (IOException failure) {
            throw new IllegalStateException("先知之树规则读取失败", failure);
        }
    }

    /** 允许隔离测试注入损坏的工作簿投影，走与服务启动完全相同的规则校验。 */
    ProphetRules(ObjectMapper mapper, RewardGrantService grants, byte[] content) {
        config = mapper.readValue(content, Config.class);
        if (minimumLevel() <= 0 || drawCost().itemId() != 900601 || drawCost().quantity() <= 0
                || config.bonuses().size() != 2 || config.bonuses().getFirst().itemId() != 900602
                || config.bonuses().getLast().itemId() != 900603 || config.bonuses().stream().anyMatch(r -> r.quantity() <= 0)
                || !config.swapCosts().keySet().equals(Set.of(4, 5))
                || config.swapCosts().values().stream().anyMatch(r -> r.itemId() != 900602 || r.quantity() <= 0)) {
            throw new IllegalStateException("先知之树等级、消耗或副产配置无效");
        }
        loadDraws(grants);
        loadSwaps();
    }

    /** 核对四池、每池三阶段及原表行号。普通阶段和保底阶段分别统计分母。 */
    private void loadDraws(RewardGrantService grants) {
        var supported = new HashSet<Integer>();
        var ids = new HashSet<Integer>();
        for (var pool : config.pools()) {
            if (pool.guarantee() <= 0 || pool.stages().size() != 3 || pools.put(pool.pool(), pool) != null) {
                throw new IllegalStateException("先知召唤池重复或不完整：" + pool.pool());
            }
            for (int type = NORMAL; type <= FIRST; type++) {
                var stage = preview(pool.pool(), type);
                if (stage.type() != type || stage.totalWeight() != totalWeight(stage.entries())) {
                    throw new IllegalStateException("先知召唤阶段或总权重无效：" + pool.pool() + "/" + type);
                }
                for (var entry : stage.entries()) {
                    if (entry.id() <= 0 || !ids.add(entry.id()) || entry.kind() < 0 || entry.reward().quantity() <= 0
                            || entry.reward().itemId() <= 0 || entry.templateId() < 0 || entry.element() < 1
                            || entry.element() > 5 || pool.pool() != Math.min(entry.element(), 4)
                            || (entry.star() != 4 && entry.star() != 5)) {
                        throw new IllegalStateException("先知召唤条目无效：" + entry.id());
                    }
                    if (entry.weight() > 0) {
                        supported.add(entry.reward().itemId());
                    }
                }
            }
        }
        if (!pools.keySet().equals(Set.of(1, 2, 3, 4))) {
            throw new IllegalStateException("先知召唤缺少火、水、木或光暗池");
        }
        config.bonuses().forEach(reward -> supported.add(reward.itemId()));
        grants.requireSupported(supported);
    }

    /** 三系各有原生四星和五星两种池。每个有效组至少两个不同正权重目标，排除任何源都能成交。 */
    private void loadSwaps() {
        record Origin(int element, int star) {}
        var origins = new HashSet<Origin>();
        var groups = new HashSet<Integer>();
        for (var pool : config.swapPools()) {
            if (pool.element() < 1 || pool.element() > 3 || !config.swapCosts().containsKey(pool.initialStar())
                    || !origins.add(new Origin(pool.element(), pool.initialStar()))) {
                throw new IllegalStateException("先知置换阵营或初始星级无效");
            }
            for (int template : pool.sources()) {
                if (template <= 0 || swaps.put(template, pool) != null) {
                    throw new IllegalStateException("先知置换源模板无效：" + template);
                }
            }
            totalWeight(pool.groups());
            for (var group : pool.groups()) {
                var targets = new HashSet<Integer>();
                totalWeight(group.targets());
                for (var target : group.targets()) {
                    if (!pool.sources().contains(target.templateId()) || !targets.add(target.templateId())) {
                        throw new IllegalStateException("先知置换目标重复或跨池：" + target.templateId());
                    }
                }
                if (group.id() <= 0 || !groups.add(group.id()) || group.weight() <= 0
                        || group.targets().stream().filter(target -> target.weight() > 0).count() < 2) {
                    throw new IllegalStateException("先知置换组重复或排除自身后无候选：" + group.id());
                }
            }
        }
        if (origins.size() != 6) {
            throw new IllegalStateException("先知置换须覆盖火水木三系原生四星、五星");
        }
    }

    int minimumLevel() {
        return config.minimumLevel();
    }

    Reward drawCost() {
        return config.drawCost();
    }

    List<Reward> bonuses() {
        return List.copyOf(config.bonuses());
    }

    /** 按原池号和阶段返回权重明细，供放大镜按真实物品与数量显示分布。 */
    Stage preview(int pool, int type) {
        return pools.get(pool).stages().get(type - 1);
    }

    /** 永久累计为零优先首抽。否则满阈值后的下一抽保底，所有阶段仅由本次 kind 决定清零。 */
    Draw draw(int pool, long totalDraws, int miss, RandomGenerator random) {
        int type = totalDraws == 0 ? FIRST : miss >= pools.get(pool).guarantee() ? GUARANTEED : NORMAL;
        var stage = preview(pool, type);
        var entry = pick(stage.entries(), stage.totalWeight(), random);
        return new Draw(type, entry.reward(), entry.kind() > 0 ? 0 : Math.incrementExact(miss));
    }

    /** 名册中的当前星级决定资格和价格，实际入池还要求该模板有匹配的原生星级和阵营。 */
    boolean canSwap(int templateId, int currentStar) {
        var pool = swaps.get(templateId);
        return pool != null && currentStar >= pool.initialStar() && config.swapCosts().containsKey(currentStar);
    }

    Reward swapCost(int currentStar) {
        return config.swapCosts().get(currentStar);
    }

    /** 先按组权重抽一次，再在命中组中剔除自己并重新求和，不能因剔除源模板而改变抽组概率。 */
    int swapTarget(int templateId, RandomGenerator random) {
        var groups = swaps.get(templateId).groups();
        var group = pick(groups, totalWeight(groups), random);
        var choices = group.targets().stream().filter(row -> row.templateId() != templateId).toList();
        return pick(choices, totalWeight(choices), random).templateId();
    }

    /** 始终按整数求和，权重非法或溢出在启动校验时直接失败。 */
    private static int totalWeight(List<? extends Weighted> rows) {
        int total = 0;
        for (var row : rows) {
            if (row.weight() < 0) {
                throw new IllegalStateException("先知抽取权重不能为负数");
            }
            total = Math.addExact(total, row.weight());
        }
        if (total == 0) {
            throw new IllegalStateException("先知抽取缺少正权重条目");
        }
        return total;
    }

    /** 从 [0, total) 均匀选取整数，按原配置顺序分段，零权重永远不会命中。 */
    private static <T extends Weighted> T pick(List<T> rows, int total, RandomGenerator random) {
        int ticket = random.nextInt(total);
        for (var row : rows) {
            if (ticket < row.weight()) {
                return row;
            }
            ticket -= row.weight();
        }
        throw new IllegalStateException("先知抽取总权重与条目不符");
    }
}
