/**
 * 主动技和替换普攻的动作语法。按日服动作阶段区分攻击前属性、伤害的命中后继和独立的状态检查。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.BattleEffectPlan.Art;
import java.util.List;

import static com.funsgamex.mxzg.hero.BattleEffectPattern.*;
import static com.funsgamex.mxzg.hero.BattleEffectShape.*;
import static com.funsgamex.mxzg.hero.BattleEffectShape.Flag.*;

final class BattleCastEffects {
    private static final List<Integer> WEAKEST = List.of(3, 4, 11);
    private static final List<Integer> STRONGEST = List.of(3, 4, 10);
    private static final List<Integer> ALLY_LOW = List.of(2, 4, 11);

    private BattleCastEffects() {}

    static boolean supports(int active, List<Art> arts) {
        var first = arts.getFirst();
        if (active == 2) {
            return arts.size() == 1 && replacement(first);
        }
        if (active != 1) {
            return false;
        }
        if (arts.size() == 2) {
            return combined(first, arts.getLast());
        }
        return arts.size() == 1 && switch (first.first().type()) {
            case 218 -> teamHealth(first);
            case 3 -> recovery(first) || conditionalAttack(first) || control(first) || damage(first);
            default -> false;
        };
    }

    /** 162 同等级替换普攻，1303 使用继承目标的反击，变身前后普攻则独立选人。 */
    private static boolean replacement(Art art) {
        var stun = fixed(1005, 0, 2, 3, GROUP, ROLL);
        var petrified = fixed(219, 1006, 0, 0, ZERO_CHANCE);
        var killed = fixed(222, 0, 0, 0).then(inherit(fixed(328, 0, 999, 0, ROLL)));
        return action(WEAKEST, 1, node(5, e -> instant(e, 300)),
                strike(0).then(self(rate(132)), inherit(killed))).matches(art)
            || action(RANDOM, 4, presentation(300), strike(0),
                stun.then(self(stat(201, 2, 0, FIVE_STACKS)))).matches(art)
            || action(STRONGEST, 2, presentation(300), strike(0), fixed(1006, 0, 1, 3, COPY, GROUP, ROLL),
                petrified.then(self(stat(219, 2, 0, FIVE_STACKS)))).matches(art)
            || action(INHERIT, 1, fixed(2, 0, 0, 0), node(100, e -> spec(e, 0, 0, 0)
                && pair(e, e.value(0), 1) && e.value(0) > 0).then(action(INHERIT, 1, fixed(1204, 0, 0, 0, ROLL)))).matches(art)
            || action(STRONGEST, 1, fixed(2, 0, 0, 0), strike(0)).matches(art);
    }

    /** 单次选择可经过多个分支；职业条件下的 [1] 必须重新选施法者。 */
    private static boolean conditionalAttack(Art art) {
        var job = node(212, e -> spec(e, 0, 0, 300, COPY) && pair(e, 2, 0));
        var rear = new Action(List.of(3, 4, 23), 2, List.of(2), List.of(presentation(300),
            job.then(self(once(270), stat(-200, 2, 0, GROUP))), strike(0), fixed(1001, 0, 2, 2, GROUP, ROLL)));
        var poison = node(219, e -> spec(e, 0, 0, 0) && pair(e, 1203, 1206));
        var critical = node(167, e -> spec(e, 0, 0, 0) && pair(e, 222, e.value(1)) && e.value(1) >= 0);
        var execute = fixed(222, 0, 0, 0).then(self(rate(131)), self(node(167,
            e -> spec(e, 0, 0, 0) && (pair(e, 220, 3000) || pair(e, 230, 3000)))));
        var debuff = stat(-207, 2, 2, ROLL, COPY, GROUP)
            .then(inherit(fixed(212, 1, 0, 0, COPY).then(inherit(stat(-207, 2, 2, GROUP)))));
        return rear.matches(art)
            || action(WEAKEST, 1, presentation(300), fixed(218, 6000, 0, 0, COPY).then(inherit(once(230))),
                strike(0).then(inherit(execute))).matches(art)
            || action(ENEMIES, 6, presentation(0), node(218, e -> spec(e, 0, 0, 0) && pair(e, 6000, 1))
                .then(self(once(270))), strike(2), debuff).matches(art)
            || action(WEAKEST, 1, presentation(300), poison.then(self(once(222), once(207))),
                strike(1, COPY).then(inherit(poison.then(self(stat(201, 100, 0), rate(132)))))).matches(art)
            || action(ENEMIES, 6, presentation(300), poison.then(self(once(207), strike(0), once(201), critical)),
                strike(0)).matches(art);
    }

    /** 同级的基础抽和检查状态后的追加抽必须保持先后顺序。 */
    private static boolean control(Art art) {
        var freeze = node(1004, e -> spec(e, 2, 3, 1, GROUP, ROLL) && pair(e, 3, 0));
        var stone = node(1010, e -> spec(e, 2, 3, 1, GROUP, ROLL) && pair(e, 0, 0));
        var next = node(167, e -> spec(e, 2, 3, 1) && pair(e, 202, e.value(1)) && e.value(1) < 0);
        var shock = node(1204, e -> spec(e, 3, 2, 1, ROLL, GROUP) && pair(e, 1500, 0));
        return action(ENEMIES, 6, presentation(0), strike(0), freeze,
                fixed(219, 1202, 0, 0, COPY).then(inherit(freeze, next))).matches(art)
            || action(ENEMIES, 6, presentation(300), strike(2), stone,
                fixed(219, 1204, 0, 0, COPY).then(inherit(stone)), shock).matches(art)
            || action(STRONGEST, 1, presentation(0), fixed(219, 1204, 0, 0, COPY).then(inherit(once(230))),
                once(-202), strike(0).then(self(rate(132)), inherit(fixed(1001, 0, 0, 0, GROUP, ROLL)))).matches(art)
            || action(WEAKEST, 3, presentation(0), fixed(328, 0, 2, 0, ROLL), strike(0)).matches(art)
            || action(ENEMIES, 6, presentation(0), strike(1), curse(ROLL), fixed(1005, 0, 2, 3, COPY, GROUP, ROLL),
                fixed(219, 1207, 0, 0, COPY).then(inherit(stat(-201, 2, 0)))).matches(art);
    }

    private static Node curse(Flag... flags) {
        return node(1207, e -> spec(e, 2, 2, 300, flags) && pair(e, e.value(0), 0) && e.value(0) > 0);
    }

    /** 复活附带的存活回退，以及献祭的两个参数引用，都须独立通过解析。 */
    private static boolean recovery(Art art) {
        var resurrection = node(154, e -> spec(e, 0, 0, 0) && pair(e, e.value(0), e.value(1))
            && e.value(0) > 0 && e.value(1) > 0);
        var sacrifice = node(205, e -> (spec(e, 2, 0, 0, ROLL) || spec(e, 2, 0, 0))
            && e.value(0) == 10000 && e.value(1) > 0 && e.value(2) > 0 && e.value(3) == 0)
            .then(action(List.of(2, 5), 1, rate(154)), action(List.of(2, 11), 1, rate(130)));
        return action(List.of(2, 5), 1, presentation(300),
                resurrection.then(action(ALLY_LOW, 1, rate(130), stat(291, 2, 0)))).matches(art)
            || action(List.of(2, 5, 8), 1, presentation(0),
                resurrection.then(action(ALLY_LOW, 1, rate(130), stat(201, 2, 0))), stat(201, 2, 0)).matches(art)
            || action(RANDOM, 3, presentation(0), strike(0, COPY)
                .then(inherit(stat(-202, 2, 1).then(inherit(sacrifice))))).matches(art)
            || action(RANDOM, 2, presentation(300), strike(0)
                .then(action(List.of(2, 4, 8), 4, rate(130).then(self(stat(201, 0, 0)))))).matches(art)
            || action(TEAM, 6, presentation(0), rate(130), stat(201, 0, 0, COPY),
                node(212, e -> spec(e, 0, 0, 0, COPY) && pair(e, 1, 2))
                    .then(inherit(stat(207, 2, 1), stat(222, 2, 1)))).matches(art);
    }

    private static boolean damage(Art art) {
        var speed = node(112, e -> spec(e, 0, 0, 0) && e.value(0) > 0 && e.value(1) == 0
            && e.value(2) == 6000 && e.value(3) == 0).then(action(INHERIT, 1, fixed(1005, 0, 0, 3, GROUP, ROLL)));
        var split = node(111, e -> spec(e, 0, 0, 0) && e.value(0) > 0 && e.value(1) == 0
            && e.value(2) == 40000 && e.value(3) == 0 && e.value(4) == 0);
        return action(RANDOM, 1, presentation(0), fixed(328, 0, 999, 0, ROLL), speed, speed, speed).matches(art)
            || action(List.of(3, 4, 7), 4, presentation(0), strike(0), fixed(650, 0, 1, 0, LOCKED)).matches(art)
            || action(RANDOM, 3, presentation(0), rate(104, COPY)
                .then(inherit(stat(-202, 3, 0).then(inherit(fixed(1009, 10000, 2, 0, ROLL)))))).matches(art)
            || action(ENEMIES, 1, presentation(0), split).matches(art);
    }

    /** 队伍血线分支分别重选全队和全敌；盾倍率在第四格。 */
    private static boolean teamHealth(Art art) {
        var shield = node(1008, e -> spec(e, 2, 0, 0, LOCKED) && e.value(0) == 0 && e.value(1) == 0
            && e.value(2) == 0 && e.value(3) > 0);
        var allies = node(218, e -> spec(e, 0, 0, 0, COPY) && e.values().equals(List.of(5000, 0, 2, 0)));
        var foes = node(218, e -> spec(e, 0, 0, 0, COPY) && e.values().equals(List.of(5000, 1, 2, 0)));
        return action(TEAM, 6, allies.then(action(TEAM, 6, presentation(0), shield)),
            foes.then(action(ENEMIES, 6, presentation(0), strike(0).then(inherit(stat(-202, 2, 2, GROUP)))))).matches(art);
    }

    private static boolean combined(Art first, Art second) {
        var mark = node(142, e -> spec(e, 2, 0, 0) && e.value(0) > 0 && e.value(1) == 2500
            && e.value(2) > 0 && e.value(3) == 0);
        var storm = fixed(1401, 0, 2, 0, GROUP).then(new Action(List.of(2, 3, 4, 25), 12,
            List.of(5), List.of(stat(270, 2, 1, GROUP))));
        // 驱散是独立的第一段，即使目标没有增益，第二段仍要提升自身攻击。
        return action(ENEMIES, 6, presentation(300), fixed(1103, 0, 0, 0)).matches(first)
                && self(stat(201, 2, 0)).matches(second)
            || action(TEAM, 6, presentation(0), rate(130), mark).matches(first)
                && action(TEAM, 6, fixed(180, 0, 999, 0, COPY)
                    .then(inherit(fixed(219, 142, 0, 0).then(self(stat(205, 100, 1, GROUP)))))).matches(second)
            || action(STRONGEST, 1, presentation(0), strike(1), curse()).matches(first)
                && self(stat(291, 2, 1), stat(212, 2, 1)).matches(second)
            || action(ENEMIES, 6, presentation(0), strike(0).then(self(storm)), fixed(1103, 0, 0, 0),
                fixed(1009, 0, 1, 0)).matches(first) && self(storm).matches(second)
            || action(ALLY_LOW, 3, presentation(0), rate(130)).matches(first) && contract(second);
    }

    private static boolean contract(Art art) {
        var extra = node(160, e -> spec(e, 2, 1, 0, LOCKED) && pair(e, 291, e.value(1)) && e.value(1) >= 0);
        var bond = node(199, e -> spec(e, 2, 0, 0, COPY, LOCKED) && e.value(0) > 0 && e.value(0) <= 10000
            && e.value(1) == 30000 && e.value(2) >= 0 && e.value(3) == 0);
        return action(List.of(2, 4, 7, 11), 1, bond.then(inherit(extra))).matches(art);
    }

    /** 199 的第三参是直接效果编号，独立于未即时执行的 art_list。 */
    static boolean reverseContract(BattleEffectPlan.Effect effect) {
        return fixed(200, 5000, 2, 0, LOCKED).matches(effect);
    }
}
