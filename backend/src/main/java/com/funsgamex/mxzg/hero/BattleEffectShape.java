/**
 * 效果树校验的通用约束。由动作组合校验器按日服配置语义显式声明非常规字段，未声明的参数必须为默认值。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.BattleEffectPlan.Art;
import com.funsgamex.mxzg.hero.BattleEffectPlan.Effect;
import java.util.List;

final class BattleEffectShape {
    static final List<Integer> SELF = List.of(1);
    static final List<Integer> TEAM = List.of(2, 4);
    static final List<Integer> ENEMIES = List.of(3, 4);
    static final List<Integer> RANDOM = List.of(3, 4, 8);
    static final List<Integer> INHERIT = List.of();

    enum Flag { COPY, GROUP, LOCKED, ROLL, ZERO_CHANCE, FIVE_STACKS, EIGHT_STACKS, OVERFLOW }

    private BattleEffectShape() {}

    /** 检查原始实例规格。清零概率与非必中的随机效果分开，不能把 0 当作必定。 */
    static boolean spec(Effect e, int rounds, int kind, int life, Flag... flags) {
        var options = List.of(flags);
        var spec = e.spec();
        boolean probability = options.contains(Flag.OVERFLOW) ? e.percent() == 100000
            : options.contains(Flag.ROLL) ? e.percent() > 0 && e.percent() < 10000
            : e.percent() == (options.contains(Flag.ZERO_CHANCE) ? 0 : 10000);
        return probability && spec.duration() == rounds && spec.effect() == kind && e.life() == life
            && spec.dispelled() != options.contains(Flag.LOCKED)
            && spec.stacking() == (options.contains(Flag.FIVE_STACKS) ? 5 : options.contains(Flag.EIGHT_STACKS) ? 8 : 10)
            && spec.conflict() >= 0 && (spec.conflict() > 0) == options.contains(Flag.GROUP)
            && e.copyTarget() == (options.contains(Flag.COPY) ? 1 : 0);
    }

    /** 仅有前两段参数的效果，尾段不得携带额外倍率或动作引用。 */
    static boolean pair(Effect e, int first, int second) {
        return e.values().size() == 4 && e.value(0) == first && e.value(1) == second
            && e.value(2) == 0 && e.value(3) == 0;
    }

    static boolean leaf(Effect e, int first) {
        return e.children().isEmpty() && pair(e, first, 0);
    }

    static boolean instant(Effect e, int life) {
        return spec(e, 0, 0, life) && leaf(e, 0);
    }

    static boolean positive(Effect e, int life) {
        return spec(e, 0, 0, life) && e.value(0) > 0 && leaf(e, e.value(0));
    }

    static boolean attribute(Effect e, int key, int rounds, int kind, Flag... flags) {
        return spec(e, rounds, kind, 0, flags) && pair(e, key, e.value(1))
            && e.value(1) > 0 && e.children().isEmpty();
    }

    static boolean child(Effect e, List<Integer> selectors, int count, Integer... types) {
        return e.children().size() == 1 && e.children().getFirst().matches(selectors, count, types);
    }

    /** 同一动作中分开的冲突组才能同时存在，不能把已配置组误读成无组叠层。 */
    static boolean distinct(Effect... effects) {
        return java.util.Arrays.stream(effects).mapToInt(e -> e.spec().conflict()).distinct().count() == effects.length;
    }

    static Effect at(Art art, int position) {
        return art.effects().get(position);
    }
}
