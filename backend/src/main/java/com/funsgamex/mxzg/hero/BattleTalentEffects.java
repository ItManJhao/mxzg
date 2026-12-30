/** 由战斗树按选择器、参数及后继结构识别天赋。面板只加静态项，战斗保留混合技能的标记与监听。 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.BattleEffectPlan.Art;
import com.funsgamex.mxzg.hero.BattleEffectPlan.Effect;
import java.util.List;
import java.util.Set;
import java.util.function.BiConsumer;

import static com.funsgamex.mxzg.hero.BattleEffectPattern.*;

final class BattleTalentEffects {
    private static final List<Integer> SELF = List.of(1);
    private static final List<Integer> ALLIES = List.of(2, 4);
    private static final List<Integer> INHERIT = List.of();
    private static final Set<Integer> ATTRIBUTES = Set.of(160, 163, 323, 324, 330, 332);
    private static final Set<Integer> FIXED = Set.of(200, 201, 203, 204, 206, 207, 208, 212, 220, 222, 226,
        227, 240, 241, 270);

    private BattleTalentEffects() {}

    /** 只接纳一个完整的天赋根动作，其他被动仍走各自预检。 */
    static BattleEffectPlan parse(int count, List<Art> roots) {
        if (roots.size() != 1) return null;
        var art = roots.getFirst();
        if (!art.effects().stream().allMatch(BattleTalentEffects::valid)) return null;
        if (count == 1 && panel(art)) {
            return new BattleEffectPlan(art.effects().stream().anyMatch(e -> e.type() != 160 && e.type() != 163),
                List.copyOf(roots));
        }
        return count == 0 && triggered(art) ? new BattleEffectPlan(true, List.copyOf(roots)) : null;
    }

    /** 不计面板的永久自身加成。只在开场安装，接受原表已核对的正向属性和生命比例。 */
    static boolean permanentSelf(Art art) {
        var health = node(163, e -> valid(e) && BattleEffectShape.spec(e, 999, 0, 0));
        return BattleEffectPattern.self(stat(202, 999, 0), stat(204, 999, 0), health).matches(art)
                || BattleEffectPattern.self(stat(201, 999, 0), stat(207, 999, 0), stat(222, 999, 0)).matches(art)
                || BattleEffectPattern.self(stat(201, 999, 0), stat(207, 999, 0), stat(222, 999, 0),
                        stat(227, 999, 0)).matches(art)
                || BattleEffectPattern.self(stat(212, 999, 0)).matches(art);
    }

    /** 旧表 163 的第一项为生命上限比例，其余面板项为属性号、增量。 */
    static void contribute(Art art, BiConsumer<Integer, Long> add) {
        for (var effect : art.effects()) {
            if (effect.type() == 163) {
                add.accept(102, (long) effect.value(0));
            } else if (ATTRIBUTES.contains(effect.type())) {
                add.accept(effect.value(0), (long) effect.value(1));
            }
        }
    }

    private static boolean panel(Art art) {
        var root = art.first();
        if (!self(art) || art.effects().size() > 2) return false;
        if (art.effects().size() == 2) {
            var next = art.effects().getLast();
            if (next.spec().duration() != 999 || next.percent() != 10000) return false;
            if (next.type() == 163) return root.type() == 329 || root.type() == 160;
            if (next.type() != 160 || root.type() == 329 || root.type() == 307) return false;
        }
        return (ATTRIBUTES.contains(root.type()) || Set.of(306, 307, 313, 321, 329).contains(root.type()))
            && root.percent() == 10000 && root.spec().duration() == (root.type() == 307 ? 100 : 999);
    }

    private static boolean triggered(Art art) {
        var root = art.first();
        if (art.matches(ALLIES, 6, 1008)) return true;
        if (!self(art) || art.effects().size() != 1 || root.percent() != 10000) return false;
        return switch (root.type()) {
            case 160 -> root.spec().duration() == 2 && root.spec().effect() == 1 && root.spec().conflict() > 0
                && Set.of(291, 271, 272).contains(root.value(0));
            case 156, 157, 173, 180, 181, 191, 192, 194, 201, 308, 309, 310, 311, 312, 314, 315, 316,
                319, 320, 322, 325, 327, 331 -> true;
            default -> false;
        };
    }

    private static boolean self(Art art) {
        return art.targets().selectors().equals(SELF) && art.targets().count() == 0 && art.targets().values().isEmpty();
    }

    private static boolean child(Effect e, List<Integer> selectors, int count, Integer... types) {
        return e.children().size() == 1 && e.children().getFirst().matches(selectors, count, types);
    }

    private static boolean rate(int n) {
        return n > 0 && n <= 10000;
    }

    /** 对含随机、复活、条件伤害与驱散子链分别校验，未知效果或悬空引用拒绝。 */
    private static boolean valid(Effect e) {
        var spec = e.spec();
        if (e.life() != 0 || spec.stacking() != 10 || e.values().size() != 4 || !rate(e.percent())
                || e.children().stream().flatMap(a -> a.effects().stream()).anyMatch(child -> !valid(child))) {
            return false;
        }
        int a = e.value(0), b = e.value(1), c = e.value(2), d = e.value(3);
        boolean single = b == 0 && c == 0 && d == 0;
        boolean zero = a == 0 && single;
        boolean leaf = e.children().isEmpty();
        int rounds = spec.duration();
        boolean fixed = rounds == 999 && e.percent() == 10000 && spec.effect() == 0 && spec.conflict() == 0;
        return switch (e.type()) {
            case 160 -> leaf && c == 0 && d == 0 && b != 0 && (rounds == 999 && FIXED.contains(a)
                || rounds == 2 && Set.of(201, 204, 205, 206, 227, 271, 272, 291).contains(a));
            case 163 -> fixed && leaf && single && rate(a);
            case 323, 324, 330, 332 -> fixed && leaf && c == 0 && d == 0 && b > 0
                && a == switch (e.type()) { case 323 -> 207; case 324 -> 201; case 330 -> 205; default -> 101; };
            case 306 -> fixed && leaf && rate(a) && rate(b) && rate(c) && d == 0;
            case 307 -> rounds == 100 && rate(a) && rate(b) && c > 0 && child(e, SELF, 0, 150);
            case 308, 313, 314, 316, 321, 322, 329 -> fixed && leaf && single && rate(a);
            case 309 -> fixed && leaf && rate(a) && b == 323 && c == 319 && d == 320;
            case 310 -> fixed && leaf && rate(a) && b > a && c == 0 && d == 0;
            case 311 -> fixed && rate(a) && b > 0 && c == 0 && d == 0 && child(e, INHERIT, 0, 1102);
            case 312, 315 -> fixed && leaf && rate(a) && rate(b) && c == 0 && d == 0;
            case 319, 320 -> fixed && leaf && rate(a) && rate(-b) && c == 0 && d == 0;
            case 325, 327 -> fixed && rate(a) && rate(b) && d == 0 && child(e, INHERIT, 0, e.type() == 325 ? 1005 : 328);
            case 156, 157 -> fixed && rate(a) && c > 0 && d == 0 && child(e, SELF, 0, 150);
            case 173 -> fixed && zero && child(e, SELF, 0, 132);
            case 180 -> fixed && zero && child(e, ALLIES, 6, 160);
            case 181 -> fixed && zero && child(e, INHERIT, 0, 160);
            case 191 -> fixed && zero && (child(e, SELF, 0, 160) || child(e, SELF, 1, 160));
            case 192 -> fixed && zero && child(e, SELF, 0, 130);
            case 194 -> fixed && zero && (child(e, INHERIT, 0, 120) || child(e, INHERIT, 0, 1103)
                || child(e, INHERIT, 0, 1015));
            case 201, 331 -> rounds == 100 && zero && child(e, SELF, 0, e.type() == 201 ? 1102 : 131);
            case 120 -> rounds == 0 && zero && child(e, INHERIT, 0, 160, 160);
            case 130, 131, 150 -> leaf && single && rate(a) && (rounds == 0 || e.type() == 150 && rounds == 999);
            case 132 -> leaf && rounds == 0 && rate(a) && b == 2 && c == 0 && d == 0;
            case 1102, 1103 -> leaf && rounds == 0 && single && (a == 0 || a == 1);
            case 1015, 328, 1005 -> leaf && zero && rounds == (e.type() == 1015 ? 1 : e.type() == 328 ? 4 : 2);
            case 1008 -> leaf && rounds == 2 && a == 0 && b == 0 && rate(c) && d == 0;
            default -> false;
        };
    }
}
