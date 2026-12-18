/**
 * 为带条件、选人和间接动作的技能逐层核验节点。每层都消费完整的有序列表，未声明的兄弟与后继一律拒绝。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.BattleEffectPlan.Art;
import com.funsgamex.mxzg.hero.BattleEffectPlan.Effect;
import com.funsgamex.mxzg.hero.BattleEffectShape.Flag;
import java.util.List;
import java.util.function.Predicate;

import static com.funsgamex.mxzg.hero.BattleEffectShape.*;

final class BattleEffectPattern {
    private BattleEffectPattern() {}

    record Action(List<Integer> selectors, int count, List<Integer> values, List<Node> effects) {
        boolean matches(Art art) {
            var targets = art.targets();
            if (art.sourceType() != 0 || !selectors.equals(targets.selectors()) || targets.count() != count
                    || !values.equals(targets.values()) || effects.size() != art.effects().size()) {
                return false;
            }
            for (int i = 0; i < effects.size(); i++) {
                if (!effects.get(i).matches(at(art, i))) {
                    return false;
                }
            }
            return true;
        }
    }

    record Node(int type, Predicate<Effect> parameters, List<Action> children) {
        Node then(Action... actions) {
            return new Node(type, parameters, List.of(actions));
        }

        boolean matches(Effect effect) {
            return effect.type() == type && effect.values().size() == (type == 111 ? 5 : 4) && parameters.test(effect)
                && sequence(effect.children(), children);
        }
    }

    static boolean sequence(List<Art> actual, List<Action> expected) {
        if (actual.size() != expected.size()) {
            return false;
        }
        for (int i = 0; i < actual.size(); i++) {
            if (!expected.get(i).matches(actual.get(i))) {
                return false;
            }
        }
        return true;
    }

    static Action action(List<Integer> selectors, int count, Node... effects) {
        return new Action(selectors, count, List.of(), List.of(effects));
    }

    static Action self(Node... effects) {
        return action(SELF, 0, effects);
    }

    static Action inherit(Node... effects) {
        return action(INHERIT, 0, effects);
    }

    static Node node(int type, Predicate<Effect> parameters) {
        return new Node(type, parameters, List.of());
    }

    static Node fixed(int type, int first, int rounds, int kind, Flag... flags) {
        return node(type, e -> spec(e, rounds, kind, 0, flags) && pair(e, first, 0));
    }

    static Node presentation(int life) {
        return node(3, e -> spec(e, 0, 0, life) && pair(e, 0, 0));
    }

    static Node rate(int type, Flag... flags) {
        return node(type, e -> spec(e, 0, 0, 0, flags) && pair(e, e.value(0), 0) && e.value(0) > 0);
    }

    static Node stat(int key, int rounds, int kind, Flag... flags) {
        return change(160, key, rounds, kind, flags);
    }

    /** 传负键表示减益方向，表中的属性键本身必须为正。 */
    static Node change(int type, int key, int rounds, int kind, Flag... flags) {
        return node(type, e -> spec(e, rounds, kind, 0, flags) && pair(e, Math.abs(key), e.value(1))
            && Integer.signum(e.value(1)) == Integer.signum(key));
    }

    static Node once(int key) {
        return change(167, key, 0, 0);
    }

    static Node strike(int variant, Flag... flags) {
        return node(100, e -> spec(e, 0, 0, 0, flags) && e.value(0) > 0 && e.value(1) == 0
            && e.value(2) == 0 && e.value(3) == variant);
    }
}
