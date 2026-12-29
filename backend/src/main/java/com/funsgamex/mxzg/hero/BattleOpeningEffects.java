/**
 * 入场监听与光环的结构校验。区分安装抽取、触发子树、回合动作和不挂后继的同级节点。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.BattleEffectPlan.Art;
import java.util.List;

import static com.funsgamex.mxzg.hero.BattleEffectPattern.*;
import static com.funsgamex.mxzg.hero.BattleEffectShape.*;
import static com.funsgamex.mxzg.hero.BattleEffectShape.Flag.*;

final class BattleOpeningEffects {
    private BattleOpeningEffects() {}

    static boolean supports(int active, List<Art> arts) {
        if (active == 3) {
            return aura(arts);
        }
        if (active != 0) {
            return false;
        }
        var first = arts.getFirst();
        return switch (arts.size()) {
            case 1 -> listener(first) || onHit(first) || speed(first) || replacement(first) || retaliation(first);
            case 2 -> paired(first, arts.getLast());
            default -> false;
        };
    }

    /** 受击时向攻击者施加技伤减益，或被暴击后向该攻击者排队普攻。 */
    private static boolean retaliation(Art art) {
        return self(fixed(171, 0, 999, 0, COPY, GROUP).then(inherit(stat(-200, 3, 2, GROUP)))).matches(art)
            || self(fixed(175, 0, 999, 0, COPY).then(inherit(rate(1301)))).matches(art);
    }

    /** 只有这一种普攻替换声明使用超过万分母的安装值，子动作概率独立校验。 */
    private static boolean replacement(Art art) {
        var e = art.first();
        return e.value(0) > 0 && leaf(e, e.value(0)) && (
            art.matches(SELF, 0, 162) && spec(e, 999, 0, 0)
            || art.matches(SELF, 1, 162) && spec(e, 999, 0, 0, OVERFLOW));
    }

    private static boolean listener(Art art) {
        var attack = fixed(181, 0, 999, 0, COPY, ROLL);
        var armor = fixed(181, 1, 999, 0, COPY).then(self(stat(202, 3, 1, GROUP)), inherit(stat(-202, 3, 2, GROUP)));
        var counter = node(1303, e -> spec(e, 0, 0, 0) && pair(e, e.value(0), e.value(1))
            && e.value(0) > 0 && e.value(1) > 0);
        var hit = node(100, e -> spec(e, 0, 0, 0) && pair(e, e.value(0), 1) && e.value(0) > 0);
        var periodic = fixed(201, 0, 2, 2, COPY, GROUP).then(inherit(hit));
        return self(attack.then(inherit(fixed(1201, 3750, 2, 2, GROUP)))).matches(art)
            || self(attack.then(inherit(stat(-226, 3, 2)))).matches(art)
            || self(armor).matches(art)
            || self(fixed(171, 0, 999, 0).then(inherit(counter))).matches(art)
            || action(ENEMIES, 6, fixed(175, 1, 999, 0, COPY).then(inherit(periodic))).matches(art)
            || self(fixed(196, 0, 999, 0).then(inherit(stat(201, 5, 0), stat(212, 5, 0)))).matches(art);
    }

    /** 普攻前检查两条互斥血线；空监听和自选驱散同级，不能挂成攻击时驱散敌人。 */
    private static boolean onHit(Art art) {
        var high = node(218, e -> spec(e, 0, 0, 0, COPY) && pair(e, 7000, 1)).then(self(once(270)));
        var low = fixed(218, 7000, 0, 0, COPY).then(inherit(
            stat(-202, 2, 2, GROUP, ROLL).then(inherit(stat(-206, 2, 2, GROUP)))));
        var anger = fixed(171, 0, 999, 0, COPY).then(self(
            change(151, 201, 100, 0, LOCKED), change(151, 222, 100, 0, LOCKED)));
        var burn = node(1201, e -> (spec(e, 2, 2, 0, GROUP) || spec(e, 3, 2, 0, GROUP))
            && e.value(0) > 0 && pair(e, e.value(0), 0));
        var emptyOrAttack = node(160, e -> spec(e, 999, 0, 0) && pair(e, 0, 0)
            || spec(e, 999, 0, 0, EIGHT_STACKS) && pair(e, 201, e.value(1)) && e.value(1) > 0);
        return self(fixed(187, 0, 999, 0, COPY).then(inherit(high, low))).matches(art)
            || self(anger).matches(art)
            || self(fixed(171, 0, 999, 0, COPY).then(inherit(
                stat(-202, 2, 1, GROUP), stat(-201, 2, 1, GROUP), burn))).matches(art)
            || self(fixed(188, 0, 999, 0, LOCKED),
                fixed(1103, 1, 0, 0, ROLL).then(self(emptyOrAttack))).matches(art);
    }

    private static boolean speed(Art art) {
        var choice = node(244, e -> spec(e, 999, 0, 0) && e.value(0) > 0 && e.value(1) > 0
            && e.value(2) == 1 && e.value(3) == 0).then(
                self(stat(227, 1, 1, LOCKED), stat(212, 1, 1, LOCKED)),
                self(stat(204, 1, 1, LOCKED), stat(201, 1, 1, LOCKED)));
        return self(fixed(201, 0, 100, 0, COPY, LOCKED).then(self(choice))).matches(art);
    }

    private static boolean paired(Art first, Art second) {
        var bear = node(651, e -> spec(e, 1, 0, 0) && pair(e, e.value(0), 3) && e.value(0) > 0);
        var shelter = node(652, e -> spec(e, 999, 0, 0, LOCKED) && pair(e, 5000, 5000));
        var marked = fixed(215, 140, 0, 0).then(action(TEAM, 6, rate(130), stat(291, 2, 0, GROUP)));
        var mark = inherit(change(140, -291, 2, 0, ROLL));
        return self(fixed(201, 0, 100, 0).then(action(SELF, 6, bear))).matches(first)
                && action(TEAM, 6, shelter).matches(second)
            || action(ENEMIES, 6, fixed(180, 0, 999, 0, COPY).then(action(INHERIT, 6, marked))).matches(first)
                && self(fixed(181, 0, 999, 0, COPY).then(mark), fixed(182, 0, 999, 0, COPY).then(mark)).matches(second);
    }

    private static boolean aura(List<Art> arts) {
        if (arts.size() < 2) {
            return false;
        }
        var first = arts.getFirst();
        var second = arts.get(1);
        if (first.matches(SELF, 0, 170, 218, 167)) {
            var check = node(218, e -> spec(e, 999, 0, 0) && e.value(0) > 0 && e.value(0) <= 10000
                && e.value(1) == 1 && e.value(2) == 1 && e.value(3) == 0);
            var silence = inherit(fixed(1007, 0, 2, 2, ROLL, GROUP));
            return self(fixed(170, 0, 999, 0), check, change(167, 270, 999, 0)).matches(first)
                && self(fixed(181, 0, 999, 0, COPY).then(silence)).matches(second)
                && (arts.size() == 2 || inherit(fixed(182, 0, 999, 0, COPY).then(silence)).matches(arts.getLast()));
        }
        if (arts.size() == 3) {
            var cleanse = node(1102, e -> spec(e, 0, 0, 0, ROLL) && pair(e, 1, 1));
            var halo = node(601, e -> spec(e, 100, 1, 0, LOCKED) && e.values().equals(List.of(5, 300, 203, 0)));
            return self(fixed(170, 0, 999, 0, LOCKED).then(action(List.of(2, 4, 8), 1,
                    cleanse.then(inherit(stat(201, 100, 1, LOCKED, FIVE_STACKS)))))).matches(first)
                && self(halo).matches(second) && self(fixed(196, 0, 999, 0)
                    .then(self(stat(201, 5, 1), fixed(153, 0, 5, 1)))).matches(arts.getLast());
        }
        return wounded(first, second) || transformation(first, second);
    }

    private static boolean wounded(Art first, Art second) {
        var crit = node(352, e -> spec(e, 100, 0, 0) && e.value(0) > 0 && e.value(1) == 100
            && e.value(2) == 207 && e.value(3) == 0);
        if (self(crit).matches(first)) {
            return action(TEAM, 6, stat(241, 100, 0)).matches(second);
        }
        var reduction = node(350, e -> spec(e, 100, 0, 0) && pair(e, e.value(0), 100) && e.value(0) >= 100);
        var barrier = node(231, e -> spec(e, 1, 0, 0) && pair(e, 10000, e.value(1))
            && e.value(1) > 0 && e.value(1) <= 10000);
        var extra = node(160, e -> spec(e, 1, 1, 0) && pair(e, 291, e.value(1)) && e.value(1) >= 0)
            .then(inherit(barrier, fixed(351, 0, 1, 0)));
        var low = fixed(218, 5000, 1, 0).then(inherit(extra));
        var selectors = List.of(2, 4, 7, 0, 11);
        return self(reduction).matches(first) && (self(fixed(201, 0, 100, 0)
            .then(action(selectors, 1, low))).matches(second)
            || self(fixed(201, 0, 100, 0).then(action(selectors, 2, low))).matches(second));
    }

    /** 同步换普攻和两个主动技；索引构建结束后再逐档验证所有链接。 */
    private static boolean transformation(Art first, Art second) {
        var form = node(1451, e -> spec(e, 4, 0, 0) && pair(e, e.value(0), e.value(1))
            && e.value(0) > 0 && e.value(1) > 0);
        var swap = node(1452, e -> spec(e, 4, 0, 0, LOCKED) && pair(e, e.value(0), e.value(1))
            && e.value(0) > 0 && e.value(1) > 0 && e.value(0) != e.value(1));
        var change = self(form, formStat(201), formStat(291), fixed(153, 0, 4, 0, LOCKED), swap, swap, swap);
        return self(node(177, e -> spec(e, 999, 0, 0) && pair(e, 5000, 1)).then(change)).matches(first)
            && self(fixed(171, 1451, 999, 0).then(inherit(fixed(1013, 0, 2, 3, ROLL)))).matches(second);
    }

    private static Node formStat(int key) {
        return node(160, e -> spec(e, 4, 0, 1, LOCKED) && pair(e, key, e.value(1)) && e.value(1) > 0);
    }
}
