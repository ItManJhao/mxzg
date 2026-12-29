/** 魔方服务和名册共用的生效表。读入时复核全部扩槽成本，定价只取目标槽对应行。 */
package com.funsgamex.mxzg.magiccube;

import java.io.IOException;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public class MagicCubeRules {
    private record Config(int minimumLevel, int minimumWorldLevel, int guardianCount, int maxSlots,
                          int cooldownSeconds, int crystalItemId, List<Integer> unlockCosts,
                          int diamondItemId, int clearCost) {}

    private final Config config;

    /** 仅加载经同源导表审定的供奉、扩槽和冷却规则。 */
    public MagicCubeRules(ObjectMapper mapper) {
        try (var input = getClass().getResourceAsStream("/gameplay/magic-cube-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("缺少魔方配置");
            }
            config = mapper.readValue(input, Config.class);
        } catch (IOException error) {
            throw new IllegalStateException("魔方配置读取失败", error);
        }
        if (minimumLevel() != 110 || minimumWorldLevel() != 1 || guardianCount() != 6 || maxSlots() != 30
                || cooldownSeconds() != 86400 || diamondItemId() != 900002 || clearCost() != 100
                || crystalItemId() != 902047 || config.unlockCosts().size() != maxSlots()) {
            throw new IllegalStateException("魔方开放条件、槽位或货币配置已变化");
        }
        for (int i = 1; i <= maxSlots(); i++) {
            if (unlockCost(i) != 50 * (i - 1)) {
                throw new IllegalStateException("魔方扩槽报价不匹配，槽位 " + i);
            }
        }
    }

    /** 槽号从 1 起，槽 1 价为零。调用方须先检查当前开放数和最大槽数。 */
    public int unlockCost(int targetSlotIndex) {
        return config.unlockCosts().get(targetSlotIndex - 1);
    }

    public int minimumLevel() { return config.minimumLevel(); }
    public int minimumWorldLevel() { return config.minimumWorldLevel(); }
    public int guardianCount() { return config.guardianCount(); }
    public int maxSlots() { return config.maxSlots(); }
    public int cooldownSeconds() { return config.cooldownSeconds(); }
    public int crystalItemId() { return config.crystalItemId(); }
    public int diamondItemId() { return config.diamondItemId(); }
    public int clearCost() { return config.clearCost(); }
}
