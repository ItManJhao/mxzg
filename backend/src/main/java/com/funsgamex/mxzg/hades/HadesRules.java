/** 冥域魔都服务端规则。启动校验两域层序、独立门票和共享扫荡报价，查询只返回不可变计划。 */
package com.funsgamex.mxzg.hades;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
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
public final class HadesRules {
    private static final int FLOORS_PER_DOMAIN = 12;

    /** floor 是每域的连续进度。showFloor 仅供难度页签内展示。 */
    public record Floor(int domain, int floor, int position, int templateId, int level, int star,
                        int hpRate, int attackRate, Reward cost, List<Reward> firstReward,
                        List<Reward> sweepReward, int difficulty, int showFloor, int battleName) {
        public Floor {
            firstReward = List.copyOf(firstReward);
            sweepReward = List.copyOf(sweepReward);
        }
    }

    private record Config(int requiredRoleLevel, int requiredWorldLevel, int roundLimit, String map,
                          List<Floor> floors, List<List<Reward>> sweepCosts) {
        Config {
            floors = List.copyOf(floors);
            sweepCosts = sweepCosts.stream().map(List::copyOf).toList();
        }
    }

    private final Config config;

    /** 启动时拒绝缺字段、未知字段和类型强转，避免读错票数或倍率后仍允许交易。 */
    public HadesRules(ObjectMapper mapper, @Value("classpath:gameplay/hades-rules.json") Resource source) {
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
            throw new IllegalStateException("无法读取冥域魔都规则", error);
        }
        validate();
    }

    public int requiredRoleLevel() { return config.requiredRoleLevel(); }

    public int requiredWorldLevel() { return config.requiredWorldLevel(); }

    public int maxFloor() { return FLOORS_PER_DOMAIN; }

    public int maxSweepCount() { return config.sweepCosts().size(); }

    public int roundLimit() { return config.roundLimit(); }

    /** 同时校验域和层，域一满层后不能越界读到域二的首层。 */
    public Floor floor(int domain, int floor) {
        if (domain < 1 || domain > 2 || floor < 1 || floor > maxFloor()) {
            throw new IllegalArgumentException("冥域关卡越界：" + domain + "/" + floor);
        }
        return config.floors().get((domain - 1) * maxFloor() + floor - 1);
    }

    /** 本次扫荡序号从 1 开始，两域共用同一日次。 */
    public List<Reward> sweepCost(int ordinal) {
        if (ordinal < 1 || ordinal > maxSweepCount()) {
            throw new IllegalArgumentException("冥域扫荡序号越界：" + ordinal);
        }
        return config.sweepCosts().get(ordinal - 1);
    }

    /** 取本域所有已过层，按照物品首次出现顺序汇总，避免难度切签影响产出。 */
    public List<Reward> sweepRewards(int domain, int passFloor) {
        floor(domain, passFloor);
        var totals = new LinkedHashMap<Integer, Long>();
        for (int number = 1; number <= passFloor; number++) {
            for (var item : floor(domain, number).sweepReward()) {
                totals.merge(item.itemId(), item.quantity(), Math::addExact);
            }
        }
        return totals.entrySet().stream().map(e -> new Reward(e.getKey(), e.getValue())).toList();
    }

    private void validate() {
        require(requiredRoleLevel() == 140 && requiredWorldLevel() == 1 && roundLimit() == 30
                && "map54".equals(config.map()) && config.floors().size() == 2 * maxFloor()
                && maxSweepCount() == 6, "门槛、战斗或数量");
        for (int domain = 1; domain <= 2; domain++) {
            for (int number = 1; number <= maxFloor(); number++) {
                validateFloor(domain, number);
            }
        }
        var first = new Reward(901826, 1);
        var second = new Reward(901827, 1);
        for (int i = 1; i <= maxSweepCount(); i++) {
            require(sweepCost(i).equals(i <= 3 ? List.of(first, second)
                    : List.of(first, second, new Reward(900002, 500))), "扫荡费用 " + i);
        }
    }

    /** 按原表层序校验守军、首通宝石和附箱，末层独发五级速度宝石。 */
    private void validateFloor(int domain, int number) {
        var row = floor(domain, number);
        int difficulty = number <= 6 ? 1 : 2;
        int display = (number - 1) % 6 + 1;
        String at = domain + "/" + number;
        require(row.domain() == domain && row.floor() == number && row.difficulty() == difficulty
                && row.showFloor() == display && row.battleName() == 6200 + difficulty * 10 + display
                && row.position() == 2 && row.templateId() == (domain == 1 ? 10701003 : 10701004)
                && row.level() == (difficulty == 1 ? 260 : 350) && row.star() == (difficulty == 1 ? 11 : 13)
                && row.hpRate() == 500000 + 400000 * (number - 1)
                && row.attackRate() == 10000 + 8000 * (number - 1), "守军 " + at);
        int gem = number == 12 ? 1031005 : 1031001 + (number - 1) / 3;
        int chest = (domain == 1 ? 904000 : 904100) + number;
        int extra = 904200 + domain + (difficulty - 1) * 2;
        require(row.cost().equals(new Reward(domain == 1 ? 901826 : 901827, difficulty))
                && row.firstReward().equals(List.of(new Reward(901904, 1), new Reward(gem, 1), new Reward(906201, 10)))
                && row.sweepReward().equals(List.of(new Reward(1031001, 1), new Reward(chest, 1), new Reward(extra, 1))),
                "门票或奖励 " + at);
    }

    private static void require(boolean valid, String reason) {
        if (!valid) {
            throw new IllegalStateException("冥域魔都配置异常：" + reason);
        }
    }
}
