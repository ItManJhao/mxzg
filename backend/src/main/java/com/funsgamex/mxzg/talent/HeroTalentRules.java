/** 天赋槽位与逐级结算表。满级只认天赋表是否存在下一级，不取英雄技能表残留的高等级。 */
package com.funsgamex.mxzg.talent;

import java.io.IOException;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.ObjectMapper;

@Component
public final class HeroTalentRules {
    public record Entry(int skillType, int level, int stoneItemId, int stoneCount,
                        int manaCost, int diamondCost, int manaRefund) {}

    private record Config(List<Integer> unlockStars, List<Entry> entries) {}

    private final Config config;

    /** 连续核对 49 个技能族各自的三级材料、遗忘消耗与返还。 */
    public HeroTalentRules(ObjectMapper mapper, @Value("classpath:gameplay/hero-talent-rules.json") Resource source) {
        config = read(mapper, source, Config.class);
        if (!List.of(6, 11).equals(config.unlockStars()) || config.entries().size() != 147) {
            throw new IllegalStateException("天赋解锁星级或技能总数错误");
        }
        for (int i = 0; i < config.entries().size(); i++) {
            int family = i / 3 + 1;
            int skill = 150000001 + family * 10000;
            int stone = 920000 + family;
            var expected = switch (i % 3) {
                case 0 -> new Entry(skill, 1, stone, 1, 0, 100, 1375);
                case 1 -> new Entry(skill, 2, stone, 3, 10000, 200, 10500);
                default -> new Entry(skill, 3, stone, 5, 20000, 500, 28500);
            };
            if (!expected.equals(config.entries().get(i))) {
                throw new IllegalStateException("天赋技能等级或消耗返还错误，编号 " + (i + 1));
            }
        }
    }

    public int unlockStar(int slot) {
        return config.unlockStars().get(slot - 1);
    }

    /** 返回指定等级的精确报价，非法技能、近似编号或越界等级均视为不存在。 */
    public Entry find(int skillType, int level) {
        if (level < 1 || level > 3 || skillType < 150010001 || skillType > 150490001) {
            return null;
        }
        var entry = config.entries().get((skillType - 150010001) / 10000 * 3 + level - 1);
        return entry.skillType() == skillType ? entry : null;
    }

    /** 技能店和天赋共用严格的整数配置格式，拒绝隐式截断、漏字段及多余字段。 */
    static <T> T read(ObjectMapper mapper, Resource source, Class<T> type) {
        try (var input = source.getInputStream()) {
            return mapper.rebuild().disable(MapperFeature.ALLOW_COERCION_OF_SCALARS).build()
                    .readerFor(type).without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .with(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES,
                            DeserializationFeature.FAIL_ON_NULL_CREATOR_PROPERTIES,
                            DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES,
                            DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES,
                            DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readValue(input);
        } catch (IOException error) {
            throw new IllegalStateException("无法读取天赋配置 " + source.getDescription(), error);
        }
    }
}
