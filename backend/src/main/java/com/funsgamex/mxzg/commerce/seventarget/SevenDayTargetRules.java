/**
 * 018 七日目标权威规则。日历、事实记录与领奖共用同一份分轮配置，角色进度与回执由活动服务持久化。
 */
package com.funsgamex.mxzg.commerce.seventarget;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;

@Component
public final class SevenDayTargetRules {
    private static final String PATH = "gameplay/commerce-seven-day-target-rules.json";
    private static final int DAILY_TASKS = 17;
    private static final List<Integer> BOX_SCORES = List.of(20, 50, 70, 100);
    private static final List<Long> RECHARGE_MINOR = List.of(1500L, 3000L, 7800L, 15000L, 30000L, 45000L, 78000L);
    private static final List<Long> DEAL_MINOR = List.of(99L, 499L, 1500L, 3000L, 3000L, 7800L, 15000L);

    /** 事实按原表指标匹配，任务种类 kind 仅区分普通任务和巨惠。 */
    public enum Metric {
        LOGIN, TOTAL_RECHARGE, PASS_MAIN_LEVEL, CLAN_DONATE, CHALLENGE_CLAN_DUNGEON, TOWER_LEVEL, SUMMON,
        ARENA_CHALLENGE, COMBINE_HERO, ACCEPT_TAVERN_TASK, ACCEPT_TAVERN_TASK_STAR_HIGH, REFRESH_TAVERN_TASK,
        UNLOCK_GODDESS, GODDESS_LEVEL, ADVENTURE_LEVEL, INFINITE_LEVEL, WISH, ADVEN_LEVEL, HAD_HIGH_LEVEL_HERO,
        HAD_HIGH_STAR_HERO, QUICK_BATTLE, TOWER_CHALLENGE, GODDESS_LEVEL_UP, COMBINE_RUNE,
        DAILY_DUNGEON_CHALLENGE, PROPHECY, INFINITE_CHALLENGE
    }

    /** id 为全局任务编号，condition 为池别、星级或等级等筛选条件，累充 target 以 CNY 分计。 */
    public record Task(int id, int day, int tab, int tabTitleKey, int kind, Metric metric, int condition,
                       long target, int descKey, long diamondCost, List<Reward> rewards, int jumpType, String jumpArg) {
        public Task {
            rewards = List.copyOf(rewards);
        }
    }

    /** 宝箱沿用全局编号，每档独立判断累计领取项数。 */
    public record Box(int id, int requiredScore, List<Reward> rewards) {
        public Box {
            rewards = List.copyOf(rewards);
        }
    }

    record Round(int roundId, List<Integer> icons, List<Task> tasks, List<Box> boxes) {
        Round {
            icons = List.copyOf(icons);
            tasks = List.copyOf(tasks);
            boxes = List.copyOf(boxes);
        }
    }

    private record Configuration(String version, int unlockLevel, int opensOnServerDay, int activeDays,
                                 int restDays, String currency, List<Round> rounds) {}

    private final Configuration config;
    private final Set<Integer> wholeCards;

    /** 启动时检查八轮全部任务和宝箱的物品准入、组合数量及特殊奖，不访问角色资产。 */
    @Autowired
    public SevenDayTargetRules(ObjectMapper mapper, RewardGrantService grants) {
        this(mapper, grants, new ClassPathResource(PATH));
    }

    SevenDayTargetRules(ObjectMapper mapper, RewardGrantService grants, Resource resource) {
        try (var input = resource.getInputStream()) {
            config = mapper.readerFor(Configuration.class)
                    .without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readValue(input);
        } catch (IOException failure) {
            throw new IllegalStateException("无法读取七日目标规则", failure);
        }
        require(config != null && version() != null && version().matches("v115-[0-9a-f]{16}"), "版本");
        require(unlockLevel() == 13 && opensOnServerDay() == 1 && activeDays() == 7 && restDays() == 14
                && totalRounds() == 8 && "CNY".equals(currency()), "等级、排期或币种");
        wholeCards = wholeHeroCards(mapper);
        var metrics = EnumSet.noneOf(Metric.class);
        for (int id = 1; id <= totalRounds(); id++) {
            var round = round(id);
            int count = DAILY_TASKS * activeDays();
            require(round.roundId() == id && round.tasks().size() == count && round.boxes().size() == BOX_SCORES.size()
                    && round.icons().size() == activeDays() && round.icons().stream().allMatch(icon -> icon > 0),
                    "轮次 " + id);
            for (int index = 0; index < count; index++) {
                var task = round.tasks().get(index);
                validateTask(task, (id - 1) * count + index + 1, index);
                validatePlan(grants, wholeCards, task.rewards(), "任务 " + task.id());
                metrics.add(task.metric());
            }
            for (int index = 0; index < BOX_SCORES.size(); index++) {
                var box = round.boxes().get(index);
                require(box.id() == (id - 1) * BOX_SCORES.size() + index + 1
                        && box.requiredScore() == BOX_SCORES.get(index), "宝箱编号或门槛 " + box.id());
                validatePlan(grants, wholeCards, box.rewards(), "宝箱 " + box.id());
            }
        }
        require(metrics.equals(EnumSet.allOf(Metric.class)), "任务指标不全");
    }

    /** 仅计算会立即进名册的奖励，碎片不占栏位。 */
    int heroSlots(List<Reward> rewards) {
        return Math.toIntExact(rewards.stream().filter(r -> wholeCards.contains(r.itemId())).mapToLong(Reward::quantity).sum());
    }

    public String version() {
        return config.version();
    }

    public int unlockLevel() {
        return config.unlockLevel();
    }

    public int opensOnServerDay() {
        return config.opensOnServerDay();
    }

    public int activeDays() {
        return config.activeDays();
    }

    public int restDays() {
        return config.restDays();
    }

    public String currency() {
        return config.currency();
    }

    public int totalRounds() {
        return config.rounds().size();
    }

    /** 整轮任务按原表顺序返回，未来天的任务也参与进度累计。 */
    public List<Task> tasks(int roundId) {
        return round(roundId).tasks();
    }

    /** 返回本轮从低到高的积分宝箱。 */
    public List<Box> boxes(int roundId) {
        return round(roundId).boxes();
    }

    /** 对应第一天至第七天的展示物品编号。 */
    public List<Integer> icons(int roundId) {
        return round(roundId).icons();
    }

    /** 仅在指定轮次查找全局任务编号，跨轮或不存在时返回 null。 */
    public Task task(int roundId, int id) {
        return tasks(roundId).stream().filter(task -> task.id() == id).findFirst().orElse(null);
    }

    /** 仅在指定轮次查找全局宝箱编号，跨轮或不存在时返回 null。 */
    public Box box(int roundId, int id) {
        return boxes(roundId).stream().filter(box -> box.id() == id).findFirst().orElse(null);
    }

    Round round(int roundId) {
        return config.rounds().get(roundId - 1);
    }

    /** 校验四签槽位与原表 CNY 分门槛，防止把付费位当作免费位或套用其他地区的门槛。 */
    private static void validateTask(Task task, int expectedId, int index) {
        int dayIndex = index / DAILY_TASKS;
        int slot = index % DAILY_TASKS + 1;
        int tab = slot <= 2 ? 1 : slot <= 8 ? 2 : slot <= 14 ? 3 : 4;
        String label = "任务 " + expectedId;
        require(task.id() == expectedId && task.day() == dayIndex + 1 && task.tab() == tab
                && task.kind() == (tab == 4 ? 2 : 1) && task.tabTitleKey() > 0 && task.descKey() > 0
                && task.jumpType() >= 0 && task.jumpType() <= 1 && !task.jumpArg().isBlank(), label + " 位置或展示");
        require(task.metric() != null && task.target() > 0 && validCondition(task.metric(), task.condition()),
                label + " 指标条件");
        require(task.diamondCost() >= 0 && task.diamondCost() <= Integer.MAX_VALUE
                && (task.diamondCost() > 0) == (slot >= 16), label + " 钻石价格");
        if (slot == 1 || slot == 15 || slot == 17 || task.metric() == Metric.LOGIN) {
            require((slot == 1 || slot == 15 || slot == 17) && task.metric() == Metric.LOGIN && task.target() == 1,
                    label + " 登录目标");
        }
        if (slot == 2 || slot == 16 || task.metric() == Metric.TOTAL_RECHARGE) {
            require((slot == 2 || slot == 16) && task.metric() == Metric.TOTAL_RECHARGE
                    && task.target() == (slot == 2 ? RECHARGE_MINOR : DEAL_MINOR).get(dayIndex), label + " CNY 分门槛");
        }
        switch (expectedId) {
            case 84 -> require(task.rewards().equals(List.of(new Reward(2000004, 1))), label + " 四阶精灵");
            case 93 -> require(task.metric() == Metric.INFINITE_LEVEL && task.target() == 1, label + " 梦境原目标");
            case 951 -> require(task.rewards().equals(List.of(new Reward(20505009, 50))), label + " 金属大师碎片");
        }
    }

    /** 无条件的指标必须使用 0，禁止把未知条件降级为全量计数。 */
    private static boolean validCondition(Metric metric, int condition) {
        return switch (metric) {
            case SUMMON -> condition == 1 || condition == 3;
            case COMBINE_HERO, HAD_HIGH_STAR_HERO -> condition == 5 || condition == 6;
            case ACCEPT_TAVERN_TASK_STAR_HIGH -> condition == 4;
            case HAD_HIGH_LEVEL_HERO -> condition == 30 || condition == 100 || condition == 120;
            default -> condition == 0;
        };
    }

    /** 常规发奖允许批量英雄，018 额外对普通及固定星级整卡逐格限一，物品类型以服务端表为准。 */
    private static Set<Integer> wholeHeroCards(ObjectMapper mapper) {
        var cards = new HashSet<Integer>();
        try (var input = new ClassPathResource("gameplay/item.json").getInputStream()) {
            for (var row : mapper.readTree(input).path("rows")) {
                int type = row.path("type").asInt();
                if (type == 7 || type == 9) {
                    cards.add(row.path("idx").asInt());
                }
            }
        } catch (IOException failure) {
            throw new IllegalStateException("无法读取七日目标整卡配置", failure);
        }
        require(cards.contains(10505009) && !cards.contains(20505009), "金属大师整卡和碎片类型");
        return cards;
    }

    /** 同时调用发奖白名单与完整计划校验，任一组失败即阻止服务启动。 */
    private static void validatePlan(RewardGrantService grants, Set<Integer> wholeCards, List<Reward> plan, String label) {
        var items = plan.stream().map(Reward::itemId).toList();
        require(!items.isEmpty() && Set.copyOf(items).size() == items.size(), label + " 奖励为空或重复");
        for (var reward : plan) {
            require(!wholeCards.contains(reward.itemId()) || reward.quantity() == 1, label + " 禁止批量整卡");
        }
        try {
            grants.requireSupported(items);
            grants.requireSupportedPlan(plan);
        } catch (RuntimeException failure) {
            throw new IllegalStateException("七日目标奖励无效：" + label, failure);
        }
    }

    private static void require(boolean valid, String label) {
        if (!valid) {
            throw new IllegalStateException("七日目标规则无效：" + label);
        }
    }
}
