/** 诸神遗迹权威规则。启动时校验全部关卡及奖励能力，服务只接受已校验的 ID。 */
package com.funsgamex.mxzg.ruins;

import com.funsgamex.mxzg.hero.HeroGrantService;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.ObjectMapper;

@Component
final class GodRelicRules {
    record Guard(int idx, int team, int position, int templateId, int level, int star, int hpRate, int attackRate) {}
    record Target(int targetId, String type, int condition1, int condition2, int language) {}

    record Mission(int missionId, int chapter, int level, List<Integer> targets, List<Reward> firstReward,
                   List<Reward> reward, int requireFighting, List<Guard> guards) {
        Mission {
            targets = List.copyOf(targets);
            firstReward = List.copyOf(firstReward);
            reward = List.copyOf(reward);
            guards = List.copyOf(guards);
        }
    }

    record Chest(int rewardId, int chapter, int needStar, List<Reward> rewards) {
        Chest {
            rewards = List.copyOf(rewards);
        }
    }

    record Config(int freeCount, int buyLimit, int buyPrice, List<Integer> unlockStars,
                  List<Mission> missions, List<Chest> chests, List<Target> targets) {
        Config {
            unlockStars = List.copyOf(unlockStars);
            missions = List.copyOf(missions);
            chests = List.copyOf(chests);
            targets = List.copyOf(targets);
        }
    }

    private final Config config;

    /** 禁止字符串转数字、浮点截断、缺字段和未知字段。 */
    GodRelicRules(ObjectMapper mapper, HeroGrantService heroes, HeroGrowthRules growth,
                  RewardGrantService grants, @Value("classpath:gameplay/god-relic-rules.json") Resource source) {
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
            throw new IllegalStateException("无法读取诸神遗迹配置", error);
        }
        validate(heroes, growth, grants);
    }

    int freeCount() { return config.freeCount(); }

    int buyLimit() { return config.buyLimit(); }

    int buyPrice() { return config.buyPrice(); }

    int unlockStars(int chapter) { return config.unlockStars().get(chapter - 1); }

    List<Mission> missions() { return config.missions(); }

    List<Chest> chests() { return config.chests(); }

    Target target(int id) { return config.targets().get(id - 1); }

    Mission mission(int id) {
        return id < 1 || id > missions().size() ? null : missions().get(id - 1);
    }

    Chest chest(int id) {
        return id < 100100 || id > 110800 || id % 100 != 0 ? null : chests().get((id - 100100) / 100);
    }

    /** 源表固定每章十关，第十关第二波。守军走 NPC 成长，不能套玩家等级上限。 */
    private void validate(HeroGrantService heroes, HeroGrowthRules growth, RewardGrantService grants) {
        require(freeCount() == 2 && buyLimit() == 2 && buyPrice() == 100
                && config.unlockStars().size() == 36 && missions().size() == 360
                && chests().size() == 108 && config.targets().size() == 34, "总量或日次");
        for (int chapter = 1; chapter <= 36; chapter++) {
            require(unlockStars(chapter) == (chapter <= 3 ? 0 : (chapter - 1) * 20), "章节门槛");
        }
        for (int id = 1; id <= 34; id++) {
            require(target(id).equals(GodRelicTargets.definition(id)), "星级字典 " + id);
        }
        int index = 0;
        var active = new HashSet<Integer>();
        for (int id = 1; id <= 360; id++) {
            var row = mission(id);
            require(row.missionId() == id && row.chapter() == (id - 1) / 10 + 1 && row.level() == (id - 1) % 10 + 1
                    && row.requireFighting() > 0 && row.targets().size() == 3 && row.targets().getFirst() == 1
                    && new HashSet<>(row.targets()).size() == 3
                    && row.guards().size() == (id % 10 == 0 ? 12 : 6), "关卡 " + id);
            active.addAll(row.targets());
            var seats = new HashSet<Integer>();
            for (var guard : row.guards()) {
                require(guard.idx() == ++index && guard.team() == 1 + seats.size() / 6
                        && guard.position() >= 1 && guard.position() <= 8
                        && seats.add(guard.team() * 10 + guard.position())
                        && (guard.hpRate() == 10000 && Set.of(10000, 20000).contains(guard.attackRate())
                        || guard.hpRate() == 15000 && Set.of(20000, 30000, 40000).contains(guard.attackRate())),
                        "关卡守军 " + id);
                heroes.initialStar(guard.templateId());
                growth.stats(guard.templateId(), guard.star(), guard.level(), growth.npcStage(guard.level()));
            }
            for (var items : List.of(row.firstReward(), row.reward())) {
                require(items.stream().anyMatch(item -> item.itemId() == 901812 && item.quantity() > 0), "关卡奖励");
                grants.requireSupportedPlan(items);
            }
        }
        require(active.equals(Set.of(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 28, 29, 30, 31, 32, 33)), "生效目标");
        for (int i = 0; i < 108; i++) {
            int id = 100100 + i * 100;
            var row = chest(id);
            require(row.rewardId() == id && row.chapter() == i / 3 + 1 && row.needStar() == (1 + i % 3) * 10
                    && !row.rewards().isEmpty(), "星箱 " + id);
            grants.requireSupportedPlan(row.rewards());
        }
    }

    private static void require(boolean valid, String name) {
        if (!valid) {
            throw new IllegalStateException("诸神遗迹配置异常：" + name);
        }
    }
}
