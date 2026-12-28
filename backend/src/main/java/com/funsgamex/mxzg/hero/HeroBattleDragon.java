/** 圣龙独立战斗快照。冻结等级、四槽原始顺序与自身属性，不向名册英雄分摊。 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.dragon.DragonRules;
import java.util.*;

public record HeroBattleDragon(int levelIndex, int stage, int relicUnlock, List<Integer> slotSkills,
                               List<Integer> slotSkillLevels, Map<Integer, Long> attributes) {
    /** 无论来自实时队伍还是持久镜像，均拒绝错位、重复、超出已解锁范围的槽配置。 */
    public HeroBattleDragon {
        slotSkills = List.copyOf(slotSkills);
        slotSkillLevels = List.copyOf(slotSkillLevels);
        attributes = Map.copyOf(attributes);
        var level = DragonRules.level(levelIndex);
        if (level == null || stage != level.stage() || relicUnlock != level.relicUnlock()
                || slotSkills.size() != 4 || slotSkillLevels.size() != 4
                || !attributes.keySet().equals(level.ability().keySet())
                || attributes.values().stream().anyMatch(value -> value < 0)) {
            throw new IllegalArgumentException("圣龙等级或槽位错误");
        }
        var seen = new HashSet<Integer>();
        for (int index = 0; index < 4; index++) {
            int id = slotSkills.get(index);
            int rank = slotSkillLevels.get(index);
            if (id == 0 && rank == 0) {
                continue;
            }
            if (index >= relicUnlock || id < 400010001 || id > 400150001 || id % 10000 != 1
                    || !seen.add(id) || rank < 1 || rank > 5) {
                throw new IllegalArgumentException("圣龙技能或星级错误");
            }
        }
    }

    /** 阵容提交时只计算一次自身原始属性，后续续战和录像都按冻结快照读取。 */
    public static HeroBattleDragon fromRelics(int levelIndex, List<Integer> relicIds) {
        var level = DragonRules.level(levelIndex);
        if (level == null || relicIds.size() != 4) {
            throw new IllegalArgumentException("圣龙阵容错误");
        }
        var attributes = new HashMap<Integer, Long>();
        level.ability().forEach((key, value) -> attributes.put(key, value.longValue()));
        var skills = new ArrayList<Integer>();
        var ranks = new ArrayList<Integer>();
        for (int id : relicIds) {
            if (id == 0) {
                skills.add(0);
                ranks.add(0);
                continue;
            }
            var relic = DragonRules.relic(id);
            if (relic == null) {
                throw new IllegalArgumentException("未知圣物");
            }
            skills.add(relic.skill());
            ranks.add(relic.star());
            relic.ability().forEach((key, value) -> attributes.merge(key, value.longValue(), Math::addExact));
        }
        return new HeroBattleDragon(levelIndex, level.stage(), level.relicUnlock(), skills, ranks, attributes);
    }

    /** 固定四回合一轮。空位占回合，绝不向前压缩。 */
    HeroBattleSkillUtils.Skill skillAt(int round) {
        int index = (round - 1) % 4;
        int id = slotSkills.get(index);
        return id == 0 ? null : new HeroBattleSkillUtils.Skill(id, slotSkillLevels.get(index), 1, index + 1,
                3, false, false);
    }
}
