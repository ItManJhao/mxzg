/** 天赋监听按日服 BuffType 关联实际事件，伤害、复活和追击共享战场事务与随机源。 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.BattleEffectPlan.Effect;
import java.util.function.IntPredicate;
import java.util.function.IntUnaryOperator;

final class BattleTalentTriggers {
    private BattleTalentTriggers() {}

    /** 返回对应的触发事件。无特殊回调的被动只保留自身标记或使用通用动作。 */
    static int event(int type) {
        return switch (type) {
            case 156, 157, 307 -> 180;
            case 306, 309, 321 -> 189;
            case 308, 310, 313, 315, 322, 327 -> 188;
            case 312 -> 171;
            case 314 -> 174;
            case 316 -> 190;
            case 319, 320 -> 170;
            case 325 -> 194;
            default -> 0;
        };
    }

    /** 反伤和减伤按当前阶段的伤害绝对值计算，各层单独截断。 */
    static long modified(Effect e, long damage, long hp, long maxHp, int damageType,
                         IntPredicate has, IntPredicate hit, IntUnaryOperator draw) {
        if (e.type() == 306) {
            return (double) damage / maxHp * 10000 >= e.value(0) && hit.test(e.value(1))
                ? (long) (damage * (1D - e.value(2) / 10000D)) : damage;
        }
        if (e.type() == 310) {
            if (damageType != 2) return damage;
            int rate = e.value(0) + draw.applyAsInt(e.value(1) - e.value(0));
            return (long) (damage * (rate / 10000D));
        }
        int rate = switch (e.type()) {
            case 308 -> has.test(307) ? e.value(0) : 0;
            case 309 -> has.test(e.value(1)) || has.test(e.value(2)) || has.test(e.value(3)) ? -e.value(0) : 0;
            case 313 -> has.test(321) || has.test(332) ? e.value(0) : 0;
            case 315 -> Math.multiplyExact((int) ((1D - (double) hp / maxHp) / (e.value(0) / 10000D)), e.value(1));
            case 321 -> has.test(324) ? -e.value(0) : 0;
            case 322 -> has.test(330) || has.test(331) ? e.value(0) : 0;
            case 327 -> has.test(156) || has.test(157) ? e.value(0) : 0;
            default -> throw new IllegalArgumentException("未支持的天赋伤害类型：" + e.type());
        };
        return Math.addExact(damage, (long) (damage * (rate / 10000D)));
    }
}
