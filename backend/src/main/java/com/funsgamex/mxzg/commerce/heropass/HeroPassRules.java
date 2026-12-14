/**
 * 英雄战令的只读权威配置。活动服务读取奖轨、任务和轮换参数，商品目录读取进阶报价。
 * 赛季进度、领奖状态、已冻结报价及发奖回执由业务服务持久化。
 */
package com.funsgamex.mxzg.commerce.heropass;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardPlanValidator;
import java.io.IOException;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;

@Component
public final class HeroPassRules {
    private static final String RULES_PATH = "gameplay/commerce-hero-pass-rules.json";
    private static final int PASS_XP_ITEM = 901806;

    /** 任务类型沿用 053 的配置键，由可信业务事实推进进度。 */
    public enum Kind {
        ACCEPT_TAVERN_TASK, ADVEN_GEM_BOX, ADVEN_LEVEL, ARENA_CHALLENGE_WIN, CHALLENGE_CLAN_DUNGEON,
        CLAN_DONATE, COMBINE_EQUIP, COMBINE_HERO, COMPLETE_TAVERN_TASK, DAILY_DUNGEON_CHALLENGE, DAY_ACTIVE,
        DUNGEON_CHALLENGE, FRIEND_GIFT, GEM_CONSUME, GEM_GAIN, GET_HERO, GODDESS_LEVEL_UP, GOLD_CONSUME,
        HERO_EXP_CONSUME, LOGIN, PROPHECY, QUICK_BATTLE, SUMMON, TOWER_CHALLENGE, WISH
    }

    /** 双轨奖励都按源表顺序保存，36～40 级免费轨为空列表。 */
    public record Tier(int level, List<Reward> freeRewards, List<Reward> premiumRewards) {
        public Tier {
            freeRewards = List.copyOf(freeRewards);
            premiumRewards = List.copyOf(premiumRewards);
        }
    }

    /** target 为原任务条件，零表示不限，goal 为领取经验所需的目标进度。 */
    public record Task(int id, Kind kind, int target, long goal, int xp) {
        /** 旧赛季只替换先知槽位，沿用原来的任务编号、进度和经验。 */
        Task forLegacySeason() {
            return kind == Kind.PROPHECY ? new Task(id, Kind.SUMMON, 0, goal, xp) : this;
        }
    }

    private record Configuration(String version, int unlockLevel, int opensOnServerDay, int seasonDays,
                                 int maxLevel, int xpPerLevel, int diamondPerLevel, String premiumProductId,
                                 int premiumSkuId, long premiumPriceMinor, String premiumCurrency,
                                 int premiumBonusXp, int dailyBonusXp, List<Reward> premiumImmediateRewards,
                                 List<Turn> turns) {
        private Configuration {
            premiumImmediateRewards = List.copyOf(premiumImmediateRewards);
            turns = List.copyOf(turns);
        }
    }

    private record Turn(int turnIndex, List<Reward> premiumPreviewRewards, List<Tier> tiers,
                        List<List<Task>> dailyGroups, List<List<Task>> weeklyGroups, List<Task> seasonTasks) {
        private Turn {
            premiumPreviewRewards = List.copyOf(premiumPreviewRewards);
            tiers = List.copyOf(tiers);
            dailyGroups = dailyGroups.stream().map(List::copyOf).toList();
            weeklyGroups = weeklyGroups.stream().map(List::copyOf).toList();
            seasonTasks = List.copyOf(seasonTasks);
        }
    }

    private final Configuration config;

    /** 启动时加载唯一配置并检查全部有效直接奖励及开箱兑换分支。 */
    @Autowired
    public HeroPassRules(ObjectMapper mapper, RewardPlanValidator validator) {
        this(mapper, validator, new ClassPathResource(RULES_PATH));
    }

    HeroPassRules(ObjectMapper mapper, RewardPlanValidator validator, Resource resource) {
        config = read(mapper, resource);
        require(config != null && config.version() != null && config.version().matches("v107-[0-9a-f]{16}"), "版本");
        require(config.unlockLevel() == 10 && config.opensOnServerDay() == 8 && config.seasonDays() == 30
                && config.maxLevel() == 40 && config.xpPerLevel() == 1000 && config.diamondPerLevel() == 600,
                "开放、赛季或买级参数");
        require("hero_pass_premium".equals(config.premiumProductId()) && config.premiumSkuId() == 2005
                && config.premiumPriceMinor() == 19_800 && "CNY".equals(config.premiumCurrency())
                && config.premiumBonusXp() == 3000 && config.dailyBonusXp() == 100
                && config.premiumImmediateRewards().equals(List.of(new Reward(900002, 3960), new Reward(950006, 50))),
                "进阶 SKU、经验或即得奖励");
        validateRewards(validator, config.premiumImmediateRewards(), "进阶即得奖励");
        require(config.turns().size() == 2, "缺少第 1 或第 2 轮配置");
        for (int index = 0; index < config.turns().size(); index++) {
            validateTurn(validator, config.turns().get(index), index + 1);
        }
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

    public int seasonDays() {
        return config.seasonDays();
    }

    public int maxLevel() {
        return config.maxLevel();
    }

    public int xpPerLevel() {
        return config.xpPerLevel();
    }

    public int diamondPerLevel() {
        return config.diamondPerLevel();
    }

    public String premiumProductId() {
        return config.premiumProductId();
    }

    public int premiumSkuId() {
        return config.premiumSkuId();
    }

    public long premiumPriceMinor() {
        return config.premiumPriceMinor();
    }

    public String premiumCurrency() {
        return config.premiumCurrency();
    }

    public int premiumBonusXp() {
        return config.premiumBonusXp();
    }

    public int dailyBonusXp() {
        return config.dailyBonusXp();
    }

    public List<Reward> premiumImmediateRewards() {
        return config.premiumImmediateRewards();
    }

    /** 返回指定轮次的进阶说明奖品，实际购买即得奖励由独立规则提供。 */
    public List<Reward> premiumPreviewRewards(int turnIndex) {
        return turn(turnIndex).premiumPreviewRewards();
    }

    /** 按等级升序返回指定轮次的四十档双轨奖励。 */
    public List<Tier> tiers(int turnIndex) {
        return turn(turnIndex).tiers();
    }

    /** 返回指定轮次和每日组的任务，轮次和组均从 1 开始。 */
    public List<Task> dailyTasks(int turnIndex, int group) {
        return turn(turnIndex).dailyGroups().get(group - 1);
    }

    /** 返回指定轮次和每周组的任务，轮次和组均从 1 开始。 */
    public List<Task> weeklyTasks(int turnIndex, int group) {
        return turn(turnIndex).weeklyGroups().get(group - 1);
    }

    /** 返回本轮赛季开放期间持续累计的整季任务。 */
    public List<Task> seasonTasks(int turnIndex) {
        return turn(turnIndex).seasonTasks();
    }

    private Turn turn(int turnIndex) {
        return config.turns().get(turnIndex - 1);
    }

    /** 保留源表奖轨和任务序号，同时防止运行配置把手领经验装成库存奖励。 */
    private void validateTurn(RewardPlanValidator validator, Turn turn, int turnIndex) {
        require(turn.turnIndex() == turnIndex && turn.tiers().size() == config.maxLevel(), "轮次或等级档位");
        validateRewards(validator, turn.premiumPreviewRewards(), "进阶预览奖励轮次 " + turnIndex);
        for (int index = 0; index < turn.tiers().size(); index++) {
            int level = index + 1;
            var tier = turn.tiers().get(index);
            String tierKey = turnIndex + "/" + level;
            require(tier.level() == level && tier.freeRewards().isEmpty() == (level > 35), "等级或空奖轨 " + tierKey);
            if (!tier.freeRewards().isEmpty()) {
                validateRewards(validator, tier.freeRewards(), "免费轨 " + tierKey);
            }
            validateRewards(validator, tier.premiumRewards(), "进阶轨 " + tierKey);
        }
        require(turn.dailyGroups().size() == 10 && turn.weeklyGroups().size() == 4, "每日或每周轮换组");
        int nextTaskId = (turnIndex - 1) * 84 + 1;
        for (var tasks : turn.dailyGroups()) {
            nextTaskId = validateTasks(tasks, nextTaskId, 5, 800);
        }
        for (var tasks : turn.weeklyGroups()) {
            nextTaskId = validateTasks(tasks, nextTaskId, 6, 2800);
        }
        validateTasks(turn.seasonTasks(), nextTaskId, 10, 20_000);
    }

    private static int validateTasks(List<Task> tasks, int nextId, int count, int expectedXp) {
        require(tasks.size() == count, "任务组数量 " + nextId);
        int totalXp = 0;
        for (var task : tasks) {
            require(task.id() == nextId && task.kind() != null && task.target() >= 0 && task.goal() > 0
                    && task.xp() > 0 && task.xp() <= expectedXp, "任务字段或顺序 " + nextId);
            require((task.kind() == Kind.PROPHECY) == (task.id() == 32 || task.id() == 116), "先知召唤槽位 " + nextId);
            totalXp += task.xp();
            nextId++;
        }
        require(totalXp == expectedXp, "任务组经验 " + (nextId - count));
        return nextId;
    }

    private static void validateRewards(RewardPlanValidator validator, List<Reward> rewards, String description) {
        require(rewards.stream().noneMatch(reward -> reward.itemId() == PASS_XP_ITEM), "专属经验进入奖励 " + description);
        try {
            validator.requireSupported(rewards);
        } catch (RuntimeException failure) {
            throw new IllegalStateException("英雄战令奖励无效：" + description, failure);
        }
    }

    private static Configuration read(ObjectMapper mapper, Resource resource) {
        try (var input = resource.getInputStream()) {
            return mapper.readerFor(Configuration.class)
                    .without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readValue(input);
        } catch (IOException failure) {
            throw new IllegalStateException("无法读取英雄战令规则", failure);
        }
    }

    private static void require(boolean valid, String description) {
        if (!valid) {
            throw new IllegalStateException("英雄战令规则无效：" + description);
        }
    }
}
