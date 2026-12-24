/** 诸神遗迹星级字典。结算基于每波独立的最终快照，不以最后一波覆盖先前的血量或回合。 */
package com.funsgamex.mxzg.ruins;

import com.funsgamex.mxzg.ruins.GodRelicRules.Target;
import java.util.List;

final class GodRelicTargets {
    record Fighter(long hp, long maxHp, int element, int job) {}
    record Wave(boolean won, int rounds, List<Fighter> attackers) {
        Wave {
            attackers = List.copyOf(attackers);
        }
    }

    private GodRelicTargets() {}

    /** 冻结字典结构，表中任何不支持的比较符、条件值或语言键均在启动时暴露。 */
    static Target definition(int id) {
        int language = 54800 + id;
        return switch (id) {
            case 1 -> new Target(id, "PASS", 1, 0, language);
            case 2 -> new Target(id, "HP_RATE_MORE", 5000, 0, language);
            case 3 -> new Target(id, "ROUND_LESS", 8, 0, language);
            case 4 -> new Target(id, "HERO_ALIVE_MORE", 0, 0, language);
            default -> {
                if (id < 5 || id > 34) {
                    throw new IllegalArgumentException("遗迹星级编号越界");
                }
                String group = (id - 5) % 10 < 5 ? "ELEMENT" : "JOB";
                yield new Target(id, group + (id < 15 ? "_NUM_MORE" : "_NUM_LESS"),
                        (id - 5) % 5 + 1, id < 15 ? 1 : id < 25 ? 0 : 3, language);
            }
        };
    }

    /** 回合数按波求和，其余条件逐波求交。逐员半血门槛按向上取整，防止长整型乘法溢出。 */
    static boolean completed(Target target, List<Wave> waves) {
        if (waves.isEmpty() || waves.stream().anyMatch(w -> w.attackers().isEmpty())) {
            return false;
        }
        if (target.type().equals("ROUND_LESS")) {
            return waves.stream().mapToInt(Wave::rounds).sum() <= target.condition1();
        }
        return waves.stream().allMatch(wave -> switch (target.type()) {
            case "PASS" -> wave.won();
            case "HP_RATE_MORE" -> wave.attackers().stream()
                    .allMatch(unit -> unit.maxHp() <= 0 || unit.hp() >= Math.ceilDiv(unit.maxHp(), 2));
            case "HERO_ALIVE_MORE" -> wave.attackers().stream().allMatch(unit -> unit.hp() > 0);
            case "ELEMENT_NUM_MORE", "ELEMENT_NUM_LESS", "JOB_NUM_MORE", "JOB_NUM_LESS" -> {
                boolean byElement = target.type().startsWith("ELEMENT");
                long count = wave.attackers().stream()
                        .filter(f -> (byElement ? f.element() : f.job()) == target.condition1()).count();
                yield target.type().endsWith("MORE") ? count >= target.condition2() : count <= target.condition2();
            }
            default -> throw new IllegalStateException("遗迹目标类型未配置");
        });
    }
}
