/**
 * 受击入队、变身和换技的技能引用校验。先校验目标动作，再验证引用关系，避免缺表或循环进入实战。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.BattleEffectPlan.Art;
import com.funsgamex.mxzg.hero.BattleEffectPlan.Effect;
import java.util.List;
import java.util.Map;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.hero.BattleEffectShape.*;
import static com.funsgamex.mxzg.hero.BattleEffectShape.Flag.*;

final class BattleSkillLinks {
    private BattleSkillLinks() {}

    static boolean supports(int active, List<Art> arts) {
        var root = arts.getFirst();
        return switch (active) {
            case 0 -> arts.size() == 1 && (counterListener(root) || transform(root));
            case 1 -> arts.size() == 1 && root.matches(SELF, 0, 13, 1102)
                && instant(root.first(), 0) && instant(at(root, 1), 0);
            case 2 -> arts.size() == 2 && counter(root, arts.getLast());
            default -> false;
        };
    }

    /** AverageDamage 先选一组，再在前排或全体间分摊。第五项是整组伤害后的附加效果编号。 */
    static boolean sharedDamage(List<Art> arts) {
        var root = arts.getFirst();
        if (arts.size() != 1 || !instant(root.first(), 0)) {
            return false;
        }
        boolean front = root.matches(List.of(3, 4, 6), 1, 3, 111);
        if (!front && !root.matches(ENEMIES, 1, 3, 111)) {
            return false;
        }
        var hit = at(root, 1);
        return spec(hit, 0, 0, 0) && hit.children().isEmpty() && hit.values().size() == 5
            && hit.value(0) > 0 && hit.value(1) == 0 && hit.value(2) == 0
            && hit.value(3) == (front ? 1 : 0) && hit.value(4) > 0;
    }

    static boolean sharedStun(Effect e) {
        return e.type() == 1005 && spec(e, 1, 3, 0, COPY, GROUP, ROLL)
            && e.spec().conflict() == 5 && leaf(e, 0);
    }

    /** 第一组以攻击者为目标入队，第二组独立选自己。两项叠层上限一致。 */
    private static boolean counterListener(Art root) {
        var trigger = root.first();
        if (!root.matches(SELF, 0, 171) || !spec(trigger, 999, 0, 0) || !pair(trigger, 0, 0)
                || trigger.children().size() != 2) {
            return false;
        }
        var queue = trigger.children().getFirst();
        var target = queue.first();
        var attrs = trigger.children().getLast();
        if (!queue.matches(INHERIT, 0, 1303) || !spec(target, 999, 0, 0) || !skillPair(target)
                || !target.children().isEmpty() || !attrs.matches(SELF, 0, 160, 160)) {
            return false;
        }
        return (attribute(attrs.first(), 204, 100, 1, FIVE_STACKS) && attribute(at(attrs, 1), 201, 100, 1, FIVE_STACKS))
            || (attribute(attrs.first(), 204, 100, 1) && attribute(at(attrs, 1), 201, 100, 1));
    }

    /** 先按职业给自己一次性暴击，打出不可再反击的伤害；独立自身动作保留原顺序。 */
    private static boolean counter(Art strike, Art self) {
        if (!strike.matches(INHERIT, 0, 11, 212, 100) || !self.matches(SELF, 0, 167)) {
            return false;
        }
        var condition = at(strike, 1);
        var hit = at(strike, 2);
        return instant(strike.first(), 300) && spec(condition, 0, 0, 300, COPY) && pair(condition, 1, 0)
            && child(condition, SELF, 0, 167) && attribute(condition.children().getFirst().first(), 207, 0, 0)
            && spec(hit, 0, 0, 0) && hit.children().isEmpty() && pair(hit, hit.value(0), 1)
            && hit.value(0) > 0 && attribute(self.first(), 226, 0, 0);
    }

    /** 177 限次下穿，变身、治疗、属性、免控、换技按原顺序执行，解除同样依赖变身技能。 */
    private static boolean transform(Art root) {
        var trigger = root.first();
        if (!root.matches(SELF, 0, 177) || !spec(trigger, 999, 0, 0) || !pair(trigger, 5000, 1)
                || !child(trigger, SELF, 0, 1451, 131, 160, 160, 153, 1452)) {
            return false;
        }
        var change = trigger.children().getFirst();
        var form = change.first();
        var swap = at(change, 5);
        if (!spec(form, 4, 0, 0) || !skillPair(form) || !form.children().isEmpty() || !positive(at(change, 1), 1)
                || !formAttribute(at(change, 2), 201) || !formAttribute(at(change, 3), 240)
                || !spec(at(change, 4), 4, 0, 0, LOCKED) || !leaf(at(change, 4), 0)
                || !spec(swap, 4, 0, 0, LOCKED) || !skillPair(swap) || swap.children().size() != 1) {
            return false;
        }
        var team = swap.children().getFirst();
        return team.matches(List.of(0, 2, 4, 25), 12, List.of(4), 160)
            && attribute(team.first(), 201, 4, 0);
    }

    private static boolean skillPair(Effect e) {
        return pair(e, e.value(0), e.value(1)) && e.value(0) > 0 && e.value(1) > 0;
    }

    private static boolean formAttribute(Effect e, int key) {
        return spec(e, 4, 0, 1, LOCKED) && pair(e, key, e.value(1)) && e.value(1) > 0 && e.children().isEmpty();
    }

    /** 1452 的原槽方向取决于完整阵容。单档可解析，但缺槽或已装目标技能时必须在开战前拒绝。 */
    static void requireSwitchSlots(BattleEffectPlan plan, List<HeroBattleSkillUtils.Skill> schedule) {
        if (plan == null || !plan.opening() || plan.arts().getFirst().first().type() != 177) {
            return;
        }
        var slots = schedule.stream().map(HeroBattleSkillUtils.Skill::skillId).toList();
        for (var swap : plan.arts().getFirst().first().children().getFirst().effects()) {
            if (swap.type() == 1452 && (!slots.contains(swap.value(0)) || slots.contains(swap.value(1)))) {
                throw new IllegalArgumentException("变身换技槽与阵容不符：" + swap.buffId());
            }
        }
    }

    /** 1303 与 1451 均指定目标等级，1452 则沿用战场上原主动技的等级，逐档核对可逆切换。 */
    static boolean resolved(BattleEffectPlan plan, Map<String, BattleEffectPlan> plans, Map<String, JsonNode> skills) {
        var trigger = plan.arts().getFirst().first();
        if (!plan.opening() || trigger.children().isEmpty()) {
            return true;
        }
        var action = trigger.children().getFirst();
        var link = action.first();
        if (link.type() != 1303 && link.type() != 1451) {
            return true;
        }
        var target = plans.get(link.value(0) + ":" + link.value(1));
        if (target == null || target.opening()) {
            return false;
        }
        if (link.type() == 1303) {
            return target.arts().getFirst().matches(INHERIT, 0, 11, 212, 100)
                || target.arts().getFirst().matches(INHERIT, 1, 2, 100);
        }
        if (!target.arts().getFirst().matches(SELF, 0, 13, 1102)) {
            return false;
        }
        if (action.effects().size() == 7) {
            var swaps = action.effects().subList(4, 7);
            return swaps.stream().flatMap(s -> s.values().subList(0, 2).stream()).distinct().count() == 6
                && matchingSwitch(swaps.get(0), 2, art -> art.matches(List.of(3, 4, 10), 1, 2, 100), plans, skills)
                && matchingSwitch(swaps.get(1), 1, art -> art.matches(TEAM, 6, 3, 130, 160, 212), plans, skills)
                && matchingSwitch(swaps.get(2), 1, art -> art.matches(TEAM, 6, 218, 218), plans, skills);
        }
        var swap = action.effects().getLast();
        boolean found = false;
        for (var skill : skills.values()) {
            if (skill.path("type").asInt() == swap.value(0)) {
                int level = skill.path("level").asInt();
                if (!linkedDamage(plans.get(swap.value(0) + ":" + level), 1)
                        || !linkedDamage(plans.get(swap.value(1) + ":" + level), 0)) {
                    return false;
                }
                found = true;
            }
        }
        return found;
    }

    /** 162 继承被动的精确等级。只允许终止于经核验的普攻，不能引用其他替换监听。 */
    static boolean resolvedReplacement(BattleEffectPlan plan, JsonNode skill,
            Map<String, BattleEffectPlan> plans, Map<String, JsonNode> skills) {
        var change = plan.arts().getFirst().first();
        if (change.type() != 162) {
            return true;
        }
        String key = change.value(0) + ":" + skill.path("level").asInt();
        var target = plans.get(key);
        if (target == null || skills.get(key).path("active_type").asInt() != 2) {
            return false;
        }
        var attack = target.arts().getFirst();
        return change.percent() == 100000 ? attack.matches(List.of(3, 4, 10), 2, 3, 100, 1006, 219)
            : attack.matches(List.of(3, 4, 11), 1, 5, 100) || attack.matches(RANDOM, 4, 3, 100, 1005);
    }

    /** 三对换技分别核验普攻、治疗和按全队血线分支的动作。原技能的每一档都须可逆。 */
    private static boolean matchingSwitch(Effect swap, int active, java.util.function.Predicate<Art> slot,
            Map<String, BattleEffectPlan> plans, Map<String, JsonNode> skills) {
        boolean found = false;
        for (var row : skills.values()) {
            if (row.path("type").asInt() != swap.value(0)) {
                continue;
            }
            int level = row.path("level").asInt();
            for (int id : List.of(swap.value(0), swap.value(1))) {
                String key = id + ":" + level;
                var target = plans.get(key);
                if (target == null || skills.get(key).path("active_type").asInt() != active
                        || target.arts().size() != 1 || !slot.test(target.arts().getFirst())
                        || !BattleCastEffects.supports(active, target.arts())) {
                    return false;
                }
            }
            found = true;
        }
        return found;
    }

    private static boolean linkedDamage(BattleEffectPlan plan, int row) {
        return plan != null && sharedDamage(plan.arts()) && at(plan.arts().getFirst(), 1).value(3) == row;
    }
}
