/**
 * 复核多组主动技、光环与复合监听的完整拓扑，由 BattleEffectPlan 在建索引前调用。
 * 选人、继承目标和各层触发时机不可互换，数值仍从配置读取。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.BattleEffectPlan.Art;
import com.funsgamex.mxzg.hero.BattleEffectPlan.Effect;
import java.util.List;

import static com.funsgamex.mxzg.hero.BattleEffectShape.*;
import static com.funsgamex.mxzg.hero.BattleEffectShape.Flag.*;

final class BattleExtendedEffects {
    private static final List<Integer> ALLIES = List.of(2, 4, 0);

    private BattleExtendedEffects() {}

    /** 日服 ConvertUtils 仅把 1 读成 true。异常数值 3 只在暴击携带者向全队回血的形态中有效。 */
    static BattleEffectPlan counted(int count, List<Art> arts) {
        var root = arts.getFirst();
        if (count == 3 && arts.size() == 1 && root.matches(TEAM, 6, 174)) {
            var listener = root.first();
            if (spec(listener, 999, 0, 0) && pair(listener, 0, 0) && child(listener, TEAM, 6, 132)) {
                var recovery = listener.children().getFirst();
                if (recovery.sourceType() == 1 && positive(recovery.first(), 0)) {
                    return new BattleEffectPlan(true, List.of(root));
                }
            }
        }
        if (count != 1 || arts.size() != 2 || !root.matches(SELF, 0, 163, 160, 160, 180)
                || !arts.getLast().matches(SELF, 0, 180)) {
            return null;
        }
        // HeroSkillSysCache 把 163、160 标记为面板属性，BattleService 跳过属性及其子链。
        // 同一个死亡监听同时在首组和独立根出现，战时只登记一次。
        var health = root.first();
        var speed = at(root, 2);
        var death = at(root, 3);
        if (!spec(health, 999, 0, 0) || !leaf(health, health.value(0)) || health.value(0) <= 0
                || !attribute(at(root, 1), 201, 999, 0)
                || !spec(speed, 999, 0, 0) || !pair(speed, 204, speed.value(1)) || speed.value(1) <= 0
                || !speed.children().equals(List.of(arts.getLast())) || !death.equals(arts.getLast().first())
                || !spec(death, 999, 0, 0, LOCKED, COPY) || !pair(death, 0, 0)
                || !child(death, ENEMIES, 6, 1207)) {
            return null;
        }
        var curse = death.children().getFirst().first();
        return spec(curse, 2, 2, 0) && curse.value(0) > 0 && leaf(curse, curse.value(0))
            ? new BattleEffectPlan(true, List.of(arts.getLast())) : null;
    }

    static boolean supports(int active, List<Art> arts) {
        var first = arts.getFirst();
        return switch (active) {
            case 0 -> arts.size() == 1 && dualListener(first);
            case 1 -> switch (arts.size()) {
                case 1 -> attack(first);
                case 2 -> throwHeal(first, arts.getLast()) || shelter(first, arts.getLast());
                case 3 -> petrification(first, arts.get(1), arts.getLast());
                default -> false;
            };
            case 3 -> arts.size() == 2 && aura(first, arts.getLast());
            default -> false;
        };
    }

    /** ElementSelector 按参数 1 取整队同元素；201 的每回合属性归施法者，最多五层。 */
    private static boolean aura(Art first, Art second) {
        var start = second.first();
        return first.matches(List.of(2, 4, 25), 6, List.of(1), 160)
            && attribute(first.first(), 201, 999, 0, GROUP) && second.matches(SELF, 0, 201)
            && spec(start, 100, 0, 0) && pair(start, 0, 0) && child(start, INHERIT, 0, 160)
            && attribute(start.children().getFirst().first(), 200, 999, 0, FIVE_STACKS);
    }

    /** 普攻和主动伤害监听复用同一个子动作。218 先判血线再给自己 167，常驻属性不在子动作内。 */
    private static boolean dualListener(Art root) {
        boolean mark = root.matches(SELF, 0, 181, 182);
        if (!mark && !root.matches(SELF, 0, 181, 182, 160, 160)) {
            return false;
        }
        var first = root.first();
        var second = at(root, 1);
        if (!spec(first, 999, 0, 0, COPY) || !spec(second, 999, 0, 0, COPY)
                || !pair(first, 0, 0) || !pair(second, 0, 0)
                || first.children().size() != 1 || !first.children().equals(second.children())) {
            return false;
        }
        var art = first.children().getFirst();
        if (mark) {
            return forest(art);
        }
        var limit = art.first();
        return art.matches(INHERIT, 0, 218) && spec(limit, 0, 0, 0) && pair(limit, limit.value(0), 0)
            && limit.value(0) > 0 && limit.value(0) < 10000 && child(limit, SELF, 0, 167)
            && attribute(limit.children().getFirst().first(), 270, 0, 0)
            && attribute(at(root, 2), 284, 999, 0) && attribute(at(root, 3), 254, 999, 0);
    }

    /** ForestMarking 依次取 value 中的每层动作及三层动作。护甲削减是独立同组效果。 */
    private static boolean forest(Art art) {
        var mark = art.first();
        if (!art.matches(INHERIT, 0, 145, 160) || !spec(mark, 100, 1, 0, LOCKED)
                || mark.value(1) != 3 || mark.value(3) != 0 || mark.children().size() != 2) {
            return false;
        }
        var apply = mark.children().getFirst();
        var threshold = mark.children().getLast();
        var armor = at(art, 1);
        return apply.matches(SELF, 0, 160) && attribute(apply.first(), 201, 100, 1, LOCKED)
            && threshold.matches(INHERIT, 0, 160) && attribute(threshold.first(), 230, 100, 1, GROUP, LOCKED)
            && spec(armor, 2, 1, 0, GROUP, LOCKED) && reduction(armor, 202) && distinct(threshold.first(), armor);
    }

    /** 10 号投掷先群疗。后两层各自重新选取存活队友并排除自身。 */
    private static boolean throwHeal(Art first, Art second) {
        var speed = second.first();
        if (!first.matches(TEAM, 6, 10, 130) || !instant(first.first(), 0) || !positive(at(first, 1), 0)
                || !second.matches(ALLIES, 6, 160) || !spec(speed, 2, 1, 0, GROUP)
                || !pair(speed, 101, speed.value(1)) || speed.value(1) <= 0 || !child(speed, ALLIES, 6, 160, 160)) {
            return false;
        }
        var buffs = speed.children().getFirst();
        return attribute(buffs.first(), 201, 1, 1, GROUP) && attribute(at(buffs, 1), 227, 1, 1, GROUP)
            && distinct(speed, buffs.first(), at(buffs, 1));
    }

    /** Shelter 的保护对象和自身增益分别为两个根，净化与最大生命治疗仅作用在保护目标。 */
    private static boolean shelter(Art first, Art self) {
        var selection = List.of(2, 4, 0, 12);
        boolean heal = first.matches(selection, 1, 11, 231, 1102, 160, 160, 131);
        if (!heal && !first.matches(selection, 2, 3, 231, 160, 160, 160)) {
            return false;
        }
        var guard = at(first, 1);
        if (!instant(first.first(), 300) || !spec(guard, 2, 0, 0) || !leaf(guard, guard.value(0))
                || guard.value(0) <= 0 || guard.value(0) > 10000) {
            return false;
        }
        if (heal) {
            return self.matches(SELF, 0, 160, 160) && instant(at(first, 2), 0) && positive(at(first, 5), 1)
                && attribute(at(first, 3), 291, 2, 1) && attribute(at(first, 4), 228, 2, 1)
                && attribute(self.first(), 291, 2, 1) && attribute(at(self, 1), 228, 2, 1);
        }
        return self.matches(SELF, 1, 160, 160, 160) && attribute(at(first, 2), 291, 2, 1, GROUP)
            && attribute(at(first, 3), 212, 2, 1, GROUP) && attribute(at(first, 4), 201, 2, 1)
            && attribute(self.first(), 291, 2, 1, GROUP) && attribute(at(self, 1), 212, 2, 1, GROUP)
            && attribute(at(self, 2), 201, 2, 1) && distinct(at(first, 2), at(first, 3), self.first(), at(self, 1));
    }

    /** 石化成功后的降防与第三根引用同一动作。AngerAdd 的配置附加率确为零。 */
    private static boolean petrification(Art group, Art self, Art inherited) {
        if (!group.matches(ENEMIES, 6, 3, 100, 164, 1006) || !self.matches(SELF, 0, 160)
                || !inherited.matches(INHERIT, 0, 160)) {
            return false;
        }
        var move = group.first();
        var hit = at(group, 1);
        var rage = at(group, 2);
        var stone = at(group, 3);
        return spec(move, 2, 0, 300) && leaf(move, 0) && spec(hit, 2, 0, 0) && leaf(hit, hit.value(0))
            && hit.value(0) > 0 && spec(rage, 0, 0, 0, ZERO_CHANCE) && leaf(rage, rage.value(0)) && rage.value(0) < 0
            && spec(stone, 2, 3, 0, COPY, GROUP, ROLL) && stone.spec().conflict() == 6
            && pair(stone, 0, 0) && stone.children().equals(List.of(inherited))
            && attribute(self.first(), 291, 2, 1, GROUP) && spec(inherited.first(), 2, 2, 0, GROUP)
            && reduction(inherited.first(), 202) && distinct(self.first(), inherited.first());
    }

    private static boolean attack(Art root) {
        if (root.matches(List.of(2, 4, 12), 4, 8, 1102, 160, 160, 212)) {
            return cleanse(root);
        }
        if (root.matches(TEAM, 6, 8, 160, 143)) {
            return barrier(root);
        }
        if (!instant(root.first(), 0)) {
            return false;
        }
        if (root.matches(List.of(3, 4, 21), 1, List.of(3), 3, 100, 1013, 160)) {
            return chain(root);
        }
        if (root.matches(RANDOM, 1, 3, 112, 112, 112)) {
            return root.effects().subList(1, 4).stream().allMatch(BattleExtendedEffects::speedHit);
        }
        if (root.matches(RANDOM, 1, 3, 113, 219)) {
            return fire(root);
        }
        if (root.matches(ENEMIES, 6, 3, 100)) {
            return onKill(at(root, 1));
        }
        if (root.matches(List.of(3, 4, 7), 6, 3, 100)) {
            return strip(at(root, 1));
        }
        if (root.matches(List.of(3, 4, 12), 1, 3, 100)) {
            var hit = at(root, 1);
            if (!strike(hit) || !child(hit, INHERIT, 0, 159)) {
                return false;
            }
            // SpeedSteal 对双方的速度百分比做等值反向变更，移除时必须同时归还。
            var steal = hit.children().getFirst().first();
            return spec(steal, 2, 0, 0) && leaf(steal, steal.value(0)) && steal.value(0) > 0 && steal.value(0) <= 10000;
        }
        return false;
    }

    private static boolean strike(Effect hit) {
        return spec(hit, 0, 0, 0) && pair(hit, hit.value(0), 0) && hit.value(0) > 0;
    }

    private static boolean reduction(Effect e, int key) {
        return pair(e, key, e.value(1)) && e.value(1) < 0 && e.children().isEmpty();
    }

    /** 全体治疗与属性追加由双星结界移除回调触发。 */
    private static boolean barrier(Art root) {
        var barrier = at(root, 2);
        if (!instant(root.first(), 300) || !attribute(at(root, 1), 240, 2, 1, GROUP)
                || !spec(barrier, 3, 0, 0, GROUP, LOCKED) || !pair(barrier, barrier.value(0), 0)
                || !child(barrier, TEAM, 6, 130, 160)) {
            return false;
        }
        var expire = barrier.children().getFirst();
        return positive(expire.first(), 0) && attribute(at(expire, 1), 212, 2, 1, GROUP)
            && distinct(at(root, 1), barrier, at(expire, 1));
    }

    /** 1102 后的职业条件与净化同级，追加属性独立于清除结果，暴击加成组必须不同。 */
    private static boolean cleanse(Art root) {
        var job = at(root, 4);
        if (!instant(root.first(), 300) || !instant(at(root, 1), 0)
                || !attribute(at(root, 2), 201, 2, 1, GROUP) || !attribute(at(root, 3), 207, 2, 1, GROUP)
                || !spec(job, 0, 0, 300, COPY) || !pair(job, 1, 0) || !child(job, INHERIT, 0, 160, 160)) {
            return false;
        }
        var additional = job.children().getFirst();
        return attribute(additional.first(), 207, 2, 1, GROUP) && attribute(at(additional, 1), 204, 2, 1, GROUP)
            && distinct(at(root, 2), at(root, 3), additional.first(), at(additional, 1));
    }

    /** 职业优先后每段独立随机选人。可选伤害不影响该段同级的叛变和治疗百分比削减。 */
    private static boolean chain(Art root) {
        for (int index = 0; index < 5; index++) {
            int offset = index == 0 ? 1 : 0;
            if (index > 0 && !root.matches(RANDOM, 1, 100, 1013, 160)) {
                return false;
            }
            var hit = at(root, offset);
            var control = at(root, offset + 1);
            var penalty = at(root, offset + 2);
            boolean allowed = index < 3 ? spec(hit, 0, 0, 0) : spec(hit, 0, 0, 0, ROLL);
            if (!allowed || !pair(hit, hit.value(0), index == 0 ? 0 : 1) || hit.value(0) <= 0
                    || !spec(control, 2, 3, 0, ROLL) || !leaf(control, 0)
                    || !spec(penalty, 2, 0, 0) || !reduction(penalty, 205)) {
                return false;
            }
            if (hit.children().size() != (index == 4 ? 0 : 1)) {
                return false;
            }
            if (index < 4) {
                root = hit.children().getFirst();
            }
        }
        return true;
    }

    /** 按施法者速度和配置阈值附伤，后继眩晕引用本次命中对象，不重新随机。 */
    private static boolean speedHit(Effect e) {
        if (!spec(e, 0, 0, 0) || e.value(0) <= 0 || e.value(1) != 0 || e.value(2) <= 0
                || e.value(3) != 0 || !child(e, INHERIT, 1, 1005)) {
            return false;
        }
        var stun = e.children().getFirst().first();
        return spec(stun, 0, 3, 0, ROLL, GROUP) && stun.spec().conflict() == 5 && leaf(stun, 0);
    }

    /** 113 的额外生命伤害按攻击上限裁切，219 仅在目标已有眩晕时传递火印。 */
    private static boolean fire(Art root) {
        var hit = at(root, 1);
        var check = at(root, 2);
        if (!spec(hit, 0, 0, 0) || hit.value(0) <= 0 || hit.value(1) != 0 || hit.value(2) <= 0
                || hit.value(3) <= 0 || !hit.children().isEmpty() || !spec(check, 0, 0, 0)
                || !pair(check, 1005, 0) || !child(check, INHERIT, 0, 146)) {
            return false;
        }
        var mark = check.children().getFirst().first();
        return spec(mark, 100, 0, 0) && leaf(mark, mark.value(0)) && mark.value(0) > 0;
    }

    /** 非零回合的 100 保留死亡目标用于 222 判定。首档 131 系数可为零。 */
    private static boolean onKill(Effect hit) {
        if (!spec(hit, 2, 0, 0) || !pair(hit, hit.value(0), 0) || hit.value(0) <= 0
                || !child(hit, INHERIT, 0, 160, 222)) {
            return false;
        }
        var penalty = hit.children().getFirst().first();
        var check = at(hit.children().getFirst(), 1);
        if (!spec(penalty, 2, 0, 0, ROLL) || !reduction(penalty, 291)
                || !spec(check, 2, 0, 0) || !pair(check, 0, 0) || !child(check, SELF, 0, 131)) {
            return false;
        }
        var heal = check.children().getFirst().first();
        return spec(heal, 0, 0, 0) && leaf(heal, heal.value(0)) && heal.value(0) >= 0;
    }

    /** 1103 只向实际移除一项增益的原目标传递流血。 */
    private static boolean strip(Effect hit) {
        if (!strike(hit) || !child(hit, INHERIT, 0, 1103)) {
            return false;
        }
        var strip = hit.children().getFirst().first();
        if (!spec(strip, 0, 0, 0, ROLL) || !pair(strip, 1, 1) || !child(strip, INHERIT, 0, 1205)) {
            return false;
        }
        var bleed = strip.children().getFirst().first();
        return spec(bleed, 2, 2, 0, GROUP) && leaf(bleed, bleed.value(0)) && bleed.value(0) > 0;
    }
}
