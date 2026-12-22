/** 月神庇护所权威规则。启动时逐行核验成长与发奖能力，造层、战斗和结算仅读此配置。 */
package com.funsgamex.mxzg.shelter;

import com.funsgamex.mxzg.hero.HeroGrantService;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.ToIntFunction;
import java.util.random.RandomGenerator;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.ObjectMapper;

@Component
final class ShelterRules {
    record Guard(int idx, int floor, int bossIndex, int templateId, int level, int star, int power, int multiplier) {}
    record Event(int eventId, int weight, int guarantee, int limit) {}
    record Buff(int attr, int value, int weight) {}
    record Drop(int eventId, Reward reward, int weight) {}
    record Offer(int configId, Reward reward, int cost, int discount, int weight) {}
    record KillReward(int idx, int winTimes, List<Reward> rewards) {
        KillReward {
            rewards = List.copyOf(rewards);
        }
    }

    record Config(int requiredLevel, int roundDays, int resetFloors, int medicineLimit, int healing,
                  int goldBase, int goldStep, Reward stone, List<Guard> guards, List<Event> events,
                  List<Drop> drops, List<Buff> buffs, List<KillReward> killRewards, List<Offer> offers) {
        Config {
            guards = List.copyOf(guards);
            events = List.copyOf(events);
            drops = List.copyOf(drops);
            buffs = List.copyOf(buffs);
            killRewards = List.copyOf(killRewards);
            offers = List.copyOf(offers);
        }
    }

    private final Config config;
    private final Map<Integer, List<Drop>> pools;

    /** 禁止配置缺字段、隐式类型转换、浮点截断及多余字段。 */
    ShelterRules(ObjectMapper mapper, HeroGrantService heroes, HeroGrowthRules growth, RewardGrantService grants,
                 @Value("classpath:gameplay/shelter-rules.json") Resource source) {
        try (var input = source.getInputStream()) {
            config = mapper.rebuild().disable(MapperFeature.ALLOW_COERCION_OF_SCALARS).build()
                    .readerFor(Config.class).without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .with(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES,
                            DeserializationFeature.FAIL_ON_NULL_CREATOR_PROPERTIES,
                            DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES,
                            DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES,
                            DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readValue(input);
        } catch (IOException error) {
            throw new IllegalStateException("无法读取月神庇护所规则", error);
        }
        pools = config.drops().stream().collect(Collectors.groupingBy(Drop::eventId, Collectors.toUnmodifiableList()));
        validateSettings(mapper);
        validateGuards(heroes, growth);
        validateEvents();
        validateDrops(grants);
        validateRewards(grants);
    }

    Config config() {
        return config;
    }

    /** 只接受当前层的五个编号，越界序号不能绕到前后层。 */
    Guard guard(int floor, int bossIndex) {
        if (floor < 1 || floor > 200 || bossIndex < 1 || bossIndex > 5) {
            throw new IllegalArgumentException("庇护所守军位置非法");
        }
        return config.guards().get((floor - 1) * 5 + bossIndex - 1);
    }

    KillReward killReward(int winTimes) {
        return config.killRewards().stream().filter(row -> row.winTimes() == winTimes).findFirst().orElse(null);
    }

    Offer offer(int configId) {
        return config.offers().get(configId - 1);
    }

    /** 三格商人和召唤券逐件独立抽取，命中商品仍保留在池中。 */
    Offer drawOffer(RandomGenerator random) {
        return draw(config.offers(), Offer::weight, random);
    }

    /** 箱子、增益和资源的内容随地图冻结，后续领取不重新抽样。 */
    Reward drawReward(int event, int floor, RandomGenerator random) {
        return switch (event) {
            case 100, 106, 108 -> null;
            case 101 -> new Reward(900001, config.goldBase() + config.goldStep() * (floor - 1L));
            case 102 -> config.stone();
            case 104 -> new Reward(901601, 1);
            case 109 -> new Reward(901604, 1);
            default -> draw(pools.get(event), Drop::weight, random).reward();
        };
    }

    /** 保底池和常规池共用整数票段，按当前候选重新计算分母。 */
    static <T> T draw(List<T> pool, ToIntFunction<T> weight, RandomGenerator random) {
        int ticket = random.nextInt(pool.stream().mapToInt(weight).sum());
        for (T row : pool) {
            ticket -= weight.applyAsInt(row);
            if (ticket < 0) {
                return row;
            }
        }
        throw new IllegalStateException("庇护所候选权重不完整");
    }

    /** 对照打包的公共表，避免导出文件与实际生效的等级门槛、轮次或药品规则分离。 */
    private void validateSettings(ObjectMapper mapper) {
        var gates = rows(mapper, "opencondition").valueStream()
                .filter(row -> "main_dungeon".equals(row.path("atom").asString())).toList();
        require(gates.size() == 1, "入口");
        var gate = gates.getFirst();
        require(config.requiredLevel() == 50 && integer(gate, "open") == 1 && integer(gate, "condition_type") == 1
                && integer(gate, "condition_value") == config.requiredLevel() && integer(gate, "world_level") == 1
                && integer(gate, "open_server_day") == 0, "开放条件");
        require(config.roundDays() == 2 && config.resetFloors() == 5
                && config.healing() == 5000 && config.medicineLimit() == 5, "轮次或药品");
        var expected = Map.of("shelter_last_day", config.roundDays(), "shelter_level_reset_num", config.resetFloors(),
                "shelter_healing", config.healing(), "shelter_item_use_limit", config.medicineLimit());
        var values = new HashMap<String, Integer>();
        for (var row : rows(mapper, "system")) {
            String key = row.path("key").asString();
            if (expected.containsKey(key)) {
                require(values.put(key, integer(row, "value")) == null, "系统参数重复 " + key);
            }
        }
        require(values.equals(expected), "系统参数");
    }

    private static JsonNode rows(ObjectMapper mapper, String table) {
        try (var input = ShelterRules.class.getResourceAsStream("/gameplay/" + table + ".json")) {
            require(input != null, table);
            return mapper.readTree(input).path("rows");
        } catch (IOException error) {
            throw new IllegalStateException("庇护所读取失败 " + table, error);
        }
    }

    private static int integer(JsonNode row, String key) {
        var value = row.path(key);
        require(value.isIntegralNumber() && value.canConvertToInt(), key);
        return value.asInt();
    }

    /** NPC 等阶按等级推导，不套用可养成英雄的星级等级上限。 */
    private void validateGuards(HeroGrantService heroes, HeroGrowthRules growth) {
        require(config.guards().size() == 1000, "守军数量");
        for (int i = 0; i < config.guards().size(); i++) {
            var row = config.guards().get(i);
            int floor = i / 5 + 1;
            require(row.idx() == i + 1 && row.floor() == floor && row.bossIndex() == i % 5 + 1
                    && row.level() > 0 && row.star() > 0 && row.power() == 30000 + 500 * i
                    && row.multiplier() == 15000 + 1000 * Math.max(floor - 100, 0), "守军 " + (i + 1));
            heroes.initialStar(row.templateId());
            growth.stats(row.templateId(), row.star(), row.level(), growth.npcStage(row.level()));
        }
    }

    /** 钥匙箱只有配对生成路径，不能独立参与抽取或触发保底。 */
    private void validateEvents() {
        int[] weights = {2300, 1900, 1000, 500, 250, 0, 1000, 550, 700, 250, 250, 450, 250, 225, 250, 125};
        int[] guarantees = {4, 5, 10, 20, 40, 0, 10, 18, 14, 40, 40, 22, 40, 44, 40, 80};
        int[] limits = {6, 5, 3, 2, 1, 1, 2, 2, 2, 1, 1, 2, 1, 1, 1, 2};
        require(config.events().size() == weights.length, "事件数量");
        for (int i = 0; i < weights.length; i++) {
            var expected = new Event(100 + i, weights[i], guarantees[i], limits[i]);
            require(expected.equals(config.events().get(i)), "事件 " + expected.eventId());
        }
        int[] attrs = {102, 201, 207, 270, 291, 202};
        require(config.buffs().size() == attrs.length, "增益数量");
        for (int i = 0; i < attrs.length; i++) {
            require(new Buff(attrs[i], 50, 1000).equals(config.buffs().get(i)), "增益 " + attrs[i]);
        }
    }

    /** 即使奖励本身合法，也不能把某种箱子的货币或权重串到另一种事件。 */
    private void validateDrops(RewardGrantService grants) {
        require(config.goldBase() == 30000 && config.goldStep() == 500
                && new Reward(901501, 2).equals(config.stone()), "金币或羁绊之力");
        grants.requireSupportedPlan(List.of(new Reward(900001, config.goldBase()), config.stone()));
        require(pools.size() == 9, "事件池数量");
        requirePool(103, 901401, new int[]{50, 80, 100, 120, 150}, new int[]{1500, 2000, 3000, 2000, 1500});
        requirePool(107, 901602, new int[]{1}, new int[]{1000});
        requirePool(115, 901603, new int[]{1}, new int[]{1000});
        var keyBoxes = pools.getOrDefault(105, List.of());
        require(keyBoxes.size() == 4, "钥匙箱数量");
        for (int i = 0; i < keyBoxes.size(); i++) {
            var expected = new Drop(105, new Reward(20005000 + i * 100000, 2), 1000);
            require(expected.equals(keyBoxes.get(i)), "钥匙箱 " + i);
        }
        for (int event = 110; event <= 114; event++) {
            var expected = List.of(
                    new Drop(event, new Reward(900701, 1), 5000),
                    new Drop(event, new Reward(900701, 2), 2500),
                    new Drop(event, new Reward(900001, 88888), 1500),
                    new Drop(event, new Reward(900001, 100000), 1000));
            require(expected.equals(pools.get(event)), "免费箱 " + event);
        }
        for (var drop : config.drops()) {
            if (drop.eventId() != 107 && drop.eventId() != 115) {
                grants.requireSupportedPlan(List.of(drop.reward()));
            }
        }
    }

    private void requirePool(int id, int itemId, int[] quantities, int[] weights) {
        var pool = pools.getOrDefault(id, List.of());
        require(pool.size() == quantities.length, "事件池大小 " + id);
        for (int i = 0; i < quantities.length; i++) {
            var expected = new Drop(id, new Reward(itemId, quantities[i]), weights[i]);
            require(expected.equals(pool.get(i)), "事件池 " + id);
        }
    }

    /** 击杀奖励按阈值取整档，商人配置价格就是实扣钻石数。 */
    private void validateRewards(RewardGrantService grants) {
        int[] wins = {5, 10, 15, 20, 30};
        int[] gold = {50000, 80000, 120000, 160000, 200000};
        require(config.killRewards().size() == wins.length, "击杀奖励数量");
        for (int i = 0; i < wins.length; i++) {
            var items = List.of(new Reward(901501, (i + 1) * 10L), new Reward(900001, gold[i]));
            var expected = new KillReward(100100 + 100 * i, wins[i], items);
            require(expected.equals(config.killRewards().get(i)), "击杀奖励 " + wins[i]);
            grants.requireSupportedPlan(items);
        }
        require(config.offers().size() == 22, "商人商品数量");
        int total = 0;
        for (int id = 1; id <= config.offers().size(); id++) {
            var offer = offer(id);
            require(offer.configId() == id && offer.cost() > 0 && offer.discount() > 0
                    && offer.discount() <= 100 && offer.weight() > 0, "商人商品 " + id);
            grants.requireSupportedPlan(List.of(offer.reward()));
            total = Math.addExact(total, offer.weight());
        }
        require(total == 834, "商人商品权重");
    }

    private static void require(boolean ok, String reason) {
        if (!ok) {
            throw new IllegalStateException("庇护所配置错误 " + reason);
        }
    }
}
