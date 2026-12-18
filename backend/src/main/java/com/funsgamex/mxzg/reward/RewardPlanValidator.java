/** 商业奖励在启用前校验直接奖品与所有开箱分支，拒绝缺表和循环配置。 */
package com.funsgamex.mxzg.reward;

import com.funsgamex.mxzg.inventory.BagChoiceRules;
import com.funsgamex.mxzg.inventory.BagRandomBoxRules;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public class RewardPlanValidator {
    private static final int RANDOM_BOX = 1;
    private static final int CHOICE_BOX = 3;
    private final Map<Integer, Integer> itemUses;
    private final RewardGrantService grants;
    private final BagRandomBoxRules randomBoxes;
    private final BagChoiceRules choiceBoxes;

    public RewardPlanValidator(ObjectMapper mapper, RewardGrantService grants,
                               BagRandomBoxRules randomBoxes, BagChoiceRules choiceBoxes) {
        this.grants = grants;
        this.randomBoxes = randomBoxes;
        this.choiceBoxes = choiceBoxes;
        var uses = new HashMap<Integer, Integer>();
        try (var input = new ClassPathResource("gameplay/item.json").getInputStream()) {
            for (var row : mapper.readTree(input).path("rows")) {
                uses.put(row.path("idx").asInt(), row.path("use_type").asInt());
            }
        } catch (IOException failure) {
            throw new IllegalStateException("无法读取发奖共用物品表", failure);
        }
        if (uses.isEmpty()) {
            throw new IllegalStateException("发奖共用物品表为空");
        }
        this.itemUses = Map.copyOf(uses);
    }

    /** 校验直接奖励及随机箱、自选箱中每一条可兑换方案。 */
    public void requireSupported(List<Reward> rewards) {
        requireSupported(rewards, new HashSet<>());
    }

    private void requireSupported(List<Reward> rewards, Set<Integer> ancestors) {
        if (rewards == null || rewards.isEmpty()) {
            throw new IllegalStateException("发奖计划不能为空");
        }
        if (ancestors.isEmpty()) {
            grants.requireSupportedPlan(rewards);
        } else {
            grants.requireBoxPlan(rewards);
        }
        for (var reward : rewards) {
            int id = reward.itemId();
            Integer use = itemUses.get(id);
            if (use == null) {
                throw new IllegalStateException("物品表缺少奖励：" + id);
            }
            if (use != RANDOM_BOX && use != CHOICE_BOX) {
                continue;
            }
            if (!ancestors.add(id)) {
                throw new IllegalStateException("开箱产物存在循环：" + id);
            }
            var options = use == RANDOM_BOX ? randomBoxes.rewardOptions(id) : choiceBoxes.rewardOptions(id);
            if (options == null || options.isEmpty()) {
                throw new IllegalStateException("箱子缺少兑换内容：" + id);
            }
            for (var option : options) {
                requireSupported(option, ancestors);
            }
            ancestors.remove(id);
        }
    }
}
