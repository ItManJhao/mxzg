/**
 * 战场状态的专属抗性映射和入口概率规则。执行器逐目标读取实时抗性，命中后自行维护状态实例。
 */
package com.funsgamex.mxzg.hero;

final class BattleStatusEffects {
    private BattleStatusEffects() {}

    /** 日服 CBuff.isResistanceBuff，控制类或具有专属抗性的减益只在处理器内抽取。 */
    static boolean resistanceOnly(BattleEffectPlan.Effect effect) {
        int kind = effect.spec().effect();
        return kind == 3 || kind == 2 && resistance(effect.type()) != 0;
    }

    /** 原 BuffType.buffResistanceAttribute，零表示没有专属抗性。 */
    static int resistance(int type) {
        return switch (type) {
            case 1001 -> 213;
            case 1004 -> 216;
            case 1005 -> 217;
            case 1006 -> 218;
            case 1201, 1202, 1203, 1204, 1205 -> 320 + (type - 1200);
            default -> 0;
        };
    }
}
