/** 时空魔塔的同源配置与胜利推进算法。服务在角色锁内决定能否挑战，周榜资格由结算器判断。 */
package com.funsgamex.mxzg.timetower;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.ObjectMapper;

@Component
public final class TimeTowerRules {
    record Guard(int id, int position, int templateId, int level, int star, int hpRate, int attackRate) {}

    private record Mission(int mission, int lv, int type, int heroTemplateId, int heroStar, int requiredJewelStars,
                           List<Reward> rewards, List<Guard> guards) {
        Mission {
            rewards = List.copyOf(rewards);
            guards = List.copyOf(guards);
        }
    }

    private record Mark(int mark, int first, int last) {}

    private record Rank(int first, int last, List<Reward> rewards) {
        Rank {
            rewards = List.copyOf(rewards);
        }
    }

    private record Config(int requiredRoleLevel, int requiredWorldLevel, int shopLevel, int roundLimit, String map,
                          String openTime, String endTime, int maxHearts, int limit, int titleLangId, int contentLangId,
                          List<Mark> marks, List<Rank> ranks, List<Mission> missions) {}

    /** jumpedToMission 始终是最后通关关号，回执拆列两组奖，入包只使用合并后的总奖。 */
    public record Progress(int mark, int jumpedToMission, int jumpedCount, List<Integer> marks,
                           List<Reward> rewards, List<Reward> jumpRewards, List<Reward> totalRewards) {}

    private final Config config;

    /** 服务启动即拒绝配置缺列、类型错误和不连续的关卡，避免带病结算。 */
    public TimeTowerRules(ObjectMapper mapper, @Value("classpath:gameplay/time-tower-rules.json") Resource source) {
        try (var input = source.getInputStream()) {
            config = mapper.rebuild().disable(MapperFeature.ALLOW_COERCION_OF_SCALARS).build()
                    .readerFor(Config.class).without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .with(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES,
                            DeserializationFeature.FAIL_ON_NULL_CREATOR_PROPERTIES,
                            DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES,
                            DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES,
                            DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readValue(input);
        } catch (IOException | JacksonException error) {
            throw new IllegalStateException("无法读取时空魔塔规则", error);
        }
        validate();
    }

    public int requiredRoleLevel() { return config.requiredRoleLevel(); }

    public int requiredWorldLevel() { return config.requiredWorldLevel(); }

    public int maxHearts() { return config.maxHearts(); }

    public int roundLimit() { return config.roundLimit(); }

    public int limit() { return config.limit(); }

    public int titleLangId() { return config.titleLangId(); }

    public int contentLangId() { return config.contentLangId(); }

    public LocalTime closingTime() {
        var parts = config.endTime().split("_");
        return LocalTime.of(Integer.parseInt(parts[1]), Integer.parseInt(parts[2]), Integer.parseInt(parts[3]));
    }

    /** 通关末层后无下一关，只在状态展示时将其门槛置零。 */
    public int requiredJewelStars(int mission) {
        return mission == limit() + 1 ? 0 : floor(mission).requiredJewelStars();
    }

    List<Guard> guards(int mission) {
        return floor(mission).guards();
    }

    public List<Reward> rewards(int mission) {
        return floor(mission).rewards();
    }

    /** 旧服把所有合格的千名外玩家按 1001 名发参与奖，表中第十档上界不截断资格。 */
    public List<Reward> rankRewards(int rank) {
        if (rank < 1) {
            throw new IllegalArgumentException("时空魔塔排名无效");
        }
        int target = Math.min(rank, 1001);
        return config.ranks().stream().filter(row -> row.first() <= target && target <= row.last())
                .findFirst().orElseThrow().rewards();
    }

    /** 全关卡和周榜奖共用已注册的发放渠道。 */
    public void validateRewards(RewardGrantService grants) {
        var ids = new HashSet<Integer>();
        config.missions().forEach(mission -> mission.rewards().forEach(reward -> ids.add(reward.itemId())));
        config.ranks().forEach(rank -> rank.rewards().forEach(reward -> ids.add(reward.itemId())));
        grants.requireSupported(ids);
    }

    /** 仅胜利结算调用。首档可连跳普通关，首领本身不评分也不触发跳关。 */
    public Progress advance(int mission, int rounds, List<Integer> marks) {
        if (rounds < 1 || rounds > roundLimit()) {
            throw new IllegalArgumentException("时空魔塔战报回合数无效");
        }
        var current = floor(mission);
        int mark = current.type() == 1 ? config.marks().stream()
                .filter(row -> rounds >= row.first() && rounds <= row.last())
                .findFirst().orElseThrow().mark() : 0;
        int last = mission;
        var skipped = new ArrayList<Reward>();
        while (mark == 1 && last < limit() && floor(last + 1).type() == 1) {
            last++;
            skipped.addAll(rewards(last));
        }
        // 评分是否保留取决于落点与下一关，不取决于起跳关。
        var nextMarks = new ArrayList<>(marks);
        if (last < limit() && floor(last).lv() != floor(last + 1).lv()) {
            nextMarks.clear();
        } else if (mark > 0) {
            nextMarks.add(mark);
        }
        var total = new ArrayList<>(current.rewards());
        total.addAll(skipped);
        return new Progress(mark, last, last - mission, List.copyOf(nextMarks),
                current.rewards(), combine(skipped), combine(total));
    }

    private static List<Reward> combine(List<Reward> rewards) {
        var totals = new LinkedHashMap<Integer, Long>();
        for (var reward : rewards) {
            totals.merge(reward.itemId(), reward.quantity(), Math::addExact);
        }
        return totals.entrySet().stream().map(entry -> new Reward(entry.getKey(), entry.getValue())).toList();
    }

    private Mission floor(int mission) {
        if (mission < 1 || mission > limit()) {
            throw new IllegalArgumentException("时空魔塔关号无效");
        }
        return config.missions().get(mission - 1);
    }

    /** 关号、站位、门槛和奖励都要在第一次发奖前闭合，尤其 721 关必须拦住自动跳关。 */
    private void validate() {
        require(requiredRoleLevel() == 95 && requiredWorldLevel() == 1 && config.shopLevel() == 80
                && roundLimit() == 15 && maxHearts() == 3 && limit() == 1000 && config.missions().size() == limit()
                && config.map().equals("map41") && config.openTime().equals("1_0_0_0") && config.endTime().equals("7_23_30_0")
                && titleLangId() == 990000621 && contentLangId() == 990000622, "基础参数");
        require(config.marks().equals(List.of(new Mark(1, 1, 3), new Mark(2, 4, 5), new Mark(3, 6, 7),
                new Mark(4, 8, 9), new Mark(5, 10, roundLimit()))), "评分档位");
        require(config.ranks().size() == 10 && config.ranks().getLast().first() == 1001, "排名档位");
        int next = 1;
        for (var rank : config.ranks()) {
            require(rank.first() == next && rank.last() >= next, "排名区间");
            next = rank.last() + 1;
            checkAmounts(rank.rewards());
        }
        var ids = new HashSet<Integer>();
        for (int mission = 1; mission <= limit(); mission++) {
            var row = floor(mission);
            require(row.mission() == mission && row.lv() > 0 && row.type() == (mission % 7 == 0 ? 2 : 1)
                    && row.requiredJewelStars() == (mission >= 722 ? 25 : 0) && row.guards().size() == 6, "关卡 " + mission);
            var positions = new HashSet<Integer>();
            for (var guard : row.guards()) {
                require(guard.id() > 0 && ids.add(guard.id()) && positions.add(guard.position())
                        && guard.position() >= 1 && guard.position() <= 8 && guard.templateId() > 0 && guard.level() > 0
                        && guard.star() > 0 && guard.star() <= 14 && guard.hpRate() > 0 && guard.attackRate() > 0,
                        "守军 " + guard.id());
            }
            checkAmounts(row.rewards());
        }
    }

    private static void checkAmounts(List<Reward> rewards) {
        require(!rewards.isEmpty() && rewards.stream().allMatch(r -> r.itemId() > 0 && r.quantity() > 0), "奖励");
    }

    private static void require(boolean valid, String part) {
        if (!valid) {
            throw new IllegalStateException("时空魔塔配置无效：" + part);
        }
    }
}
