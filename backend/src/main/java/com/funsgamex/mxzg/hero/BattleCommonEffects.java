/**
 * 按选人、监听条件与整条后继链识别共用技能。只接收旧版与日服执行语义相同的组合，
 * 不以英雄、动作编号或等级推算效果。倍率、冲突组及各级期限取自动作树。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.BattleEffectPlan.Art;
import com.funsgamex.mxzg.hero.BattleEffectPlan.Effect;
import java.util.List;

final class BattleCommonEffects {
    private static final List<Integer> SELF = List.of(1);
    private static final List<Integer> INHERIT = List.of();
    private static final List<Integer> ENEMIES = List.of(3, 4);

    private BattleCommonEffects() {}

    /** 仅核对单根的开场监听和主动技，保留多段技能原有的独立预检。 */
    static boolean supports(int activeType, Art root) {
        return switch (activeType) {
            case 0 -> opening(root);
            case 1 -> active(root);
            default -> false;
        };
    }

    /** AbstractArtTrigger 的空目标沿用事件上下文。带选择器的子动作必须独立选人。 */
    private static boolean opening(Art root) {
        var trigger = root.first();
        var children = trigger.children();
        if (root.matches(SELF, 0, 171) && children.size() == 2) {
            // Beattack 的双段治疗依次选自己和随机友军，原顺序 0,2,4,8 允许再次选到自己。
            return listener(trigger, 0, 0) && children.getFirst().matches(SELF, 0, 130, 160)
                && children.getLast().matches(List.of(0, 2, 4, 8), 1, 130, 160)
                && children.stream().allMatch(art -> heal(art.first())
                    && fixed(art.effects().getLast(), 225, 3, 1));
        }
        if (children.size() != 1) {
            return false;
        }
        var child = children.getFirst();
        var effect = child.first();
        if (root.matches(SELF, 0, 171)) {
            // Beattack 首参非零另有状态前置，不能当成无条件受击。
            return (listener(trigger, 0, 0) && child.matches(SELF, 0, 160) && fixed(effect, 200, 3, 1))
                || (listener(trigger, 0, 1) && child.matches(INHERIT, 0, 160) && fixed(effect, 225, 3, 2));
        }
        if (root.matches(SELF, 0, 172)) {
            return listener(trigger, 0, 1) && ((child.matches(SELF, 0, 160) && fixed(effect, 200, 999, 0))
                || (child.matches(INHERIT, 0, 160) && fixed(effect, 207, 999, 0))
                || (child.matches(INHERIT, 0, 130) && heal(effect)));
        }
        if (root.matches(SELF, 0, 172, 173)) {
            // 普攻与主动结束各触发一次，同一子动作不合并两个监听。
            var skill = root.effects().getLast();
            return listener(trigger, 0, 1) && listener(skill, 0, 1) && children.equals(skill.children())
                && child.matches(SELF, 0, 160, 160) && fixed(effect, 201, 2, 1)
                && fixed(child.effects().getLast(), 222, 2, 1);
        }
        if (root.matches(ENEMIES, 6, 175)) {
            // Becritical(1,0) 限施加者本人暴击，不限次数。治疗回到施加者，眩晕留在携带者。
            return (listener(trigger, 1, 0) && child.matches(SELF, 0, 130) && heal(effect))
                || (listener(trigger, 1, 1) && child.matches(INHERIT, 0, 1005) && control(effect, 1, 1));
        }
        if (root.matches(SELF, 1, 177)) {
            // BedamageHpMaxmum 的存活下穿判断由事件层完成。UseLimit 仅支持自身单次。
            return listener(trigger, 5000, 0) && child.matches(SELF, 0, 210)
                && shape(effect, 0, 0, 0, 0) && effect.percent() == 10000 && effect.value(0) == 1
                && effect.children().size() == 1 && effect.children().getFirst().matches(SELF, 0, 160)
                && fixed(effect.children().getFirst().first(), 202, 3, 1);
        }
        // 普攻命中后的燃烧或冰冻由抗性处理器判定。概率写在监听安装端的变体不在此列。
        return root.matches(SELF, 0, 181) && listener(trigger, 0, 1)
            && ((child.matches(INHERIT, 0, 1004) && control(effect, 1, 0))
                || (child.matches(INHERIT, 0, 1201) && shape(effect, 2, 2, 0, 0)
                    && effect.value(0) > 0 && effect.children().isEmpty()));
    }

    /** 普通伤害按 CBuff 第二段判断反击。只接受无额外伤害参数的整组攻击。 */
    private static boolean active(Art root) {
        var effects = root.effects();
        var presentation = root.first();
        if (presentation.type() != 3 || !instant(presentation) || presentation.value(0) != 0) {
            return false;
        }
        if (root.matches(List.of(2, 4), 6, 3, 130, 160, 160)) {
            // AttackHeal 与两项固定属性分别遍历全组，禁疗不拦截后面的加攻和加速。
            return presentation.life() == 300 && heal(effects.get(1))
                && fixed(effects.get(2), 201, 2, 1) && fixed(effects.getLast(), 204, 2, 1);
        }
        if (root.matches(ENEMIES, 6, 3, 100, 160)) {
            // AbilityAdd 外层命中后，降攻只继承真正附着降甲的目标。
            var armor = effects.getLast();
            return presentation.life() == 300 && damage(effects.get(1), 2)
                && shape(armor, 2, 2, 1, 0) && armor.value(0) == 202 && armor.value(1) < 0
                && armor.children().size() == 1 && armor.children().getFirst().matches(INHERIT, 0, 160)
                && fixed(armor.children().getFirst().first(), 201, 2, 2);
        }
        if (root.matches(List.of(3, 4, 6), 6, 3, 100, 1205, 160)) {
            // Bleed 在前排按抗性安装；末项减速是独立效果，不继承流血判定。
            var bleed = effects.get(2);
            return presentation.life() == 300 && damage(effects.get(1), 1)
                && shape(bleed, 2, 2, 0, 0) && bleed.percent() == 10000 && bleed.value(0) > 0
                && bleed.children().isEmpty() && fixed(effects.getLast(), 204, 2, 0);
        }
        if (root.matches(ENEMIES, 6, 3, 100, 1202)) {
            // BattleService 剔除被免疫或抵抗的 Frost 目标，只有减速成功者进入降攻、降暴子链。
            var frost = effects.getLast();
            if (presentation.life() != 0 || !damage(effects.get(1), 2)
                    || !shape(frost, 2, 2, 0, 0) || frost.value(0) <= 0 || frost.children().size() != 1) {
                return false;
            }
            var child = frost.children().getFirst();
            return child.matches(INHERIT, 0, 160, 160) && fixed(child.first(), 201, 2, 2)
                && fixed(child.effects().getLast(), 207, 2, 2);
        }
        return false;
    }

    private static boolean listener(Effect effect, int condition, int copy) {
        return shape(effect, 999, 0, copy, 0) && effect.percent() == 10000 && effect.value(0) == condition;
    }

    private static boolean control(Effect effect, int rounds, int copy) {
        return shape(effect, rounds, 3, copy, 0) && effect.value(0) == 0 && effect.children().isEmpty()
            && effect.spec().conflict() == effect.type() - 1000;
    }

    private static boolean fixed(Effect effect, int key, int rounds, int kind) {
        boolean decrease = kind == 2 || (kind == 0 && key == 204);
        return shape(effect, rounds, kind, 0, 0) && effect.children().isEmpty() && effect.percent() == 10000
            && effect.value(0) == key && (decrease ? effect.value(1) < 0 : effect.value(1) > 0);
    }

    private static boolean heal(Effect effect) {
        return effect.life() == 0 && instant(effect) && effect.value(0) > 0;
    }

    private static boolean instant(Effect effect) {
        return shape(effect, 0, 0, 0, effect.life()) && effect.percent() == 10000
            && effect.spec().conflict() == 0 && effect.children().isEmpty();
    }

    private static boolean damage(Effect effect, int variant) {
        return effect.life() == 0 && instant(effect) && effect.value(0) > 0 && effect.value(3) == variant;
    }

    /** 旧 CBuff 不读取表现时长 life 和 copy_target，但仅接纳已对过的资源形态与参数宽度。 */
    private static boolean shape(Effect effect, int rounds, int kind, int copy, int life) {
        var spec = effect.spec();
        return spec.duration() == rounds && spec.effect() == kind && spec.dispelled()
            && spec.stacking() == 10 && spec.conflict() >= 0 && effect.percent() > 0 && effect.percent() <= 10000
            && effect.copyTarget() == copy && effect.life() == life
            && (effect.type() == 160 || effect.value(1) == 0) && effect.value(2) == 0
            && (effect.type() == 100 || effect.value(3) == 0);
    }
}
