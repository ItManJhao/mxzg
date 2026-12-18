/**
 * 普通战场在召唤和扣血前读取的熊护状态。召唤者保存不可变快照，宠物生命由 651 实例持有。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleHealingExecutor.State;
import java.util.Comparator;
import java.util.stream.Stream;

record BattleBearShelter(int damageId, int protectedId, int deathRound) {
    static final BattleBearShelter EMPTY = new BattleBearShelter(0, 0, 0);

    /** 仅严格溢出才记录小熊阵亡，冷却到达指定回合即可重召。 */
    boolean canSummon(int round, int cooldown) {
        return deathRound == 0 || round >= (long) deathRound + cooldown;
    }

    /** 日服只在伤害配置变化时重选。相同生命比例沿用在场次序，包含召唤者自己。 */
    BattleBearShelter select(int buffId, int faction, Stream<State> units) {
        if (damageId == buffId) {
            return this;
        }
        var lowest = units.filter(unit -> unit.faction() == faction && unit.hp() > 0 && !unit.actor().isDead())
                .min(Comparator.comparingDouble(unit -> (double) unit.hp() / unit.maxHp())).orElseThrow();
        return new BattleBearShelter(buffId, lowest.actor().id(), deathRound);
    }

    /** 保留本次伤害的选人缓存，冷却与宠物实例的自然到期互相独立。 */
    BattleBearShelter defeated(int round) {
        return new BattleBearShelter(damageId, protectedId, round);
    }
}
