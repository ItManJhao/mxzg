/**
 * 公会战胜负邮件、获胜公告和宝箱掉落配置。
 * 由旧策划表生成，结算服务使用相同档位冻结邮件并按原权重独立抽取宝箱。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
final class GuildWarRewardRules {
    /** 原赛果编号，宝箱外观与邮件档位都按此区分。 */
    static final int WIN = 1;
    /** 原赛果编号，双方打平时也各自使用失败档。 */
    static final int LOSE = 2;

    /** 宝箱掉落权重与唯一附件，重复附件在不同原表行中保留各自权重。 */
    record Box(int weight, Reward reward) {}

    /** 某个胜负档位的原邮件文案、附件和可重复独立抽取的宝箱池。 */
    record Outcome(int kind, String title, String content, List<Reward> rewards, List<Box> boxes) {
        /** 冻结经配置系统读取的物品明细。 */
        Outcome {
            rewards = List.copyOf(rewards);
            boxes = List.copyOf(boxes);
        }

        /** 在实际权重之和范围内独立抽取一项，同一奖励可能被多名成员抽到。 */
        Reward roll(Random random) {
            int total = boxes.stream().map(Box::weight).reduce(0, Math::addExact);
            int draw = random.nextInt(total);
            for (Box box : boxes) {
                if (draw < box.weight()) {
                    return box.reward();
                }
                draw -= box.weight();
            }
            throw new IllegalStateException("公会战宝箱权重配置不完整");
        }
    }

    /** 发行时由策划表生成的文案与两档配置。 */
    private record Config(int noticeId, String winNotice, List<Outcome> outcomes) {}

    /** 按原赛果编号查找经过物品支持检查的档位。 */
    private final Map<Integer, Outcome> outcomes;
    /** 公会频道获胜公告采用原编号，客户端可使用固定表现。 */
    final int noticeId;
    /** 确认无需占位参数的获胜聊天公告。 */
    final String winNotice;

    /** 缺失胜负档位或物品不受发奖支持时拒绝启动。 */
    GuildWarRewardRules(ObjectMapper mapper, RewardGrantService grants) {
        try (var input = getClass().getResourceAsStream("/gameplay/guild-war-reward-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("缺少公会战奖励规则");
            }
            var config = mapper.readValue(input, Config.class);
            noticeId = config.noticeId();
            winNotice = config.winNotice();
            outcomes = config.outcomes().stream().collect(Collectors.toUnmodifiableMap(Outcome::kind, Function.identity()));
        } catch (IOException failure) {
            throw new IllegalStateException("公会战奖励规则读取失败", failure);
        }
        if (noticeId <= 0 || winNotice.isBlank() || outcomes.size() != 2
                || !outcomes.containsKey(WIN) || !outcomes.containsKey(LOSE)) {
            throw new IllegalStateException("公会战奖励规则缺少胜负档位或获胜公告");
        }
        for (var tier : outcomes.values()) {
            if (tier.title().isBlank() || tier.content().isBlank() || tier.rewards().isEmpty()
                    || tier.boxes().isEmpty() || tier.boxes().stream().anyMatch(box -> box.weight() <= 0)) {
                throw new IllegalStateException("公会战奖励规则缺少邮件附件或宝箱权重");
            }
            var items = Stream.concat(tier.rewards().stream(), tier.boxes().stream().map(Box::reward)).toList();
            if (items.stream().anyMatch(item -> item.itemId() <= 0 || item.quantity() <= 0)) {
                throw new IllegalStateException("公会战奖励物品或数量无效");
            }
            grants.requireSupported(items.stream().map(Reward::itemId).toList());
        }
    }

    /** 读取已验证档位，非法持久结果必须报错。 */
    Outcome outcome(int kind) {
        var outcome = outcomes.get(kind);
        if (outcome == null) {
            throw new IllegalStateException("公会战奖励赛果无效：" + kind);
        }
        return outcome;
    }
}
