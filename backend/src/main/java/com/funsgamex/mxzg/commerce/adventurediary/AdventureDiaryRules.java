/**
 * 029 冒险日记的只读权威规则。活动服务读取每日任务、分轮奖轨及排期参数，角色进度由活动服务持久化。
 */
package com.funsgamex.mxzg.commerce.adventurediary;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardPlanValidator;
import java.io.IOException;
import java.util.EnumSet;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;

@Component
public final class AdventureDiaryRules {
    private static final String RULES_PATH = "gameplay/commerce-adventure-diary-rules.json";
    private static final int TASKS_PER_DAY = 7;
    private static final List<Long> LEVEL_XP = List.of(30L, 80L, 140L, 205L, 275L, 350L, 430L, 515L);
    private static final List<Long> RECHARGE_MINOR = List.of(1500L, 3000L, 7800L, 15000L, 30000L, 45000L, 100000L);

    /** 配置任务类型，各自匹配同事务发布的可信玩法事实。 */
    public enum Kind {
        ACCEPT_TAVERN_TASK_STAR_HIGH, ARENA_CHALLENGE, CHALLENGE_CLAN_DUNGEON, CLAN_DONATE, COMBINE_EQUIP,
        DAILY_DUNGEON_CHALLENGE, FRIEND_GIFT, GET_HERO, GODDESS_LEVEL_UP, LOGIN, PASS_ADVEN, PROPHECY, QUICK_BATTLE,
        SUMMON, TOWER_CHALLENGE, WISH
    }

    /** target 为原表任务条件，零表示无条件限制，goal 为领取经验所需进度。 */
    public record Task(int id, Kind kind, int target, long goal, int xp, int titleKey) {
        /** 旧轮首日第七格仍为高级召唤，保留原任务编号、经验和标题。 */
        Task forLegacyRound() {
            return kind == Kind.PROPHECY ? new Task(id, Kind.SUMMON, 3, goal, xp, 53206) : this;
        }
    }

    /** id 为轮次内的档位，threshold 的单位为等级 XP 或 CNY 分。 */
    public record Tier(int id, long threshold, List<Reward> rewards) {
        public Tier {
            rewards = List.copyOf(rewards);
        }
    }

    private record Configuration(String version, int unlockLevel, int opensOnServerDay, int activeDays, int restDays,
                                 String currency, List<Round> rounds) {
        private Configuration {
            rounds = List.copyOf(rounds);
        }
    }

    private record Round(int roundId, List<List<Task>> days, List<Tier> levelTiers, List<Tier> rechargeTiers) {
        private Round {
            days = days.stream().map(List::copyOf).toList();
            levelTiers = List.copyOf(levelTiers);
            rechargeTiers = List.copyOf(rechargeTiers);
        }
    }

    private final Configuration config;

    /** 启动时加载唯一配置并校验所有直接奖励及开箱兑换分支。 */
    @Autowired
    public AdventureDiaryRules(ObjectMapper mapper, RewardPlanValidator validator) {
        this(mapper, validator, new ClassPathResource(RULES_PATH));
    }

    AdventureDiaryRules(ObjectMapper mapper, RewardPlanValidator validator, Resource resource) {
        config = read(mapper, resource);
        require(config != null && config.version() != null && config.version().matches("v108-[0-9a-f]{16}"), "版本");
        require(config.unlockLevel() == 13 && config.opensOnServerDay() == 8 && config.activeDays() == 7
                && config.restDays() == 14 && "CNY".equals(config.currency()) && config.rounds().size() == 8,
                "开放等级、排期、货币或轮次数");
        for (int index = 0; index < config.rounds().size(); index++) {
            int roundId = index + 1;
            Round round = round(roundId);
            require(round.roundId() == roundId && round.days().size() == config.activeDays(), "轮次 " + roundId);
            validateTasks(round);
            validateTiers(validator, round.levelTiers(), LEVEL_XP, roundId + " 轮等级奖");
            validateTiers(validator, round.rechargeTiers(), RECHARGE_MINOR, roundId + " 轮累充奖");
        }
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

    public int totalRounds() {
        return config.rounds().size();
    }

    public int maxLevel() {
        return LEVEL_XP.size();
    }

    public String currency() {
        return config.currency();
    }

    /** 返回指定轮和自然日的任务，顺序与原表槽位一致。 */
    public List<Task> tasks(int roundId, int dayIndex) {
        return round(roundId).days().get(dayIndex - 1);
    }

    /** 返回指定轮从低到高排列的等级奖励档位。 */
    public List<Tier> levelTiers(int roundId) {
        return round(roundId).levelTiers();
    }

    /** 返回指定轮从低到高排列的累充奖励档位。 */
    public List<Tier> rechargeTiers(int roundId) {
        return round(roundId).rechargeTiers();
    }

    private Round round(int roundId) {
        return config.rounds().get(roundId - 1);
    }

    private static void validateTasks(Round round) {
        int nextId = (round.roundId() - 1) * round.days().size() * TASKS_PER_DAY + 1;
        int prophecyId = nextId + TASKS_PER_DAY - 1;
        int availableXp = 0;
        for (List<Task> tasks : round.days()) {
            require(tasks.size() == TASKS_PER_DAY, "每日任务数 " + nextId);
            var kinds = EnumSet.noneOf(Kind.class);
            for (Task task : tasks) {
                require(task.id() == nextId && task.kind() != null && kinds.add(task.kind())
                        && task.target() == expectedTarget(task.kind()) && task.goal() > 0
                        && (task.xp() == 10 || task.xp() == 15) && task.titleKey() > 0, "任务 " + nextId);
                require((task.kind() == Kind.PROPHECY) == (task.id() == prophecyId), "先知召唤槽位 " + nextId);
                availableXp += task.xp();
                nextId++;
            }
        }
        require(availableXp > LEVEL_XP.getLast(), "满级经验容量不足 " + round.roundId());
    }

    private static int expectedTarget(Kind kind) {
        return switch (kind) {
            case ACCEPT_TAVERN_TASK_STAR_HIGH -> 4;
            case GET_HERO -> 5;
            case SUMMON -> 3;
            case WISH -> 1;
            default -> 0;
        };
    }

    private static void validateTiers(RewardPlanValidator validator, List<Tier> tiers, List<Long> thresholds,
                                      String description) {
        require(tiers.size() == thresholds.size(), description + "档位数");
        for (int index = 0; index < tiers.size(); index++) {
            Tier tier = tiers.get(index);
            require(tier.id() == index + 1 && tier.threshold() == thresholds.get(index), description + "门槛 " + tier.id());
            try {
                validator.requireSupported(tier.rewards());
            } catch (RuntimeException failure) {
                throw new IllegalStateException("冒险日记奖励无效：" + description + " " + tier.id(), failure);
            }
        }
    }

    private static Configuration read(ObjectMapper mapper, Resource resource) {
        try (var input = resource.getInputStream()) {
            return mapper.readerFor(Configuration.class)
                    .without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readValue(input);
        } catch (IOException failure) {
            throw new IllegalStateException("无法读取冒险日记规则", failure);
        }
    }

    private static void require(boolean valid, String description) {
        if (!valid) {
            throw new IllegalStateException("冒险日记规则无效：" + description);
        }
    }
}
